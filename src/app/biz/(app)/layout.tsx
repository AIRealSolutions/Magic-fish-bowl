import { requireTenant } from '@/lib/tenant'
import { config } from '@/lib/config'
import { can } from '@/lib/roles'
import { daysUntil } from '@/lib/utils'
import BizNav from './BizNav'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business, role, memberships, user } = await requireTenant()
  const trialDaysLeft =
    business.subscription_status === 'trialing' && business.trial_ends_at
      ? daysUntil(business.trial_ends_at)
      : null
  return (
    <div className="flex min-h-screen bg-gray-50">
      <BizNav
        appName={config.appName}
        business={{ id: business.id, name: business.name, plan: business.plan, status: business.subscription_status }}
        role={role}
        email={user.email ?? ''}
        trialDaysLeft={trialDaysLeft}
        switchable={memberships.map((m) => ({ id: m.business.id, name: m.business.name }))}
        show={{
          contacts: can(role, 'viewContacts'),
          campaigns: can(role, 'viewCampaigns'),
          marketing: can(role, 'buildMarketing') || role === 'staff',
          team: can(role, 'manageTeam'),
          billing: can(role, 'manageBilling') && config.mode === 'multi',
          settings: can(role, 'editSettings'),
          newBusiness: config.mode === 'multi' && config.allowSignup,
        }}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 p-6 md:p-8">{children}</main>
      </div>
    </div>
  )
}
