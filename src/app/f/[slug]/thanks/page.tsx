import { notFound } from 'next/navigation'
import { brandColor, getPublicFishbowl } from '../data'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false } }

export default async function ThanksPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ code?: string }>
}) {
  const { slug } = await params
  const { code } = await searchParams
  const f = await getPublicFishbowl(slug)
  if (!f) notFound()
  const color = brandColor(f)
  const safeCode = code && /^[A-Z0-9]{4,16}$/.test(code) ? code : null
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="card w-full max-w-md text-center">
        <div className="mb-3 text-5xl">🎉</div>
        <h1 className="mb-2 text-xl font-bold text-gray-900">{f.thank_you_text}</h1>
        <p className="text-sm text-gray-500">{f.business_name}</p>
        {safeCode && f.offer_title && (
          <div className="mt-6 rounded-2xl border-2 border-dashed p-5" style={{ borderColor: color }}>
            <div className="text-sm font-semibold text-gray-700">{f.offer_title}</div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-widest" style={{ color }}>{safeCode}</div>
            <div className="mt-2 text-xs text-gray-500">Show this code to redeem. Screenshot it for later.</div>
          </div>
        )}
      </div>
    </main>
  )
}
