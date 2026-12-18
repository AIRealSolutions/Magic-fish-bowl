'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/admin', label: 'Overview', exact: true },
  { href: '/admin/businesses', label: 'Businesses' },
  { href: '/admin/admins', label: 'Admins' },
  { href: '/admin/activity', label: 'Activity' },
]

export default function AdminNav() {
  const pathname = usePathname()
  return (
    <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4">
      {ITEMS.map((i) => {
        const active = i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + '/')
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              'border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap',
              active ? 'border-amber-400 text-white' : 'border-transparent text-gray-400 hover:text-white',
            )}
          >
            {i.label}
          </Link>
        )
      })}
    </nav>
  )
}
