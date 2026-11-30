import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";

const configuredApiBase = (
  process.env.NEXT_PUBLIC_API_URL?.trim()
  || (process.env.NODE_ENV === "production"
    ? "https://mediavault-api-k5u8.onrender.com"
    : "http://127.0.0.1:8000")
);
const API_BASE_URL = (
  process.env.NODE_ENV === "development"
    ? configuredApiBase.replace(/^http:\/\/localhost(?=:\d+|\/|$)/i, "http://127.0.0.1")
    : configuredApiBase
).replace(/\/+$/, "");
const MAX_BROWSER_DOWNLOAD_BYTES = 128 * 1024 * 1024;

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(apiUrl(path), init);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot connect to the media backend at ${API_BASE_URL}. Check the backend URL and availability.`);
    }
    throw error;
  }
}

export async function responseError(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body === "object" && body !== null && "detail" in body && typeof body.detail === "string") {
    return new Error(body.detail);
  }
  if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
    return new Error(body.error);
  }
  return new Error(`Request failed (${response.status}). Please try again.`);
}

export type DownloadProgress = (percent: number | null, loaded: number, total: number | null) => void;

export async function fetchAudioBlob(url: string, formatId = "bestaudio_320", signal?: AbortSignal): Promise<Blob> {
  const response = await apiFetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, format_id: formatId, audio_only: true }),
    signal,
  });
  if (!response.ok) throw await responseError(response);

  const contentLength = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BROWSER_DOWNLOAD_BYTES) {
    await response.body?.cancel();
    throw new Error("This audio file is too large to cache in this browser. Re-download it on a device with more storage.");
  }
  if (!response.body) throw new Error("The server returned an empty audio file.");

  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  let loaded = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      loaded += value.byteLength;
      if (loaded > MAX_BROWSER_DOWNLOAD_BYTES) {
        throw new Error("This audio file is too large to cache in this browser. Re-download it on a device with more storage.");
      }
      const copy = new Uint8Array(value.byteLength);
      copy.set(value);
      chunks.push(copy.buffer);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  if (!loaded) throw new Error("The server returned an empty audio file.");
  return new Blob(chunks, { type: response.headers.get("Content-Type") || "audio/mpeg" });
}

function decodeFilename(contentDisposition: string | null): string {
  const encoded = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = contentDisposition?.match(/filename="?([^";]+)"?/i)?.[1];
  let candidate = plain || "media";
  if (encoded) {
    try {
      candidate = decodeURIComponent(encoded);
    } catch {
      candidate = plain || "media";
    }
  }
  return candidate.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 180) || "media";
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

export async function downloadMedia(
  body: { url: string; format_id: string; audio_only: boolean; video_only?: boolean; start_time?: string; end_time?: string },
  signal: AbortSignal,
  onProgress: DownloadProgress,
): Promise<{ filename: string; bytes: number; localUri?: string; audioBlob?: Blob }> {
  const response = await apiFetch("/api/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw await responseError(response);
  if (!response.body) throw new Error("The server returned an empty download.");

  const filename = decodeFilename(response.headers.get("Content-Disposition"));
  const contentLength = Number(response.headers.get("Content-Length"));
  const total = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null;
  const native = Capacitor.isNativePlatform();
  if (!native && total !== null && total > MAX_BROWSER_DOWNLOAD_BYTES) {
    await response.body.cancel();
    throw new Error("This file is too large for a browser download. Use the Android app to save it.");
  }
  const storagePath = `Downvdo/${Date.now()}-${filename}`;
  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  let nativeChunks: Uint8Array[] = [];
  let nativeChunkBytes = 0;
  let loaded = 0;
  let firstNativeChunk = true;

  const flushNativeChunks = async () => {
    if (!nativeChunkBytes) return;
    const bytes = new Uint8Array(nativeChunkBytes);
    let offset = 0;
    for (const chunk of nativeChunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const data = toBase64(bytes);
    if (firstNativeChunk) {
      await Filesystem.writeFile({ path: storagePath, data, directory: Directory.Documents, recursive: true });
      firstNativeChunk = false;
    } else {
      await Filesystem.appendFile({ path: storagePath, data, directory: Directory.Documents });
    }
    nativeChunks = [];
    nativeChunkBytes = 0;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      loaded += value.byteLength;
      if (!native && loaded > MAX_BROWSER_DOWNLOAD_BYTES) {
        throw new Error("This file is too large for a browser download. Use the Android app to save it.");
      }
      if (native) {
        nativeChunks.push(value);
        nativeChunkBytes += value.byteLength;
        if (nativeChunkBytes >= 1024 * 1024) await flushNativeChunks();
      } else {
        const copy = new Uint8Array(value.byteLength);
        copy.set(value);
        chunks.push(copy.buffer);
      }
      onProgress(total ? Math.min(99, Math.round((loaded / total) * 100)) : null, loaded, total);
    }
    if (native) await flushNativeChunks();
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (native) {
      await Filesystem.deleteFile({ path: storagePath, directory: Directory.Documents }).catch(() => undefined);
    }
    throw error;
  }

  if (loaded === 0) throw new Error("The server returned an empty download.");
  let localUri: string | undefined;
  let audioBlob: Blob | undefined;
  if (!native) {
    const blob = new Blob(chunks, { type: response.headers.get("Content-Type") || "application/octet-stream" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    if (body.audio_only) audioBlob = blob;
  } else {
    localUri = (await Filesystem.getUri({ path: storagePath, directory: Directory.Documents })).uri;
  }
  onProgress(100, loaded, total);
  return { filename, bytes: loaded, localUri, audioBlob };
}
