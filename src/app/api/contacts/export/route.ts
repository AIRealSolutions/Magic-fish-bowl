import { NextResponse } from 'next/server'
import { requireTenant } from '@/lib/tenant'
import { can } from '@/lib/roles'
import { toCsv } from '@/lib/csv'
import { createAdminClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/** Owner/manager export of THIS business's contacts with consent status. Audited; formula-safe. */
export async function GET() {
  const { supabase, business, role, user } = await requireTenant()
  if (!can(role, 'exportContacts')) return NextResponse.json({ error: { message: 'forbidden' } }, { status: 403 })

  const rows: unknown[][] = [['Name', 'Email', 'Phone', 'Tags', 'Source', 'Added', 'Email marketing', 'Consent updated', 'Consent source']]
  const PAGE = 1000
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('contacts')
      .select('id, full_name, email, phone, tags, source, created_at')
      .eq('business_id', business.id)
      .order('created_at')
      .range(from, from + PAGE - 1)
    if (error) return NextResponse.json({ error: { message: 'export failed' } }, { status: 500 })
    if (!data?.length) break
    const { data: consent } = await supabase
      .from('contact_consent_status')
      .select('contact_id, decision, occurred_at, source')
      .in('contact_id', data.map((d) => d.id))
      .eq('channel', 'email')
      .eq('purpose', 'marketing')
    const by = new Map((consent ?? []).map((c) => [c.contact_id, c]))
    for (const c of data) {
      const k = by.get(c.id)
      rows.push([c.full_name, c.email, c.phone, (c.tags ?? []).join(';'), c.source, c.created_at, k?.decision ?? 'unknown', k?.occurred_at ?? '', k?.source ?? ''])
    }
    if (data.length < PAGE) break
  }

  await createAdminClient().from('audit_log').insert({
    business_id: business.id,
    actor_user_id: user.id,
    action: 'contacts.exported',
    meta: { rows: rows.length - 1 },
  })

  const filename = `${business.slug}-contacts-${new Date().toISOString().slice(0, 10)}.csv`
  return new NextResponse(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
