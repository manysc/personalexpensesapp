import ChatWidget from "@/components/ChatWidget";
import NavLinks from "@/components/NavLinks";
import { ToastProvider } from "@/components/ui/Toast";
import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Expenses Assistant",
  description: "Browse and filter your personal expense records",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gray-50 text-gray-900">
        <ToastProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-sm focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
          >
            Skip to content
          </a>
          <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 shadow-xs backdrop-blur-sm print:hidden">
            <div className="relative mx-auto flex h-14 max-w-7xl items-center gap-8 px-4 sm:px-6 lg:px-8">
              <Link href="/" className="shrink-0 text-lg font-semibold text-gray-900 transition-colors hover:text-blue-700">
                Expenses Assistant
              </Link>
              <NavLinks />
            </div>
          </header>
          <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            {children}
          </main>
          <ChatWidget />
        </ToastProvider>
      </body>
    </html>
  );
}
