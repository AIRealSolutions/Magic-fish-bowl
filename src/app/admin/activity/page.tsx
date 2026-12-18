import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/platform'
import { PageHeader } from '@/components/PageHeader'
import { formatDateTime } from '@/lib/utils'

export const metadata = { title: 'Activity' }

interface Row {
  action: string; business_id: string | null; business_name: string | null; target: string | null
  meta: Record<string, unknown>; actor_email: string | null; created_at: string
}

const LABELS: Record<string, string> = {
  'platform.plan_changed': 'Changed plan',
  'platform.business_suspended': 'Suspended business',
  'platform.business_unsuspended': 'Lifted suspension',
  'platform.admin_granted': 'Granted admin',
  'platform.admin_revoked': 'Removed admin',
}

function detail(r: Row): string {
  const m = r.meta ?? {}
  if (r.action === 'platform.plan_changed') {
    const to = (m.to ?? {}) as Record<string, string>
    return `→ ${to.plan} / ${to.status}${m.note ? ` (${m.note})` : ''}`
  }
  if (r.action === 'platform.business_suspended') return String(m.reason ?? '')
  return ''
}

export default async function AdminActivity() {
  const { supabase } = await requirePlatformAdmin()
  const { data, error } = await supabase.rpc('admin_platform_audit', { p_limit: 200 })
  if (error) throw new Error('Could not load activity')
  const rows = (data ?? []) as Row[]
  return (
    <div>
      <PageHeader title="Admin activity" subtitle="Every action taken by a platform admin." />
      {rows.length === 0 ? (
        <div className="card text-sm text-gray-500">No admin actions yet.</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-gray-50 align-top">
                  <td className="p-3 whitespace-nowrap text-gray-500">{formatDateTime(r.created_at)}</td>
                  <td className="p-3 text-gray-600">{r.actor_email ?? '—'}</td>
                  <td className="p-3 font-medium">{LABELS[r.action] ?? r.action}</td>
                  <td className="p-3">
                    {r.business_id ? (
                      <Link href={`/admin/businesses/${r.business_id}`} className="text-brand-700 hover:underline">{r.business_name}</Link>
                    ) : null}
                    <span className="ml-1 text-gray-500">{detail(r)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
