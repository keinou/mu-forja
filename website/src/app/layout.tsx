import type { Metadata } from "next";
import { Outfit, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { WebClientUrlProvider } from "@/components/WebClientUrl";
import { AuthProvider } from "@/components/AuthProvider";
import { webClientUrlForRequest } from "@/lib/requestHost";
import { site } from "@/config/site";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${site.name} — ${site.season}`,
  description: site.description,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const webClientUrl = await webClientUrlForRequest();
  return (
    <html lang="pt-BR" className={outfit.variable + " " + jetbrainsMono.variable}>
      <body>
        <WebClientUrlProvider url={webClientUrl}>
          <AuthProvider>
            <Navbar />
            <main>{children}</main>
            <Footer />
          </AuthProvider>
        </WebClientUrlProvider>
      </body>
    </html>
  );
}
