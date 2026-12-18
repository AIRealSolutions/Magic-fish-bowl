/** Shows ?ok= / ?error= messages set by server actions after a redirect. */
export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={
        'mb-6 rounded-xl border px-4 py-3 text-sm ' +
        (error ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-700')
      }
    >
      {error ?? ok}
    </div>
  )
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>

export async function flashFrom(searchParams: SearchParams) {
  const sp = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  return { ok: one(sp.ok), error: one(sp.error), sp, one }
}
