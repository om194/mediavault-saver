import type { Metadata, Viewport } from "next";
import AudioPlayerProvider from "./components/AudioPlayerProvider";
import NativePlatformInsets from "./components/NativePlatformInsets";
import "./globals.css";

export const metadata: Metadata = {
  title: "Downvdo — Video Downloader",
  description: "A private, all-in-one media link saver.",
  applicationName: "Downvdo",
  manifest: "/manifest.json",
  icons: {
    icon: "/downvdo-icon-512.png",
    apple: "/downvdo-icon-192.png",
  },
  appleWebApp: { capable: true, title: "Downvdo", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0a0d14",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><NativePlatformInsets /><AudioPlayerProvider>{children}</AudioPlayerProvider></body>
    </html>
  );
}
