import type { Metadata } from "next";
import { Roboto_Mono, Inter } from "next/font/google";
import { EMBED_HEAD_SCRIPT } from "@/lib/embed";
import "./globals.css";

const robotoMono = Roboto_Mono({
  variable: "--font-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-sans",
  weight: ["400"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "matt's thoughtscape",
  description: "entryway to my opinions about different forms of media",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning on <html>: in embed mode the head script below
    // adds data-embed to it before React hydrates.
    <html lang="en" className={`${robotoMono.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EMBED_HEAD_SCRIPT }} />
        {/* Cards start hidden for the deal-in (see Card's data-deal), which
            needs JavaScript. Without it, show them as they are. */}
        <noscript>
          <style>{`[data-deal]{opacity:1!important;translate:none!important;scale:none!important}`}</style>
        </noscript>
      </head>
      {/* suppressHydrationWarning: something on this machine (extension or
          system software) injects class="vc-init" onto <body> before React
          hydrates, which would otherwise trigger a mismatch warning. This
          only silences attribute comparison on the body element itself. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
