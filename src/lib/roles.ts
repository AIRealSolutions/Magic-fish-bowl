export type Role = 'owner' | 'manager' | 'marketer' | 'staff' | 'analyst'

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager',
  marketer: 'Marketer',
  staff: 'Staff / capture',
  analyst: 'Analyst (read-only)',
}

export const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including billing, team and domains.',
  manager: 'Run the business: contacts, export, approve and send campaigns.',
  marketer: 'Build fishbowls, offers and campaign drafts. Cannot send or export.',
  staff: 'Capture contacts and redeem offers at the counter. Cannot export.',
  analyst: 'Read-only reports. No customer contact details.',
}

const CAN = {
  manageTeam: ['owner'],
  manageBilling: ['owner'],
  manageDomains: ['owner'],
  editSettings: ['owner', 'manager'],
  exportContacts: ['owner', 'manager'],
  deleteContacts: ['owner', 'manager'],
  viewContacts: ['owner', 'manager', 'marketer', 'staff'],
  editContacts: ['owner', 'manager', 'marketer', 'staff'],
  buildMarketing: ['owner', 'manager', 'marketer'],
  sendCampaigns: ['owner', 'manager'],
  viewCampaigns: ['owner', 'manager', 'marketer', 'analyst'],
  redeemOffers: ['owner', 'manager', 'marketer', 'staff'],
} as const satisfies Record<string, readonly Role[]>

export type Capability = keyof typeof CAN

export function can(role: Role | null | undefined, cap: Capability): boolean {
  return !!role && (CAN[cap] as readonly Role[]).includes(role)
}
