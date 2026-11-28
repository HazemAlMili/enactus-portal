import type { Metadata } from "next";
import { Inter, Press_Start_2P, Orbitron, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import CloudBackground from "@/components/layout/CloudBackground";
import SpaceAudioControl from "@/components/layout/SpaceAudioControl";
import { NotificationProvider } from "@/components/ui/notification";

// Optimize font loading with proper display strategy
const inter = Inter({
  subsets: ["latin"],
  display: "swap", // Prevents invisible text while loading
  preload: true,
  variable: "--font-inter",
});

// Load Press Start 2P with optimization
const pressStart2P = Press_Start_2P({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-pixel",
  preload: true,
});

// Load Orbitron for cosmic space typography (all weights)
const orbitron = Orbitron({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-orbitron",
  preload: true,
});

// Arabic fallback font
const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-arabic",
  preload: true,
});

export const metadata: Metadata = {
  title: "Enactus Portal",
  description: "Enactus Chapter Management System",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${orbitron.variable} ${ibmPlexArabic.variable} ${inter.variable} ${pressStart2P.variable} ${orbitron.className}`}
        suppressHydrationWarning
      >
        <NotificationProvider>
          <CloudBackground />
          <main className="relative z-10">{children}</main>
          <SpaceAudioControl />
        </NotificationProvider>
      </body>
    </html>
  );
}
