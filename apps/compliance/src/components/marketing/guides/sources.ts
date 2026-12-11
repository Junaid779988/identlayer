/**
 * Where to read each document a guide cites. Copied from
 * docs/regulatory/sources.json, which records when each was retrieved and that
 * it was read in full; sources.test.ts fails if a URL here drifts from it.
 */
import type { DocKey } from './guides'

export const SOURCES: Record<DocKey, { id: string; url: string }> = {
  dg: { id: 'dnfbp-guidelines', url: 'https://www.moet.gov.ae/documents/20121/4623433/DNFBP+Guidelines+-+March+2026-en.pdf' },
  re: { id: 're-supplemental', url: 'https://www.moet.gov.ae/documents/20121/4623433/Supplemental+Guidance+for+Real+Estate+Agents+%26+Brokers+-+2026-en.pdf' },
  ga: { id: 'goaml-registration', url: 'https://www.moet.gov.ae/documents/20121/0/goAML%2BSystem%2BRegistration%2BGuide%2B%2B-%2BgoAML%2Bupdated%2Bversion.pdf/88a7d25b-a019-d1a2-1876-8c91afc258d4' },
  fl: {
    id: 'decree-law-10-2025',
    url: 'https://www.moet.gov.ae/documents/20121/4540669/Federal+Decree+by+Law+No.+%2810%29+of+2025+Regarding+Anti-Money+Laundering%2C+and+Combating+the+Financing+of+Terrorism+and+Proliferation+Financing.pdf/5515810c-3975-6b53-91f4-fa9241d9fc2e?t=1792565634777',
  },
  er: {
    id: 'cabinet-resolution-134-2025',
    url: 'https://www.moet.gov.ae/documents/20121/4540669/Cabinet+Resolution+No.+%28134%29+of+2025+Regarding+the+Executive+Regulations+of+Federal+Decree+by+Law+No.+%2810%29+of+2025+Regarding+Anti-Money+Laundering%2C+and+Combating+the+Financing+of+Terrorism+and+Proliferation+Finan.pdf/7c256304-3fb2-4e04-7618-1dfc5602cd50?t=1792565629285',
  },
  tf: {
    id: 'cabinet-resolution-74-2020',
    url: 'https://www.moet.gov.ae/documents/20121/4540669/Cabinet+Resolution+No.+%2874%29+of+2020+Regulating+the+Terrorist+Lists+and+Implementing+the+Security+Council%E2%80%99s+Resolutions+Regarding+the+Prevention+and+Suppression+of+Terrorism+and+its+Financing+and+Proliferatio.pdf/c4e410db-e890-0415-2c0d-c19f7a9afb4d?t=1792565619671',
  },
  c3: { id: 'circular-03-2025', url: 'https://www.moet.gov.ae/documents/20121/0/CIRCUL~2.DOC.pdf' },
  cr: { id: 'circular-05-2022', url: 'https://www.moet.gov.ae/documents/20121/387526/Circular+No.+5-2022+MOE_REAR+final+clean.pdf' },
  hc: { id: 'moet-aml-002-2026', url: 'https://www.moet.gov.ae/documents/20121/4623913/MoET+AMLCFT+Department+-+MoET+AML0022026.pdf' },
  dp: { id: 'dpms-supplemental', url: 'https://www.moet.gov.ae/documents/20121/4623433/Supplemental+Guidance+for+Dealers+in+Precious+Metals+%26+Stones+-+2026-en.pdf' },
  c8: { id: 'circular-08-2021', url: 'https://www.moet.gov.ae/documents/20121/294745/Circular+No.+8-2021+for+DPMS+goAML+Circular.pdf' },
  tc: { id: 'tcsp-supplemental', url: 'https://www.moet.gov.ae/documents/20121/4623433/Supplemental+Guidance+for+Trust+and+Company+Service+Providers+2026-en.pdf' },
  aa: { id: 'iaa-supplemental', url: 'https://www.moet.gov.ae/documents/20121/4623433/Supplemental+Guidance+for+Independent+Accountants+%26+Auditors+-+2026-en.pdf' },
  sr: { id: 'str-sar-guidance', url: 'https://www.moet.gov.ae/documents/20121/4623433/STR-SAR+Guidance++Red+Flag+Indicators+2026-en.pdf' },
}

