'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  BarChart3, CreditCard, ShieldCheck, Gift, LayoutDashboard, LogOut, Mail, Menu, QrCode, Settings, UserCog, Users, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { switchBusiness } from './actions'

interface Props {
  appName: string
  business: { id: string; name: string; plan: string; status: string }
  role: string
  email: string
  trialDaysLeft: number | null
  platformAdmin?: boolean
  switchable: { id: string; name: string }[]
  show: Record<'contacts' | 'campaigns' | 'marketing' | 'team' | 'billing' | 'settings' | 'newBusiness', boolean>
}

export default function BizNav(p: Props) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const items = [
    { href: '/biz/dashboard', label: 'Dashboard', icon: LayoutDashboard, on: true },
    { href: '/biz/fishbowls', label: 'Fishbowls', icon: QrCode, on: p.show.marketing },
    { href: '/biz/contacts', label: 'Contacts', icon: Users, on: p.show.contacts },
    { href: '/biz/offers', label: 'Offers', icon: Gift, on: p.show.marketing },
    { href: '/biz/campaigns', label: 'Campaigns', icon: Mail, on: p.show.campaigns },
    { href: '/biz/team', label: 'Team', icon: UserCog, on: p.show.team },
    { href: '/biz/billing', label: 'Billing', icon: CreditCard, on: p.show.billing },
    { href: '/biz/settings', label: 'Settings', icon: Settings, on: p.show.settings },
  ].filter((i) => i.on)

  const body = (
    <>
      <div className="mb-6 px-2">
        <div className="mb-1 text-xs font-semibold tracking-wide text-brand-700 uppercase">🐟 {p.appName}</div>
        {p.switchable.length > 1 ? (
          <form action={switchBusiness}>
            <select
              name="business_id"
              defaultValue={p.business.id}
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
              className="w-full truncate rounded-lg border border-gray-200 bg-white px-2 py-1 text-sm font-bold text-gray-900"
              aria-label="Switch business"
            >
              {p.switchable.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </form>
        ) : (
          <div className="truncate text-sm font-bold text-gray-900">{p.business.name}</div>
        )}
        <div className="mt-1 flex items-center gap-2 text-xs text-gray-400">
          <span className="capitalize">{p.role}</span>
          {p.trialDaysLeft !== null && (
            <span className={p.trialDaysLeft <= 3 ? 'text-orange-600' : ''}>
              · {p.trialDaysLeft > 0 ? `${p.trialDaysLeft}d trial left` : 'trial ended'}
            </span>
          )}
        </div>
      </div>
      <nav className="flex-1 space-y-1">
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            className={cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
              pathname === href || pathname.startsWith(href + '/')
                ? 'bg-brand-50 text-brand-700'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
            )}
          >
            <Icon className="h-4 w-4" /> {label}
          </Link>
        ))}
        {p.show.newBusiness && (
          <Link href="/biz/onboarding?new=1" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-gray-400 hover:bg-gray-100">
            <BarChart3 className="h-4 w-4" /> Add another business
          </Link>
        )}
      </nav>
      {p.platformAdmin && (
        <Link href="/admin" className="mb-2 flex items-center gap-3 rounded-xl bg-gray-900 px-3 py-2.5 text-sm font-medium text-white hover:bg-gray-800">
          <ShieldCheck className="h-4 w-4 text-amber-400" /> Platform admin
        </Link>
      )}
      <div className="border-t border-gray-100 pt-3">
        <div className="truncate px-3 pb-2 text-xs text-gray-400">{p.email}</div>
        <form action="/auth/signout" method="post">
          <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-gray-500 hover:bg-gray-100">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </form>
      </div>
    </>
  )

  return (
    <>
      <aside className="no-print sticky top-0 hidden h-screen w-60 flex-col border-r border-gray-100 bg-white px-3 py-6 md:flex">{body}</aside>
      <div className="no-print fixed top-0 right-0 left-0 z-50 flex items-center justify-between border-b border-gray-100 bg-white px-4 py-3 md:hidden">
        <span className="max-w-[200px] truncate text-sm font-bold">🐟 {p.business.name}</span>
        <button onClick={() => setOpen(!open)} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="flex-1 bg-black/30" onClick={() => setOpen(false)} />
          <div className="mt-[57px] flex w-64 flex-col bg-white px-3 py-6">{body}</div>
        </div>
      )}
      <div className="no-print h-[57px] md:hidden" />
    </>
  )
}
