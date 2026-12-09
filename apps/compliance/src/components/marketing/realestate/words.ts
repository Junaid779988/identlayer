/**
 * The real estate page's own placeholders (docs/site/v2/DIRECTION.md,
 * section 10.2). The second buyer is the one the ownership chapter draws: a
 * harder structure than unit 1804's, three companies deep with a nominee.
 * Invented, like every name on the site: names contain "Demo".
 *
 * Three-word names and instrument names cannot sit in the message files (the
 * sentence-case check reads them as Title Case), so they arrive here.
 */
export const ANOTHER_BUYER = {
  buyer: 'Demo Ventures Ltd',
  capital: 'Demo Capital Ltd',
  nominee: 'Demo Nominees Ltd',
  /** Shares of Demo Capital Ltd. The nominee's 60% is held for Demo Owner Three. */
  owners: [
    { name: 'Demo Owner Three', share: 60, via: 'nominee' },
    { name: 'Demo Owner Four', share: 30, via: 'direct' },
    { name: 'Demo Owner Five', share: 10, via: 'direct' },
  ],
  buyerShare: 100,
} as const

export const RE_WORDS = {
  cr74: 'Cabinet Resolution No. 74 of 2020',
  buyerB: ANOTHER_BUYER.buyer,
  capital: ANOTHER_BUYER.capital,
  nominee: ANOTHER_BUYER.nominee,
  ownerThree: ANOTHER_BUYER.owners[0].name,
  ownerFour: ANOTHER_BUYER.owners[1].name,
  ownerFive: ANOTHER_BUYER.owners[2].name,
} as const

/** The beneficial ownership threshold the chapter draws against, from DG-177 and DG-202. */
export const OWNER_THRESHOLD = 25

/** The six chapters, in order, with their anchors. */
export const CHAPTERS = ['buyer', 'owners', 'funds', 'screening', 'report', 'kept'] as const
export type Chapter = (typeof CHAPTERS)[number]
