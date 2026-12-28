import { z } from 'zod'

// Change this version when the agreement changes, independently of app releases.
export const termsVersion = '1.0'
export const licenseId = 'PolyForm-Noncommercial-1.0.0'
export const acceptanceKey = 'researchpal:v1:acceptance'
const acceptance = z.strictObject({
  terms: z.literal(termsVersion),
  license: z.literal(licenseId),
  language: z.enum(['en', 'th']),
  acceptedAt: z.iso.datetime(),
})

export type Acceptance = z.infer<typeof acceptance>
export type LegalLanguage = Acceptance['language']

export function readAcceptance(): Acceptance | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(acceptanceKey) ?? 'null')
    return acceptance.safeParse(saved).data
  } catch { return undefined }
}

export function acceptTerms(language: LegalLanguage) {
  const record: Acceptance = { terms: termsVersion, license: licenseId, language, acceptedAt: new Date().toISOString() }
  try {
    localStorage.setItem(acceptanceKey, JSON.stringify(record))
    return { record, saved: true }
  } catch {
    return { record, saved: false }
  }
}
