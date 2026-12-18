/** Shared, client-safe constants for the platform admin console. */
export const PLAN_OPTIONS = ['starter', 'pro', 'agency'] as const
export const STATUS_OPTIONS = ['trialing', 'active', 'past_due', 'canceled', 'unmanaged'] as const

export function statusTone(status: string, suspended: boolean): 'green' | 'yellow' | 'red' | 'blue' | 'gray' {
  if (suspended) return 'red'
  if (status === 'active' || status === 'unmanaged') return 'green'
  if (status === 'trialing') return 'blue'
  if (status === 'past_due') return 'yellow'
  return 'gray'
}
