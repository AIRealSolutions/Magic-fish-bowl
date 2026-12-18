import Link from 'next/link'
import { Badge } from '@/components/Badge'
import { statusTone } from '@/lib/platform-ui'
import { formatDate } from '@/lib/utils'

export interface BusinessRow {
  id: string; name: string; slug: string; plan: string; subscription_status: string; trial_ends_at: string | null
  suspended_at: string | null; created_at: string; owner_email: string | null; members: number; contacts: number
  fishbowls: number; domains: number; total: number
}

export function BusinessTable({ rows }: { rows: BusinessRow[] }) {
  if (rows.length === 0) return <div className="card text-sm text-gray-500">No businesses yet.</div>
  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-100 text-xs text-gray-500">
          <tr>
            <th className="p-3 font-medium">Business</th>
            <th className="p-3 font-medium">Owner</th>
            <th className="p-3 font-medium">Plan</th>
            <th className="p-3 text-right font-medium">Contacts</th>
            <th className="p-3 text-right font-medium">Team</th>
            <th className="p-3 font-medium">Created</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} className="border-b border-gray-50 hover:bg-gray-50">
              <td className="p-3">
                <Link href={`/admin/businesses/${b.id}`} className="font-medium text-gray-900 hover:text-brand-700">{b.name}</Link>
                <div className="text-xs text-gray-400">{b.slug}</div>
              </td>
              <td className="p-3 text-gray-600">{b.owner_email ?? '—'}</td>
              <td className="p-3">
                <div className="flex flex-wrap gap-1">
                  <Badge tone="gray">{b.plan}</Badge>
                  <Badge tone={statusTone(b.subscription_status, !!b.suspended_at)}>
                    {b.suspended_at ? 'suspended' : b.subscription_status.replace('_', ' ')}
                  </Badge>
                </div>
              </td>
              <td className="p-3 text-right tabular-nums">{Number(b.contacts).toLocaleString()}</td>
              <td className="p-3 text-right tabular-nums">{b.members}</td>
              <td className="p-3 text-gray-500">{formatDate(b.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
