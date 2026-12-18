import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { randomBytes } from 'node:crypto'
import { brandColor, getPublicFishbowl } from './data'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = await getPublicFishbowl((await params).slug)
  return f ? { title: `${f.headline} · ${f.business_name}`, robots: { index: false } } : { title: 'Not found' }
}

export default async function FishbowlPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { error } = await searchParams
  const f = await getPublicFishbowl(slug)
  if (!f) notFound()
  const color = brandColor(f)
  const nonce = randomBytes(12).toString('hex')

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="h-2" style={{ background: color }} />
      <div className="mx-auto max-w-md px-4 py-10">
        <div className="mb-6 text-center">
          {f.brand?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.brand.logo_url} alt={f.business_name} className="mx-auto mb-3 h-16 w-auto object-contain" />
          ) : (
            <div className="mb-2 text-sm font-semibold tracking-wide uppercase" style={{ color }}>{f.business_name}</div>
          )}
          <h1 className="text-2xl font-bold text-gray-900">{f.headline}</h1>
          {f.description && <p className="mt-2 text-sm whitespace-pre-line text-gray-600">{f.description}</p>}
        </div>

        {f.offer_title && (
          <div className="mb-6 rounded-2xl border-2 border-dashed p-4 text-center" style={{ borderColor: color }}>
            <div className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Sign up and get</div>
            <div className="text-lg font-bold text-gray-900">{f.offer_title}</div>
            {f.offer_description && <div className="mt-1 text-xs text-gray-500">{f.offer_description}</div>}
          </div>
        )}

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        <form method="post" action={`/api/public/fishbowls/${slug}/submit`} className="card space-y-4">
          <input type="hidden" name="nonce" value={nonce} />
          <input type="hidden" name="version" value={f.version} />
          {/* Honeypot: real people never see or fill this. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px' }}>
            <label>Company website<input name="website" tabIndex={-1} autoComplete="off" /></label>
          </div>
          <div>
            <label className="label" htmlFor="full_name">Name</label>
            <input id="full_name" name="full_name" className="input" autoComplete="name" maxLength={120} required />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" className="input" autoComplete="email" maxLength={254} required={!f.require_phone} />
          </div>
          {f.ask_phone && (
            <div>
              <label className="label" htmlFor="phone">Mobile phone {f.require_phone ? '' : <span className="text-gray-400">(optional)</span>}</label>
              <input id="phone" name="phone" type="tel" className="input" autoComplete="tel" maxLength={32} required={f.require_phone} />
            </div>
          )}
          <label className="flex items-start gap-3 text-sm text-gray-700">
            <input type="checkbox" name="email_opt_in" value="1" className="mt-1 h-4 w-4" />
            <span>{f.email_consent_text}</span>
          </label>
          {f.sms_enabled && f.sms_consent_text && f.ask_phone && (
            <label className="flex items-start gap-3 text-sm text-gray-700">
              <input type="checkbox" name="sms_opt_in" value="1" className="mt-1 h-4 w-4" />
              <span>{f.sms_consent_text}</span>
            </label>
          )}
          <button type="submit" className="w-full rounded-xl px-5 py-3 font-semibold text-white" style={{ background: color }}>
            Drop me in the fishbowl
          </button>
          <p className="text-center text-xs text-gray-400">
            Your information goes only to {f.business_name}. Signing up does not require agreeing to marketing.
          </p>
        </form>
        {f.postal_address && <p className="mt-6 text-center text-xs text-gray-400">{f.business_name} · {f.postal_address}</p>}
      </div>
    </main>
  )
}
