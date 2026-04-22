import type { Metadata } from "next"
import { Tajawal, Geist_Mono } from "next/font/google"
import { SessionProvider } from "next-auth/react"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "700", "800"],
  display: "swap",
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

export const metadata: Metadata = {
  title: {
    default: "مهني",
    template: "%s | مهني",
  },
  description:
    "حسّن سيرتك واطابقها مع الوظائف في السوق السعودي خلال دقائق",
  keywords: ["سيرة ذاتية", "وظائف", "السوق السعودي", "الذكاء الاصطناعي", "ATS", "career", "CV", "Saudi Arabia"],
  icons: {
    icon: "/logo-icon.svg",
    shortcut: "/logo-icon.svg",
    apple: "/og-image.png",
  },
  openGraph: {
    type: "website",
    locale: "ar_SA",
    siteName: "مهني",
    title: "مهني",
    description: "حسّن سيرتك واطابقها مع الوظائف في السوق السعودي خلال دقائق",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 1200,
        alt: "مهني",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "مهني",
    description: "حسّن سيرتك واطابقها مع الوظائف في السوق السعودي خلال دقائق",
    images: ["/og-image.png"],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <SessionProvider>
      <html
        lang="ar"
        dir="rtl"
        className={`${tajawal.variable} ${geistMono.variable} h-full`}
      >
        <body className="min-h-full flex flex-col antialiased">
          {children}
          <Toaster richColors position="top-center" dir="rtl" />
        </body>
      </html>
    </SessionProvider>
  )
}
