import Link from 'next/link'
import { config } from '@/lib/config'

export const metadata = { title: 'Privacy' }

export default function PrivacyPage() {
  const name = config.appName
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 text-sm leading-relaxed text-gray-700">
      <Link href="/" className="text-brand-600">← Home</Link>
      <h1 className="mt-6 mb-2 text-3xl font-bold text-gray-900">Privacy Policy</h1>
      <p className="mb-8 text-xs text-gray-400">Draft for legal review. Last updated December 18, 2026.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Who we are</h2>
      <p>{name} provides software that businesses use to collect and manage their own customer relationships. When you sign up through a business&apos;s form, that business is responsible for your information and {name} processes it on the business&apos;s behalf.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">No shared network</h2>
      <p>Each business&apos;s contacts are kept separate. We do not run a consumer network, public directory or cross-business search, and we do not sell or share one business&apos;s contacts with another.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">What a business collects</h2>
      <p>Typically your name, email address and optionally phone number, the date and form you used, and your choices about marketing. We keep a record of the exact consent wording you were shown and when you agreed or withdrew.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Your choices</h2>
      <p>Every marketing email has an unsubscribe link that works without logging in. You can also contact the business directly to access or delete your information.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Business account holders</h2>
      <p>We collect account details (name, email), business profile and billing information (processed by our payment provider). We use it to provide and secure the service.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Security and retention</h2>
      <p>Data is encrypted in transit, isolated per business at the database level and retained while the business&apos;s account is active or as required by law. Businesses can export or delete their data.</p>
    </main>
  )
}
