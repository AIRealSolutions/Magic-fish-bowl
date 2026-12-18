import { clsx, type ClassValue } from 'clsx'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

export function formatDate(iso: string | null | undefined, tz?: string): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: tz }).format(new Date(iso))
  } catch {
    return new Date(iso).toLocaleDateString()
  }
}

export function formatDateTime(iso: string | null | undefined, tz?: string): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz }).format(new Date(iso))
  } catch {
    return new Date(iso).toLocaleString()
  }
}

export const CATEGORIES = [
  { value: 'real_estate', label: 'Real estate' },
  { value: 'restaurant', label: 'Restaurant / food' },
  { value: 'retail', label: 'Retail / shopping' },
  { value: 'salon', label: 'Salon / spa' },
  { value: 'fitness', label: 'Gym / fitness' },
  { value: 'health', label: 'Health / medical' },
  { value: 'services', label: 'Professional services' },
  { value: 'home_services', label: 'Home services' },
  { value: 'events', label: 'Events / entertainment' },
  { value: 'nonprofit', label: 'Nonprofit / community' },
  { value: 'other', label: 'Other' },
]

export const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'UTC',
]

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback = '/biz/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback
  return next
}

export function isHexColor(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v)
}

/** Whole days from now until `iso` (negative if past). */
export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)
}

export function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}
