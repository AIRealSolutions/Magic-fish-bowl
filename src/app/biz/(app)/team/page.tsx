import { requireCapability } from '@/lib/tenant'
import { createAdminClient } from '@/lib/supabase/server'
import { ROLE_HELP, ROLE_LABELS, type Role } from '@/lib/roles'
import { formatDate } from '@/lib/utils'
import { Flash, flashFrom, type SearchParams } from '@/components/Flash'
import { PageHeader } from '@/components/PageHeader'
import { SubmitButton } from '@/components/SubmitButton'
import { changeRole, inviteMember, removeMember, revokeInvite } from './actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Team' }
const ROLES = Object.keys(ROLE_LABELS) as Role[]

export default async function TeamPage({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error, sp, one } = await flashFrom(searchParams)
  const link = one(sp.link)
  const { supabase, business, user } = await requireCapability('manageTeam')
  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase.from('business_members').select('user_id, role, status, created_at').eq('business_id', business.id).order('created_at'),
    supabase.from('business_invites').select('id, email, role, expires_at').eq('business_id', business.id).is('accepted_at', null),
  ])
  // Emails live in auth.users; look them up server-side for this business's members only.
  const admin = createAdminClient()
  const emails = new Map<string, string>()
  await Promise.all(
    (members ?? []).map(async (m) => {
      const { data } = await admin.auth.admin.getUserById(m.user_id)
      if (data.user?.email) emails.set(m.user_id, data.user.email)
    }),
  )

  return (
    <div>
      <PageHeader title="Team" subtitle="Give each person only the access they need." />
      <Flash ok={ok} error={error} />
      {link && <p className="mb-6 rounded-xl bg-gray-50 p-3 font-mono text-xs break-all">{link}</p>}
      <div className="card mb-8 overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <tbody>
            {(members ?? []).map((m) => (
              <tr key={m.user_id} className="border-b border-gray-50">
                <td className="p-3">{emails.get(m.user_id) ?? m.user_id}{m.user_id === user.id && <span className="ml-2 text-xs text-gray-400">(you)</span>}</td>
                <td className="p-3">
                  <form action={changeRole} className="flex gap-2">
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <select name="role" defaultValue={m.role} className="input py-1.5">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
                    <SubmitButton className="btn-secondary py-1.5">Save</SubmitButton>
                  </form>
                </td>
                <td className="p-3 text-right">
                  {m.user_id !== user.id && (
                    <form action={removeMember}><input type="hidden" name="user_id" value={m.user_id} /><SubmitButton className="btn-danger py-1.5" confirm="Remove this person?">Remove</SubmitButton></form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(invites ?? []).length > 0 && (
        <div className="card mb-8">
          <h2 className="mb-3 font-semibold">Pending invitations</h2>
          {(invites ?? []).map((i) => (
            <form key={i.id} action={revokeInvite} className="flex items-center justify-between border-b border-gray-50 py-2 text-sm">
              <span>{i.email} · {i.role} · expires {formatDate(i.expires_at)}</span>
              <input type="hidden" name="id" value={i.id} />
              <SubmitButton className="btn-secondary py-1">Revoke</SubmitButton>
            </form>
          ))}
        </div>
      )}

      <form action={inviteMember} className="card grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <div><label className="label" htmlFor="email">Invite by email</label><input id="email" name="email" type="email" required className="input" /></div>
        <div><label className="label" htmlFor="role">Role</label>
          <select id="role" name="role" className="input" defaultValue="staff">{ROLES.filter((r) => r !== 'owner').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>
        <SubmitButton>Send invite</SubmitButton>
        <ul className="space-y-1 text-xs text-gray-500 sm:col-span-3">{ROLES.map((r) => <li key={r}><strong>{ROLE_LABELS[r]}:</strong> {ROLE_HELP[r]}</li>)}</ul>
      </form>
    </div>
  )
}
