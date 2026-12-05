import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { getUserTheme } from "@crm/back/services/ThemeService";
import { runWithNextContext } from "@/lib/next-request-adapter";
import { Toaster } from "@/components/ui/sonner";

const inter = Inter({ subsets: ["latin"], variable: "--ds-font-inter" });

export const metadata: Metadata = {
  title: "CRM IBM/Lenovo",
  description: "Next Gen CRM for IBM/Lenovo Sales",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = await runWithNextContext(() => getUserTheme());

  return (
    <html lang="pt-BR" suppressHydrationWarning className={inter.variable}>
      <body>
        <ThemeProvider initialTheme={theme}>
          <AuthProvider>
            {children}
            <Toaster />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
