import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AppWalletProvider } from "../components/WalletProvider";
import { ThemeProvider } from "../components/ThemeProvider";
import { ToastProvider } from "../components/ToastProvider";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "dSpaces — Decentralized Video Rooms & AI Co-pilot",
    template: "%s | dSpaces",
  },
  description:
    "Meet without middlemen. Decentralized WebRTC video & audio rooms on dSpaces with Solana SIWS sign-in, Email OTP, Spaces stage mode, live speech transcription, and OpenRouter AI notes.",
  openGraph: {
    title: "dSpaces — Decentralized Video Rooms & AI Co-pilot",
    description:
      "Peer-routed video conferencing on dSpaces with Solana wallet or Email OTP sign-in, live speech transcription, and AI summaries with multilingual translation.",
    type: "website",
  },
};

const COLOR_SCHEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("color-scheme");var m=document.querySelector('meta[name="color-scheme"]');var v=(s==="light"||s==="dark"||s==="light dark")?s:"dark";if(m)m.content=v;var d=v==="dark"||(v==="light dark"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.classList.toggle("theme-light",!d);if(localStorage.getItem("dspaces_motion_paused")==="1"){document.documentElement.setAttribute("data-motion","paused");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} dark`}
    >
      <head>
        <meta name="color-scheme" content="dark" />
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <ToastProvider>
            <AppWalletProvider>{children}</AppWalletProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
