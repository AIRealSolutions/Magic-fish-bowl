import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const appName = process.env.NEXT_PUBLIC_APP_NAME || 'MagicFishbowl'
const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: `${appName} — Your AI marketing department`, template: `%s | ${appName}` },
  description:
    'Capture the customers who already walk through your door, keep them with permission-based follow-up, and grow. Your business. Your customers. Your data.',
  openGraph: { title: appName, description: 'Your business. Your customers. Your data.', siteName: appName, type: 'website' },
}

export const viewport: Viewport = { themeColor: '#0284c7', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-white text-gray-900">{children}</body>
    </html>
  )
}
