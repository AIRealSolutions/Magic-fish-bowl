import 'server-only'

/**
 * Attaches customer domains to this Vercel project (hosted mode). Requires
 * VERCEL_API_TOKEN + VERCEL_PROJECT_ID (+ VERCEL_TEAM_ID for team projects).
 */
const API = 'https://api.vercel.com'

function qs() {
  const team = process.env.VERCEL_TEAM_ID
  return team ? `?teamId=${encodeURIComponent(team)}` : ''
}

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}${qs()}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.VERCEL_API_TOKEN}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

export interface DomainStatus {
  verified: boolean
  misconfigured: boolean | null
  records: { type: string; name: string; value: string; reason?: string }[]
  error?: string
}

export function dnsInstructions(hostname: string): { type: string; name: string; value: string }[] {
  const labels = hostname.split('.')
  const apex = labels.length === 2
  return apex
    ? [{ type: 'A', name: '@', value: '76.76.21.21' }]
    : [{ type: 'CNAME', name: labels.slice(0, -2).join('.'), value: 'cname.vercel-dns.com' }]
}

export async function addProjectDomain(hostname: string): Promise<DomainStatus> {
  const pid = process.env.VERCEL_PROJECT_ID!
  const r = await call(`/v10/projects/${pid}/domains`, { method: 'POST', body: JSON.stringify({ name: hostname }) })
  if (!r.ok && r.data?.error?.code !== 'domain_already_in_use') {
    return { verified: false, misconfigured: null, records: [], error: r.data?.error?.message ?? `HTTP ${r.status}` }
  }
  return getProjectDomainStatus(hostname)
}

export async function getProjectDomainStatus(hostname: string): Promise<DomainStatus> {
  const pid = process.env.VERCEL_PROJECT_ID!
  const d = await call(`/v9/projects/${pid}/domains/${encodeURIComponent(hostname)}`)
  if (!d.ok) return { verified: false, misconfigured: null, records: [], error: d.data?.error?.message ?? `HTTP ${d.status}` }
  const records: DomainStatus['records'] = (d.data.verification ?? []).map(
    (v: { type: string; domain: string; value: string; reason?: string }) => ({
      type: v.type,
      name: v.domain,
      value: v.value,
      reason: v.reason,
    }),
  )
  const cfg = await call(`/v6/domains/${encodeURIComponent(hostname)}/config`)
  const misconfigured = cfg.ok ? !!cfg.data.misconfigured : null
  return { verified: !!d.data.verified, misconfigured, records }
}

export async function removeProjectDomain(hostname: string): Promise<void> {
  const pid = process.env.VERCEL_PROJECT_ID!
  await call(`/v9/projects/${pid}/domains/${encodeURIComponent(hostname)}`, { method: 'DELETE' })
}
