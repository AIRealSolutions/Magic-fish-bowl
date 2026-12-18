import { randomBytes } from 'node:crypto'

export function slugify(input: string, max = 40): string {
  const s = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '')
  return s.length >= 3 ? s : `biz-${s}`.replace(/-+$/, '') + '-x'
}

export function randomSuffix(len = 5): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const bytes = randomBytes(len)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}
