/**
 * The one switch for the high-risk country reports (HRC and HRCA) drawn from
 * the circular's list (country pass, 11 December 2026).
 *
 * Off. Open question 12, "until answered": the three jurisdictions of MoET
 * circular MoET/AML/002/2026 ship as dated, sourced data, and the National
 * Committee page the guidance names for the reports (SR-077) must be
 * retrieved "before relying on the data for HRC". The circular never mentions
 * HRC or HRCA. So while this is false the report engine is given no country
 * list: no HRC or HRCA draft is written from a country, no payment carries the
 * report marker for one, and the hold that follows a report
 * (proceed.high_risk_country_hold) has no report to follow.
 *
 * Risk scoring is not behind this switch: every risk assessment reads the same
 * list (`highRiskCountriesFor` in `usecases/_countries.ts`), as question 12's
 * "until answered" allows.
 *
 * Turn it on only once question 12 is answered and the list behind
 * `aeHighRiskCountryList()` is confirmed as the one the reports follow. Then
 * the engine proposes HRC as question 28's "until answered" says: a payment
 * from a listed country, or a party on the deal who lives in or is a national
 * of one, the party-only case carrying a gap for the officer to confirm.
 */
export const HIGH_RISK_COUNTRY_REPORTS_ON: boolean = false
