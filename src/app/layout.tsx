import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Research Coach",
  // Opened from an iPhone home screen, it fills the screen like an app.
  appleWebApp: { capable: true, title: "Research", statusBarStyle: "black-translucent" },
  // Beta: shared by link, not by search engines.
  robots: { index: false },
  description:
    "A friendly coach that helps students turn curiosity into a research question of their own, backed by real papers.",
};

export const viewport: Viewport = {
  themeColor: "#020617",
  // Draw under the notch and home bar; globals.css pads around them.
  viewportFit: "cover",
  // Android: shrink the page above the keyboard so the text box stays in view.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="safe-area min-h-full flex flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
