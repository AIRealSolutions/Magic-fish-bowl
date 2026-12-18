import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { config } from '@/lib/config'
import { getUser } from '@/lib/tenant'
import AuthForm from './AuthForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sign in' }

export default async function BizAuthPage({ searchParams }: { searchParams: Promise<{ next?: string; login?: string }> }) {
  const sp = await searchParams
  const user = await getUser()
  if (user && !sp.next) redirect('/biz/dashboard')
  return (
    <Suspense>
      <AuthForm appName={config.appName} defaultMode={sp.login === '1' ? 'login' : 'signup'} />
    </Suspense>
  )
}
