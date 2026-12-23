import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { AuthProvider } from "@/components/providers/auth-provider";
import { HealthProvider } from "@/components/providers/health-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Atelier Catalogue",
    template: "%s · Atelier Catalogue",
  },
  description:
    "Editorial product catalogue admin with AI image enhancement, copy generation, and multilingual localization.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${plusJakarta.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ThemeProvider>
          <HealthProvider>
            <AuthProvider>
              {children}
              <Toaster
                position="bottom-left"
                richColors
                closeButton
                visibleToasts={4}
                gap={10}
              />
            </AuthProvider>
          </HealthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
