import type { Metadata } from "next";
import localFont from "next/font/local";
import ThemeScript from "./components/theme/ThemeScript";
import "./globals.css";

const figtree = localFont({
  src: [
    {
      path: "../public/fonts/Figtree/webfonts/figtree-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/Figtree/webfonts/figtree-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../public/fonts/Figtree/webfonts/figtree-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../public/fonts/Figtree/webfonts/figtree-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-figtree",
  display: "swap",
  fallback: ["system-ui", "arial"],
});

export const metadata: Metadata = {
  title: "TaskTrkr",
  description: "Note app",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: ThemeScript añade data-theme antes de hidratar
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body
        className={`${figtree.variable} antialiased`}
        style={{ fontFamily: 'var(--font-figtree), system-ui, sans-serif' }}
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
