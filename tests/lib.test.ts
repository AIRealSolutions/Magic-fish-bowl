import { beforeAll, describe, expect, it } from 'vitest'
import { csvCell, toCsv } from '@/lib/csv'
import { escapeHtml, personalize, renderMarketingEmail, textToHtml } from '@/lib/email'
import { hashToken, signPreferenceToken, verifyPreferenceToken } from '@/lib/tokens'
import { safeNext, isHexColor } from '@/lib/utils'
import { slugify } from '@/lib/slug'
import { can } from '@/lib/roles'
import { isPrimaryHost } from '@/lib/config'

beforeAll(() => {
  process.env.MFB_TOKEN_SECRET = 'test-secret-test-secret-test-secret-1234'
  process.env.NEXT_PUBLIC_APP_URL = 'https://magicfishbowl.com'
})

describe('csv', () => {
  it('neutralises spreadsheet formulas', () => {
    for (const evil of ['=HYPERLINK("x")', '+1+1', '-2', '@SUM(A1)', '\tcmd']) {
      expect(csvCell(evil).startsWith(`"'`)).toBe(true)
    }
  })
  it('quotes and escapes', () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"')
    expect(toCsv([['a', null], [1, undefined]])).toBe('"a",""\r\n"1",""\r\n')
  })
})

describe('preference tokens', () => {
  it('round-trips', () => {
    const t = signPreferenceToken('biz-1', 'contact-1')
    expect(verifyPreferenceToken(t)).toEqual({ businessId: 'biz-1', contactId: 'contact-1' })
  })
  it('rejects tampering and cross-business reuse', () => {
    const t = signPreferenceToken('biz-1', 'contact-1')
    const [, sig] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ b: 'biz-2', c: 'contact-1', v: 1 })).toString('base64url') + '.' + sig
    expect(verifyPreferenceToken(forged)).toBeNull()
    expect(verifyPreferenceToken(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'))).toBeNull()
    expect(verifyPreferenceToken('garbage')).toBeNull()
  })
  it('hashes invite tokens deterministically', () => {
    expect(hashToken('abc')).toHaveLength(64)
    expect(hashToken('abc')).toBe(hashToken('abc'))
  })
})

describe('email rendering', () => {
  it('escapes HTML in content and names', () => {
    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;')
    expect(textToHtml('<b>hi</b>')).not.toContain('<b>')
  })
  it('only linkifies https URLs', () => {
    expect(textToHtml('see https://example.com')).toContain('href="https://example.com"')
    expect(textToHtml('javascript:alert(1)')).not.toContain('href')
  })
  it('personalises with a safe fallback', () => {
    expect(personalize('Hi {{first_name}} from {{ business_name }}', { first_name: 'Pat Smith', business_name: 'LK' })).toBe('Hi Pat from LK')
    expect(personalize('Hi {{first_name}}', { first_name: null, business_name: 'LK' })).toBe('Hi there')
  })
  it('always includes postal address and unsubscribe link', () => {
    const e = renderMarketingEmail({
      businessName: 'Lightkeeper <Realty>',
      postalAddress: '1 Main St, Wilmington, NC',
      subject: 'Hello {{first_name}}',
      bodyText: 'Body',
      contactName: 'Pat',
      preferencesUrl: 'https://x.test/p/tok',
    })
    expect(e.subject).toBe('Hello Pat')
    expect(e.html).toContain('1 Main St, Wilmington, NC')
    expect(e.html).toContain('https://x.test/p/tok')
    expect(e.html).toContain('Lightkeeper &lt;Realty&gt;')
    expect(e.text).toContain('Unsubscribe')
  })
})

describe('misc', () => {
  it('safeNext blocks open redirects', () => {
    expect(safeNext('/biz/contacts')).toBe('/biz/contacts')
    expect(safeNext('//evil.com')).toBe('/biz/dashboard')
    expect(safeNext('https://evil.com')).toBe('/biz/dashboard')
    expect(safeNext('/\\evil.com')).toBe('/biz/dashboard')
  })
  it('slugify', () => {
    expect(slugify('Lightkeeper Realty, LLC!')).toBe('lightkeeper-realty-llc')
    expect(slugify('Café Olé')).toBe('cafe-ole')
    expect(slugify('A')).toMatch(/^[a-z0-9-]{3,}$/)
  })
  it('hex colors', () => {
    expect(isHexColor('#0284c7')).toBe(true)
    expect(isHexColor('red; background:url(x)')).toBe(false)
  })
  it('role capabilities', () => {
    expect(can('staff', 'exportContacts')).toBe(false)
    expect(can('marketer', 'sendCampaigns')).toBe(false)
    expect(can('manager', 'sendCampaigns')).toBe(true)
    expect(can('analyst', 'viewContacts')).toBe(false)
    expect(can('owner', 'manageBilling')).toBe(true)
  })
  it('primary vs custom hosts', () => {
    expect(isPrimaryHost('magicfishbowl.com')).toBe(true)
    expect(isPrimaryHost('magicfishbowl-git-x.vercel.app')).toBe(true)
    expect(isPrimaryHost('join.lightkeeperrealty.com')).toBe(false)
  })
})
