import { requirePlatformAdmin } from '@/lib/platform'
import { PageHeader } from '@/components/PageHeader'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { SubmitButton } from '@/components/SubmitButton'
import { formatDate } from '@/lib/utils'
import { grantAdmin, revokeAdmin } from '../actions'

export const metadata = { title: 'Admins' }

interface AdminRow { user_id: string; email: string | null; note: string | null; granted_by_email: string | null; created_at: string }

export default async function AdminAdmins({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await flashFrom(searchParams)
  const { supabase, user } = await requirePlatformAdmin()
  const { data, error: loadError } = await supabase.rpc('admin_list_platform_admins')
  if (loadError) throw new Error('Could not load admins')
  const rows = (data ?? []) as AdminRow[]
  return (
    <div>
      <PageHeader title="Platform admins" subtitle="People who can see and manage every business on this installation." />
      <Flash ok={ok} error={error} />
      <div className="card mb-8 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-100 text-xs text-gray-500">
            <tr>
              <th className="p-3 font-medium">Email</th>
              <th className="p-3 font-medium">Note</th>
              <th className="p-3 font-medium">Granted by</th>
              <th className="p-3 font-medium">Since</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.user_id} className="border-b border-gray-50">
                <td className="p-3">{a.email ?? a.user_id}{a.user_id === user.id && <span className="ml-2 text-xs text-gray-400">(you)</span>}</td>
                <td className="p-3 text-gray-500">{a.note ?? '—'}</td>
                <td className="p-3 text-gray-500">{a.granted_by_email ?? '—'}</td>
                <td className="p-3 text-gray-500">{formatDate(a.created_at)}</td>
                <td className="p-3 text-right">
                  {rows.length > 1 && (
                    <form action={revokeAdmin}>
                      <input type="hidden" name="user_id" value={a.user_id} />
                      <SubmitButton className="btn-danger py-1.5"
                        confirm={a.user_id === user.id ? 'Remove your own admin access?' : `Remove admin access for ${a.email}?`}>
                        Remove
                      </SubmitButton>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="card max-w-xl">
        <h2 className="mb-1 font-semibold">Add a platform admin</h2>
        <p className="mb-4 text-sm text-gray-500">They must already have an account. Admins can suspend any business and change plans.</p>
        <form action={grantAdmin} className="space-y-3">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="note">Note (optional)</label>
            <input id="note" name="note" maxLength={200} className="input" placeholder="e.g. Support" />
          </div>
          <SubmitButton confirm="Give this person admin access to every business?">Add admin</SubmitButton>
        </form>
      </section>
    </div>
  )
}
