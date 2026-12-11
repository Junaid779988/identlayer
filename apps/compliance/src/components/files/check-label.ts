import words from '../../messages/en/files.json'

export const BUYER_FILE_STEPS = ['identity', 'owners', 'sourceOfFunds', 'screening'] as const
export type BuyerFileStep = (typeof BUYER_FILE_STEPS)[number]
type PartyKind = keyof typeof words.pdf.check.owners

/**
 * The words for one check on a buyer file, in the PDF and on
 * /developer/files/[id]. The owners step is named for the buyer's kind
 * (trusts on every surface pass, 11 December 2026): "Owners behind the
 * company" for a company, "People behind the trust" for a trust, whose
 * trustee, settlor and beneficiaries are not owners (ER-058).
 */
export function buyerFileCheckLabel(step: BuyerFileStep, buyerKind: PartyKind | null): string {
  if (step === 'owners') return words.pdf.check.owners[buyerKind ?? 'individual']
  return words.pdf.check[step]
}
