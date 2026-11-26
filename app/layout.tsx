import type { Metadata, Viewport } from "next";
import {
  DM_Mono,
  Instrument_Sans,
  Schibsted_Grotesk,
} from "next/font/google";
import "./globals.css";

const schibsted = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-schibsted",
  display: "swap",
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-instrument",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Scanlib",
    template: "%s | Scanlib",
  },
  description:
    "Sistem inventaris perpustakaan untuk memindai, mencatat, dan melabeli setiap eksemplar buku.",
  applicationName: "Scanlib",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Scanlib",
  },
  formatDetection: {
    telephone: false,
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#f8f6ee",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${schibsted.variable} ${instrument.variable} ${dmMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
