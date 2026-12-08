# Open questions

Nothing here is guessed. Each item says what we do not know, what it blocks, and what the build does until it is answered. Row ids refer to `docs/REGULATORY_MAP.md`.

Last updated: 8 December 2026 (M0; items 26 to 28 added by the engine review).

## Core rules

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 1 | **Resolved on 8 December 2026.** The existing code never reached the repository, and the owner asked for the platform to be built new here. | There is no tanker app to keep alive. The shared modules (Sumsub client, screening, hashing, store) are written new, and the schema proposal stands on its own. | Closed. If the earlier code is recovered, compare its Sumsub client and screening rules with `packages/core/src/platform`. |
| 2 | **MoE Circular 05/2022 on the REAR could not be read.** The link in the brief returns 404 (`sedd.ae` redirects to an address that does not exist). | The real estate guidance gives the three REAR triggers but no deadline, no document list, no filing platform and no definition of linked payments (RE-111 to RE-118). | `evaluateTriggers()` can be built for the three triggers. The REAR deadline is `null` in the pack and listed in the pack's `gaps`, which the console shows to the officer as "Deadline not confirmed". A test pins the list of gaps so none is added silently. |
| 3 | **How are multiple cash payments linked for the AED 55,000 REAR trigger?** The guidance says "be it in a single payment or multiple payments" (RE-112) with no time window and no definition. "Linked" appears only in the occasional-transaction rule (DG-186), which is a different duty. | It decides whether cash is summed per deal, per buyer across deals, or within a period. | Sum all cash payments on the same deal, with no time limit. This is the narrowest reading the wording supports. Cross-deal linking is flagged for the officer, not automated. |
| 4 | **What is the deadline for filing a REAR?** Not in any source read. | Drives the queue, deadline chips and reminders. | See 2. |

## Sanctions procedure

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 5 | **Where does "partial name match report within five business days" come from?** It is in none of the sources read. The Guidelines say sanctions procedure is outside their scope and point to EOCN guidance under Cabinet Decision No. 74 of 2020 (DG-006, DG-007). | It is an M4 acceptance test. | Read the EOCN guidance for DNFBPs before M4. Needs network access to the EOCN site (`www.uaeiec.gov.ae`, listed in the Guidelines' useful links). |
| 6 | **When exactly are CNMR and PNMR filed, by whom, to whom, with what content?** The Guidelines name them once, in a list (DG-094). | Typed report drafts for both. | Report types exist in the pack as stubs with no fields. |
| 7 | **What is the official source and format of the UAE Local Terrorist List?** The sources name the list as mandatory (RE-026) and give no publisher, address or format. | Our own second screening check. | Sumsub screening only. Our own list check ships when the source is confirmed. |
| 8 | **How often must existing customers be re-screened?** The sources say "regularly" (RE-026, RE-052). | The daily re-screening job is our choice, not a stated rule. | Daily, described in the product as our practice, not as the law. |

## Reports

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 9 | **Does the UAE FIU publish a goAML XML schema for REAR, STR, SAR, HRC, HRCA, CNMR and PNMR?** No source read mentions one. The registration guide describes web login only and says report guides are on the FIU website. | XML generation against a schema, or a field-by-field copy view. | Field-by-field copy view. |
| 10 | **What fields does each goAML form require?** The Guidelines give the narrative structure of an STR or SAR (section 10.9.1) and nothing for the other types. The goAML report guides sit behind the goAML login. | "Every field the goAML form requires" cannot be met from public sources. | Needs the report guides from a registered goAML user. |
| 11 | **Is there a numeric deadline for an STR or SAR?** The Guidelines say "without delay" and "immediately" and refer to "the reporting timeline established in the guidance" without giving it. | Deadline chips. | No countdown for STR or SAR. The queue shows them at the top with "File without delay". |
| 12 | **Which high-risk country list drives HRC and HRCA?** The Guidelines say the list "can be found on NAMLCFTC website" (DG-319) and give only the home page. | Dated country data with a source, for risk scoring and for the HRC trigger. | No country data is shipped. The pack requires a dated, sourced list and a test fails if it is absent. |
| 13 | **What is the source for the FATF lists?** The Guidelines name FATF "Call for Action" and "Increased Monitoring" as inputs and give only `fatf-gafi.org`. | Same as 12. | Same as 12. |
| 14 | **The brief omits AIF, AIFT and RFI.** These are replies to FIU requests through the goAML message board (DG-311 to DG-316). Should the console track them? | An FIU request is a deadline the officer must not miss. | Proposed: a simple "FIU request" record on a report, in M4. Awaiting your decision. |

## Customer checks

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 15 | **Who are "connected counterparties"?** The guidance requires verifying "all customers, beneficial owners, and connected counterparties" (RE-015) and does not define the term. | Whether a broker acting for the buyer must verify the seller, or only identify them. | Both sides are verified, as the brief assumed. |
| 16 | **Does the financial free zone limit matter for our first customers?** MoET supervises the mainland and commercial free zones only (DG-001). | A DIFC or ADGM brokerage needs a different pack. | Sign-up asks for the licensing authority and accepts mainland and commercial free zone licences only. |
| 17 | **Law versus guidance.** Every row cites guidance. Federal Decree-Law No. 10 of 2025 and Cabinet Resolution No. 134 of 2025 have not been read, and the Guidelines say the law prevails (DG-004). | Rule sources should cite the law where the law states the rule. | Rules cite the guidance. A legal review should confirm each against the law before launch. |
| 18 | **The National Risk Assessment has not been read.** The guidance says the sector's inherent risk is High (RE-036). The brief's "2024", "mainland brokers" and "high residual risk" are not in the sources read. | Marketing claims. | Copy says "the national risk assessment rates the real estate sector's inherent risk as high" and nothing more. |

## Data and vendors

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 19 | **Are there data residency rules?** None of the sources read states one. They require records to be available to authorities "without undue delay" and protected from unauthorised access. UAE data protection law has not been read. | Supabase region, `docs/DATA.md`. | Not decided. Needs legal advice. |
| 20 | **Which Supabase regions exist, and is there one in the UAE or the wider region?** Not checked: it depends on 19. | Hosting. | Not decided. |
| 21 | **What does the Sumsub contract allow?** Reusable KYC Share, processing inside the Middle East and Africa, company applicants, ongoing monitoring. | M3 and M10. | Reusable KYC Share stays behind a feature flag. Needs the contract. |
| 22 | **Sumsub endpoints: read and confirmed on 8 December 2026, with three points the documentation leaves open.** Every path, method, header, the signing string and the webhook check in `packages/core/src/platform/sumsub.ts` were compared with `docs.sumsub.com` by the builder and again by an independent review, and all match. Still open: (a) the docs name no field that is unique per webhook delivery, so duplicates are dropped on the SHA-256 of the raw body; (b) the docs name no signed timestamp, so a captured webhook can be replayed once its key has left the seen-store; (c) the endpoints for reusable KYC Share, document download and ongoing monitoring set-up have not been read and are not implemented. Nothing in the client has been run against a live Sumsub account. | M3 and M10. | Webhooks are treated as a prompt to fetch the applicant's review status from the API, never as the result itself. Ask Sumsub whether a delivery id or signed timestamp exists. Read the remaining endpoints before building on them. |

## Design

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 23 | **Three colours in the brief miss 3:1 contrast for icons and dots.** lagoon-500 on lagoon-50 (2.88), saffron-500 on white (2.27) and on saffron-50 (2.13), hold-500 on hold-50 (2.75). | The brief says to adjust shades rather than break contrast. | Darkened in `packages/ui/tokens.css`: lagoon-500 `#0E9D8A`, saffron-500 `#B48800`, hold-500 `#E96107`. The saffron change is visible. The alternative is to keep the brief's values for fills and use the 700 shade for every icon and dot. |
| 24 | **ink-3 (`#8A93A8`) is 3.07:1 on white.** | It passes only as disabled or placeholder text, which WCAG exempts. | Never used for text a person needs to read. The contrast script does not test it as text. |
| 25 | **Arabic copy needs a native reviewer.** | Section 17 of the brief. | Every string is logged in `docs/COPY_REVIEW.md` from M3. |

## Engine readings (added by the independent review of the sector pack and engine)

| # | Question | Why it matters | Until answered |
|---|---|---|---|
| 26 | **In the cash trigger for the REAR, does "the amount is AED 55,000 or more" mean the cash paid or the value of the deal?** The wording is "where the method of payment includes cash and the amount is AED 55,000 or more" (RE-112). The row's own note says the cash reading is the most natural one, but the text does not say so. | Under the other reading, any cash at all on a freehold deal worth AED 55,000 or more would call for a report. | The engine fires on the cash total. Whenever a freehold deal has cash below AED 55,000, `evaluateTriggers()` returns a gap that asks the officer to confirm, whether or not the price is recorded. |
| 27 | **Which days count as "working days" for the three-working-day hold after an HRC or HRCA report, and which public holidays apply?** The Guidelines say "three working days" (DG-317, DG-318) and define neither. No source read gives the working week or a holiday calendar. | The hold end date. Counting too few non-working days would let a transaction go ahead early. | `addBusinessDays()` defaults to a Saturday and Sunday weekend, which is our assumption and not a sourced fact, and ships no holidays. The caller must supply a sourced holiday list. `canProceed()` says in the blocker text when no holiday list was supplied. The same default is used for the unconfirmed five-business-day count in question 5. |
| 28 | **What makes a transaction "related to" a high-risk country for the HRC report?** The Guidelines say "transactions related to high-risk countries as defined by NAMLCFTC" (DG-317) and do not say whether a party's nationality, residence or place of incorporation is enough, or only the flow of funds. | Whether the HRC proposal, and the hold that follows it, applies to a deal whose only link is a party's country. | The engine proposes an HRC when a payment comes from a listed country or a party on the deal lives in, is a national of, or is registered in one. When the only link is a party, the result carries a gap asking the officer to confirm. |
