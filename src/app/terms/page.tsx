import Link from 'next/link'
import { config } from '@/lib/config'

export const metadata = { title: 'Terms' }

export default function TermsPage() {
  const name = config.appName
  return (
    <main className="mx-auto max-w-3xl px-4 py-16 text-sm leading-relaxed text-gray-700">
      <Link href="/" className="text-brand-600">← Home</Link>
      <h1 className="mt-6 mb-2 text-3xl font-bold text-gray-900">Terms of Service</h1>
      <p className="mb-8 text-xs text-gray-400">Draft for legal review. Last updated December 18, 2026.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">The service</h2>
      <p>{name} is business software for capturing and managing a business&apos;s own customer contacts and marketing. It is not a consumer network or marketplace.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Your data</h2>
      <p>You own your customer data. You may export it at any time. We process it only to provide the service to you and do not share it with other businesses.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Your responsibilities</h2>
      <p>You are responsible for having permission to contact the people in your account and for complying with applicable law, including CAN-SPAM, the TCPA and state privacy laws. Do not import lists you do not have permission to market to. Text messaging is not enabled until additional consent requirements are met.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Trials and billing</h2>
      <p>New accounts start with a free trial that does not require a card. To continue after the trial, choose a plan on the Billing page; billing starts when you subscribe. Cancel any time from the billing portal; your data remains exportable.</p>

      <h2 className="mt-8 mb-2 text-lg font-semibold text-gray-900">Acceptable use</h2>
      <p>No spam, deceptive offers, harassment or unlawful content. We may suspend sending for accounts with high complaint or bounce rates.</p>
    </main>
  )
}
