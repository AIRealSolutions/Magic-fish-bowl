import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/platform'
import { config } from '@/lib/config'
import AdminNav from './AdminNav'

export const dynamic = 'force-dynamic'
export const metadata = { title: { template: '%s | Platform admin', default: 'Platform admin' }, robots: { index: false } }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requirePlatformAdmin()
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-gray-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="font-bold">🐟 {config.appName}</span>
            <span className="rounded bg-amber-400 px-2 py-0.5 text-xs font-bold text-gray-900 uppercase">Platform admin</span>
          </div>
          <div className="flex items-center gap-4 text-sm text-gray-300">
            <span className="hidden sm:inline">{user.email}</span>
            <Link href="/biz/dashboard" className="hover:text-white">My business →</Link>
          </div>
        </div>
        <AdminNav />
      </header>
      <main className="mx-auto max-w-6xl p-6 md:p-8">{children}</main>
    </div>
  )
}
