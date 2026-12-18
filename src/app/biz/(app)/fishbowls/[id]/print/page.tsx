import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { requireCapability } from '@/lib/tenant'
import { publicBaseUrl } from '@/lib/urls'
import PrintButton from './PrintButton'

export const dynamic = 'force-dynamic'

export default async function PrintSign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, business } = await requireCapability('buildMarketing')
  const { data: f } = await supabase
    .from('fishbowls')
    .select('slug, headline, description, offer:offers(title)')
    .eq('id', id)
    .eq('business_id', business.id)
    .maybeSingle()
  if (!f) notFound()
  const url = `${await publicBaseUrl(business.id)}/f/${f.slug}`
  const svg = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
  const color = business.brand?.color && /^#[0-9a-fA-F]{6}$/.test(business.brand.color) ? business.brand.color : '#0284c7'
  const offer = (f.offer as unknown as { title: string } | null)?.title

  return (
    <div>
      <div className="no-print mb-6 flex justify-end"><PrintButton /></div>
      <div className="mx-auto flex aspect-[8.5/11] max-w-2xl flex-col items-center justify-between rounded-2xl border-8 bg-white p-12 text-center" style={{ borderColor: color }}>
        <div>
          <div className="text-xl font-semibold tracking-wide uppercase" style={{ color }}>{business.name}</div>
          <h1 className="mt-4 text-5xl font-extrabold text-gray-900">{f.headline}</h1>
          {f.description && <p className="mt-4 text-xl text-gray-600">{f.description}</p>}
          {offer && <p className="mt-6 inline-block rounded-full px-6 py-2 text-2xl font-bold text-white" style={{ background: color }}>{offer}</p>}
        </div>
        <div className="w-72" dangerouslySetInnerHTML={{ __html: svg }} />
        <div>
          <p className="text-2xl font-bold text-gray-900">Scan with your phone camera</p>
          <p className="mt-2 text-sm break-all text-gray-500">{url.replace(/^https?:\/\//, '')}</p>
        </div>
      </div>
    </div>
  )
}
