import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SnapSave — Save the moments",
  description: "A private, all-in-one media link saver.",
  applicationName: "SnapSave",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "SnapSave", statusBarStyle: "black-translucent" },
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
      <body>{children}</body>
    </html>
  );
}
