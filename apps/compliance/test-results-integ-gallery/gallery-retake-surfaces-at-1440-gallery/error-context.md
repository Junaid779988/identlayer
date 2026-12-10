# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: gallery.spec.ts >> retake surfaces at 1440
- Location: e2e/gallery.spec.ts:446:3

# Error details

```
Error: ENOENT: no such file or directory, scandir '/tmp/claude-0/s/055897259651/scratchpad/integ/integ-gallery/site-v2/og'
```

# Page snapshot

```yaml
- generic [active] [ref=f44e1]:
  - generic [ref=f44e2]:
    - link "Skip to the page" [ref=f44e3] [cursor=pointer]:
      - /url: "#main"
    - banner [ref=f44e4]:
      - generic [ref=f44e5]:
        - link "identlayer home" [ref=f44e6] [cursor=pointer]:
          - /url: /
        - navigation "Site" [ref=f44e10]:
          - button "Sectors" [ref=f44e12] [cursor=pointer]
          - link "How it works" [ref=f44e15] [cursor=pointer]:
            - /url: /how-it-works
          - link "Inspection" [ref=f44e16] [cursor=pointer]:
            - /url: /inspection
          - link "Pricing" [ref=f44e17] [cursor=pointer]:
            - /url: /pricing
        - generic [ref=f44e18]:
          - link "Sign in" [ref=f44e19] [cursor=pointer]:
            - /url: /sign-in
          - link "Book a walkthrough" [ref=f44e20] [cursor=pointer]:
            - /url: /contact
    - main [ref=f44e21]:
      - region [ref=f44e22]:
        - generic [ref=f44e23]:
          - heading "What a brokerage has to know about a buyer." [level=1] [ref=f44e24]
          - paragraph [ref=f44e25]: Four checks on every sale, one report when a payment calls for it, and a record kept for at least five years. Each rule below names its source, down to the section.
          - navigation "The rules on this page" [ref=f44e26]:
            - list [ref=f44e27]:
              - listitem [ref=f44e28]:
                - link "1 Who is buying." [ref=f44e29] [cursor=pointer]:
                  - /url: "#buyer"
                  - generic [ref=f44e30]: "1"
                  - text: Who is buying.
              - listitem [ref=f44e31]:
                - link "2 Who is behind a company." [ref=f44e32] [cursor=pointer]:
                  - /url: "#owners"
                  - generic [ref=f44e33]: "2"
                  - text: Who is behind a company.
              - listitem [ref=f44e34]:
                - link "3 Where the money came from." [ref=f44e35] [cursor=pointer]:
                  - /url: "#funds"
                  - generic [ref=f44e36]: "3"
                  - text: Where the money came from.
              - listitem [ref=f44e37]:
                - link "4 Whether a name is on a list." [ref=f44e38] [cursor=pointer]:
                  - /url: "#screening"
                  - generic [ref=f44e39]: "4"
                  - text: Whether a name is on a list.
              - listitem [ref=f44e40]:
                - link "5 When a payment means a report." [ref=f44e41] [cursor=pointer]:
                  - /url: "#report"
                  - generic [ref=f44e42]: "5"
                  - text: When a payment means a report.
              - listitem [ref=f44e43]:
                - link "6 How long the file is kept." [ref=f44e44] [cursor=pointer]:
                  - /url: "#kept"
                  - generic [ref=f44e45]: "6"
                  - text: How long the file is kept.
      - region [ref=f44e46]:
        - generic [ref=f44e47]:
          - heading "Who the rules come from." [level=2] [ref=f44e49]
          - complementary [ref=f44e50]:
            - paragraph [ref=f44e51]: 1Ministry of Economy and Tourism, DNFBP guidelines, March 2026, section 2.2. Supplemental guidance for real estate agents and brokers, 2026, section 2.1.
          - generic [ref=f44e52]:
            - paragraph [ref=f44e53]:
              - text: The Ministry of Economy and Tourism supervises real estate brokers and agents in the mainland and in commercial free zones.
              - superscript [ref=f44e54]:
                - link "Note 1" [ref=f44e55] [cursor=pointer]:
                  - /url: "#re-note-1"
                  - text: "1"
              - text: Firms in the DIFC answer to the DFSA, and firms in ADGM to the FSRA.
            - paragraph [ref=f44e56]: identlayer records where your firm is licensed. The real estate rules in it are the Ministry's.
      - region [ref=f44e57]:
        - generic [ref=f44e58]:
          - heading "Who is buying." [level=2] [ref=f44e60]
          - generic [ref=f44e61]:
            - paragraph [ref=f44e62]:
              - text: Customers, the people who own or control them, and anyone acting for them, identified before the deal goes ahead.
              - superscript [ref=f44e63]:
                - link "Note 2" [ref=f44e64] [cursor=pointer]:
                  - /url: "#re-note-2"
                  - text: "2"
            - complementary [ref=f44e65]:
              - paragraph [ref=f44e66]: 2Supplemental guidance for real estate agents and brokers, 2026, section 2.1. DNFBP guidelines, March 2026, section 9.3.1.
          - paragraph [ref=f44e68]: identlayer sends the buyer one link. They prove who they are on their own phone, and the result joins the file with a time and a name.
          - navigation "The guides on this rule" [ref=f44e69]:
            - paragraph [ref=f44e70]: The guides on this rule
            - list [ref=f44e71]:
              - listitem [ref=f44e72]:
                - link "What changes when a buyer is a politically exposed person?" [ref=f44e73] [cursor=pointer]:
                  - /url: /guides/politically-exposed-persons
          - figure "The identity sheet for Marina Gate 2, unit 1804. Demo Holdings Ltd, the buyer, verified at 10:31. Demo Owner One, who signs for it, verified at 10:31. Demo Owner One and Demo Owner Two, who own it, verified at 10:33." [ref=f44e74]:
            - paragraph [ref=f44e75]: The identity sheet in the file for Marina Gate 2, unit 1804
            - generic [ref=f44e76]:
              - generic [ref=f44e78]: Identity
              - generic [ref=f44e79]:
                - paragraph [ref=f44e80]: Identity
                - paragraph [ref=f44e81]: DEMO-2026-0142
              - table [ref=f44e82]:
                - rowgroup [ref=f44e83]:
                  - row [ref=f44e84]:
                    - columnheader "Name" [ref=f44e85]
                    - columnheader "Part in the sale" [ref=f44e86]
                    - columnheader "Time" [ref=f44e87]
                    - columnheader "Result" [ref=f44e88]
                - rowgroup [ref=f44e89]:
                  - row [ref=f44e90]:
                    - rowheader "Demo Holdings Ltd" [ref=f44e91]
                    - cell "The buyer, a company. Trade licence DEMO-TL-481207" [ref=f44e92]
                    - cell "10:31" [ref=f44e93]
                    - cell "Verified" [ref=f44e94]
                  - row [ref=f44e98]:
                    - rowheader "Demo Owner One" [ref=f44e99]
                    - cell "Signs for the buyer" [ref=f44e100]
                    - cell "10:31" [ref=f44e101]
                    - cell "Verified" [ref=f44e102]
                  - row [ref=f44e106]:
                    - rowheader "Demo Owner One" [ref=f44e107]
                    - cell "Owns 60% of the buyer, through Demo Offshore Ltd" [ref=f44e108]
                    - cell "10:33" [ref=f44e109]
                    - cell "Verified" [ref=f44e110]
                  - row [ref=f44e114]:
                    - rowheader "Demo Owner Two" [ref=f44e115]
                    - cell "Owns 40% of the buyer, through Demo Offshore Ltd" [ref=f44e116]
                    - cell "10:33" [ref=f44e117]
                    - cell "Verified" [ref=f44e118]
              - paragraph [ref=f44e122]: A line is added when a check finishes. None is edited afterwards.
      - region [ref=f44e123]:
        - generic [ref=f44e124]:
          - heading "Who is behind a company." [level=2] [ref=f44e126]
          - generic [ref=f44e127]:
            - paragraph [ref=f44e128]:
              - text: Traced through each layer to the people who hold 25% or more of the shares or voting rights, or who control it in another way. If nobody does, the senior managing official.
              - superscript [ref=f44e129]:
                - link "Note 3" [ref=f44e130] [cursor=pointer]:
                  - /url: "#re-note-3"
                  - text: "3"
            - complementary [ref=f44e131]:
              - paragraph [ref=f44e132]: 3DNFBP guidelines, March 2026, sections 9.2.3 and 9.3.2.
          - paragraph [ref=f44e134]: identlayer follows the shares up one company at a time. When a nominee holds the shares, the file asks for the person it holds them for.
          - figure [ref=f44e135]:
            - paragraph [ref=f44e136]: Another buyer, three companies deep. The names are invented.
            - img "An ownership chain three companies deep. Demo Ventures Ltd is owned in full by Demo Capital Ltd. Demo Capital Ltd is held 60% by Demo Nominees Ltd, a nominee holding for Demo Owner Three, 30% by Demo Owner Four and 10% by Demo Owner Five. Demo Owner Three and Demo Owner Four are beneficial owners. Demo Owner Five holds less than 25%." [ref=f44e138]:
              - generic [ref=f44e146]: through
              - generic [ref=f44e147]:
                - generic [ref=f44e148]: 60%
                - generic [ref=f44e149]: 30%
                - generic [ref=f44e150]: 10%
                - generic [ref=f44e151]: 100%
              - generic [ref=f44e152]:
                - generic [ref=f44e154]: Demo Owner Three
                - generic [ref=f44e155]: Beneficial owner, behind a nominee
                - generic [ref=f44e157]: Demo Nominees Ltd
                - generic [ref=f44e158]: Nominee. Holds for another person
                - generic [ref=f44e160]: Demo Owner Four
                - generic [ref=f44e161]: Beneficial owner
                - generic [ref=f44e163]: Demo Owner Five
                - generic [ref=f44e164]: Below 25%, so not a beneficial owner
                - generic [ref=f44e166]: Demo Capital Ltd
                - generic [ref=f44e167]: Holding company
                - generic [ref=f44e169]: Demo Ventures Ltd
                - generic [ref=f44e170]: The buyer
      - region [ref=f44e171]:
        - generic [ref=f44e172]:
          - heading "Where the money came from." [level=2] [ref=f44e174]
          - generic [ref=f44e175]:
            - paragraph [ref=f44e176]:
              - text: In every property transaction, whatever its size.
              - superscript [ref=f44e177]:
                - link "Note 4" [ref=f44e178] [cursor=pointer]:
                  - /url: "#re-note-4"
                  - text: "4"
              - text: For higher-risk buyers, where the wealth came from as well.
            - complementary [ref=f44e179]:
              - paragraph [ref=f44e180]: 4Supplemental guidance for real estate agents and brokers, 2026, section 2.2. On source of wealth for higher-risk customers, section 4.3.
          - paragraph [ref=f44e182]: The buyer says where each payment comes from. identlayer keeps bank and cash apart in the file, because cash is counted on its own for the report two rules down.
          - navigation "The guides on this rule" [ref=f44e183]:
            - paragraph [ref=f44e184]: The guides on this rule
            - list [ref=f44e185]:
              - listitem [ref=f44e186]:
                - link "When do you ask where the money came from?" [ref=f44e187] [cursor=pointer]:
                  - /url: /guides/source-of-funds
              - listitem [ref=f44e188]:
                - link "When do you apply enhanced checks, and which countries are high risk?" [ref=f44e189] [cursor=pointer]:
                  - /url: /guides/enhanced-checks-high-risk-countries
          - img "The funds sheet for Marina Gate 2, unit 1804. Price AED 3,450,000. AED 3,390,000 by bank transfer. AED 60,000 in cash, in two payments of AED 25,000 and AED 35,000. Sent by the buyer at 10:36." [ref=f44e190]:
            - paragraph [ref=f44e191]: The funds sheet in the file for Marina Gate 2, unit 1804
            - generic [ref=f44e192]:
              - generic [ref=f44e194]: Funds
              - generic [ref=f44e195]:
                - paragraph [ref=f44e196]: Funds
                - paragraph [ref=f44e197]: Sent by the buyer at 10:36
              - generic [aria-hidden] [ref=f44e198]:
                - paragraph [ref=f44e199]:
                  - generic [ref=f44e200]: Price
                  - generic [ref=f44e201]: AED 3,450,000
                - generic [ref=f44e205]:
                  - paragraph [ref=f44e206]: Bank 3,390,000
                  - paragraph [ref=f44e207]: Cash 60,000
                - list [ref=f44e208]:
                  - listitem [ref=f44e209]:
                    - generic [ref=f44e210]: Bank transfer, from the buyer's account
                    - generic [ref=f44e211]: AED 3,390,000
                  - listitem [ref=f44e212]:
                    - generic [ref=f44e213]: Cash, first payment
                    - generic [ref=f44e214]: AED 25,000
                  - listitem [ref=f44e215]:
                    - generic [ref=f44e216]: Cash, second payment
                    - generic [ref=f44e217]: AED 35,000
      - region [ref=f44e218]:
        - generic [ref=f44e219]:
          - heading "Whether a name is on a list." [level=2] [ref=f44e221]
          - generic [ref=f44e222]:
            - paragraph [ref=f44e223]:
              - text: Customers, owners and related parties screened against the UAE terrorist lists and the UN Security Council consolidated list before the deal,
              - superscript [ref=f44e224]:
                - link "Note 5" [ref=f44e225] [cursor=pointer]:
                  - /url: "#re-note-5"
                  - text: "5"
              - text: and again when a list changes.
              - superscript [ref=f44e226]:
                - link "Note 6" [ref=f44e227] [cursor=pointer]:
                  - /url: "#re-note-6"
                  - text: "6"
            - complementary [ref=f44e228]:
              - paragraph [ref=f44e229]: 5Supplemental guidance for real estate agents and brokers, 2026, sections 2.1 and 4.1.
              - paragraph [ref=f44e230]: 6Cabinet Resolution No. 74 of 2020, Article 21(2). It says "constantly", and on any change to a list. It gives no number of days.
          - paragraph [ref=f44e232]: identlayer screens each name and keeps each run in the file. A possible match goes to the compliance officer, who decides whether it is the same person.
          - navigation "The guides on this rule" [ref=f44e233]:
            - paragraph [ref=f44e234]: The guides on this rule
            - list [ref=f44e235]:
              - listitem [ref=f44e236]:
                - link "Which lists do you screen against, and when?" [ref=f44e237] [cursor=pointer]:
                  - /url: /guides/sanctions-screening
              - listitem [ref=f44e238]:
                - link "What changes when a buyer is a politically exposed person?" [ref=f44e239] [cursor=pointer]:
                  - /url: /guides/politically-exposed-persons
          - 'figure "Four names screened against two lists at 10:37: Demo Holdings Ltd, Demo Offshore Ltd, Demo Owner One and Demo Owner Two. No match on either list." [ref=f44e240]':
            - paragraph [ref=f44e241]: The screening run for Marina Gate 2, unit 1804, 10:37
            - generic [ref=f44e242]:
              - generic [ref=f44e244]: Screening
              - generic [ref=f44e245]:
                - paragraph [ref=f44e246]: Screening
                - paragraph [ref=f44e247]: 10:37
              - table [ref=f44e248]:
                - rowgroup [ref=f44e249]:
                  - row [ref=f44e250]:
                    - columnheader "Name" [ref=f44e251]
                    - columnheader "UAE terrorist lists" [ref=f44e252]
                    - columnheader "UN consolidated list" [ref=f44e253]
                - rowgroup [ref=f44e254]:
                  - row [ref=f44e255]:
                    - rowheader "Demo Holdings Ltd" [ref=f44e256]
                    - cell "No match" [ref=f44e257]
                    - cell "No match" [ref=f44e261]
                  - row [ref=f44e265]:
                    - rowheader "Demo Offshore Ltd" [ref=f44e266]
                    - cell "No match" [ref=f44e267]
                    - cell "No match" [ref=f44e271]
                  - row [ref=f44e275]:
                    - rowheader "Demo Owner One" [ref=f44e276]
                    - cell "No match" [ref=f44e277]
                    - cell "No match" [ref=f44e281]
                  - row [ref=f44e285]:
                    - rowheader "Demo Owner Two" [ref=f44e286]
                    - cell "No match" [ref=f44e287]
                    - cell "No match" [ref=f44e291]
              - paragraph [ref=f44e295]: Screened again when either list changes.
      - region [ref=f44e296]:
        - generic [ref=f44e297]:
          - heading "When a payment means a report." [level=2] [ref=f44e299]
          - generic [ref=f44e300]:
            - paragraph [ref=f44e301]:
              - text: On a freehold sale, cash of AED 55,000 or more in one payment or several; any part paid in a virtual asset; or funds converted from or to one.
              - superscript [ref=f44e302]:
                - link "Note 7" [ref=f44e303] [cursor=pointer]:
                  - /url: "#re-note-7"
                  - text: "7"
            - complementary [ref=f44e304]:
              - paragraph [ref=f44e305]: 7Supplemental guidance for real estate agents and brokers, 2026, section 7.1. Ministry Circular No. 5 of 2022, items 1 to 3. Neither states a deadline for filing.
          - paragraph [ref=f44e307]: identlayer drafts the real estate activity report for your compliance officer, who files it on goAML.
          - navigation "The guides on this rule" [ref=f44e308]:
            - paragraph [ref=f44e309]: The guides on this rule
            - list [ref=f44e310]:
              - listitem [ref=f44e311]:
                - link "What may you never tell a customer?" [ref=f44e312] [cursor=pointer]:
                  - /url: /guides/tipping-off
              - listitem [ref=f44e313]:
                - link "When do you report a suspicion, and on which form?" [ref=f44e314] [cursor=pointer]:
                  - /url: /guides/str-and-sar
          - generic [ref=f44e317]:
            - paragraph [ref=f44e318]: Unit 1804, before any cash arrives.
            - img "Three lines a payment on a freehold sale can cross. Cash of AED 55,000 or more, in one payment or several. Any amount paid in a virtual asset. Any amount converted from or to a virtual asset. Unit 1804 crosses the first line with AED 60,000 in cash across two payments, and none of the others." [ref=f44e319]:
              - generic [aria-hidden] [ref=f44e320]:
                - paragraph [ref=f44e321]: Cash, in one payment or several
                - generic [ref=f44e322]:
                  - emphasis [ref=f44e325]: AED 55,000
                  - generic [ref=f44e326]: "0"
                  - generic [ref=f44e327]: 20,000
                  - generic [ref=f44e328]: 40,000
                  - generic [ref=f44e329]: 60,000
                  - generic [ref=f44e330]: 80,000
                - paragraph [ref=f44e331]:
                  - generic [ref=f44e332]: AED 0
              - generic [aria-hidden] [ref=f44e333]:
                - paragraph [ref=f44e334]: Paid in a virtual asset
                - emphasis [ref=f44e338]: Any amount
                - paragraph [ref=f44e339]:
                  - generic [ref=f44e340]: AED 0
                  - generic [ref=f44e341]: Nothing paid this way on this sale
              - generic [aria-hidden] [ref=f44e342]:
                - paragraph [ref=f44e343]: Converted from or to a virtual asset
                - emphasis [ref=f44e347]: Any amount
                - paragraph [ref=f44e348]:
                  - generic [ref=f44e349]: AED 0
                  - generic [ref=f44e350]: Nothing paid this way on this sale
      - region [ref=f44e351]:
        - generic [ref=f44e352]:
          - heading "How long the file is kept." [level=2] [ref=f44e354]
          - generic [ref=f44e355]:
            - paragraph [ref=f44e356]:
              - text: "At least five years, from the most recent of: the end of the relationship, the completed transaction, an inspection, an investigation, a final judgment, or the dissolution of a company."
              - superscript [ref=f44e357]:
                - link "Note 8" [ref=f44e358] [cursor=pointer]:
                  - /url: "#re-note-8"
                  - text: "8"
            - complementary [ref=f44e359]:
              - paragraph [ref=f44e360]: 8DNFBP guidelines, March 2026, section 11.1. Cabinet Resolution No. 134 of 2025, Article 25(2), which adds the end of an investigation.
          - paragraph [ref=f44e362]: identlayer works out the date and moves it when one of them is recorded.
          - figure [ref=f44e363]:
            - paragraph [ref=f44e364]: One file, and the year it is kept until
            - img "A timeline in years. The sale completes in year 0, so the file is kept to year 5. An inspection completes in year 2, so the date moves to year 7." [ref=f44e366]:
              - generic [ref=f44e367]: Year 0
              - generic [ref=f44e369]: Year 1
              - generic [ref=f44e371]: Year 2
              - generic [ref=f44e373]: Year 3
              - generic [ref=f44e375]: Year 4
              - generic [ref=f44e377]: Year 5
              - generic [ref=f44e379]: Year 6
              - generic [ref=f44e381]: Year 7
              - generic [ref=f44e383]: Year 8
              - generic [ref=f44e388]:
                - generic [ref=f44e389]: Sale completed
                - generic [ref=f44e390]: Inspection completed
                - generic [ref=f44e391]: five years
                - generic [ref=f44e392]: five years
                - generic [ref=f44e393]: Kept until year 5
                - generic [ref=f44e394]: Moved to year 7
      - region [ref=f44e395]:
        - generic [ref=f44e396]:
          - heading "Bring us a deal you closed last month." [level=2] [ref=f44e398]
          - generic [ref=f44e399]:
            - paragraph [ref=f44e400]: On a call, we rebuild it in identlayer with invented names, from the buyer link to the officer’s decision. You will see what your file for it would hold, and what it would be missing.
            - link "Book a walkthrough" [ref=f44e401] [cursor=pointer]:
              - /url: /contact
    - contentinfo [ref=f44e402]:
      - generic [ref=f44e403]:
        - link "identlayer home" [ref=f44e405] [cursor=pointer]:
          - /url: /
        - navigation "Sectors" [ref=f44e409]:
          - heading "Sectors" [level=2] [ref=f44e410]
          - link "Real estate" [ref=f44e411] [cursor=pointer]:
            - /url: /real-estate
          - link "Metals and stones" [ref=f44e412] [cursor=pointer]:
            - /url: /precious-metals-and-stones
          - link "Corporate services" [ref=f44e413] [cursor=pointer]:
            - /url: /corporate-service-providers
          - link "Auditors" [ref=f44e414] [cursor=pointer]:
            - /url: /auditors-and-accountants
        - navigation "Product" [ref=f44e415]:
          - heading "Product" [level=2] [ref=f44e416]
          - link "How it works" [ref=f44e417] [cursor=pointer]:
            - /url: /how-it-works
          - link "What an inspector sees" [ref=f44e418] [cursor=pointer]:
            - /url: /inspection
          - link "Security" [ref=f44e419] [cursor=pointer]:
            - /url: /security
        - navigation "Company" [ref=f44e420]:
          - heading "Company" [level=2] [ref=f44e421]
          - link "About" [ref=f44e422] [cursor=pointer]:
            - /url: /about
          - link "Guides" [ref=f44e423] [cursor=pointer]:
            - /url: /guides
          - link "Pricing" [ref=f44e424] [cursor=pointer]:
            - /url: /pricing
          - link "Contact" [ref=f44e425] [cursor=pointer]:
            - /url: /contact
        - navigation "Legal" [ref=f44e426]:
          - heading "Legal" [level=2] [ref=f44e427]
          - link "Privacy" [ref=f44e428] [cursor=pointer]:
            - /url: /privacy
          - link "Terms" [ref=f44e429] [cursor=pointer]:
            - /url: /terms
        - paragraph [ref=f44e430]: identlayer recommends and a named compliance officer decides. Nothing on this site is legal advice.
  - alert [ref=f44e431]
```

# Test source

```ts
  203 |  */
  204 | function retakeShots(): Shot[] {
  205 |   const seed = seedInfo()
  206 |   const company = storeRows<{ id: string; orgId: string; kind: string }>('parties').find((row) => row.orgId === 'org-demo-realty' && row.kind === 'company')?.id ?? ''
  207 |   const shared = sharedPdf()
  208 |   const changed = Buffer.from(shared.pdf)
  209 |   const at = changed.indexOf('Demo')
  210 |   if (at <= 0) throw new Error('The issued PDF holds no "Demo" to change')
  211 |   changed[at] = 0x58
  212 |   const fileNumber = async (page: Page): Promise<string> => {
  213 |     await page.goto(`/developer/files/${encodeURIComponent(shared.fileId)}`)
  214 |     await streamed(page)
  215 |     const found = /IL-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/.exec(await page.locator('#main-content').innerText())
  216 |     if (found === null) throw new Error('No file number on the developer file page')
  217 |     return found[0]
  218 |   }
  219 |   const site = (name: string, route: string, extra: Partial<Shot> = {}): Shot => ({
  220 |     dir: 'site-v2', name, persona: null, full: true,
  221 |     go: async (page) => {
  222 |       await page.goto(`${route}${SITE_QUERY}`)
  223 |       await streamed(page)
  224 |       await page.addStyleTag({ content: FLATTEN })
  225 |       await page.evaluate(() => document.fonts.ready)
  226 |     },
  227 |     ...extra,
  228 |   })
  229 |   const guides = ['beneficial-owners-25-percent', 'enhanced-checks-high-risk-countries', 'politically-exposed-persons', 'real-estate-activity-report', 'record-keeping-five-years', 'sanctions-screening', 'source-of-funds', 'str-and-sar', 'tipping-off', 'who-supervises-real-estate-brokers']
  230 |   const drawings = ['enhanced-checks-high-risk-countries', 'politically-exposed-persons', 'str-and-sar', 'tipping-off']
  231 |   const firstScreen = (dir: string, name: string, route: string): Shot => ({ dir, name, persona: null, go: route, act: async () => undefined })
  232 |   return [
  233 |     /* Account (M6, M9): pages a persona reaches on the seed. */
  234 |     { dir: 'account', name: 'billing', persona: 'owner', go: '/app/billing', full: true },
  235 |     { dir: 'account', name: 'desk', persona: 'managed-officer', go: '/desk', full: true },
  236 |     { dir: 'account', name: 'desk-queue', persona: 'managed-officer', go: '/desk/queue', full: true },
  237 |     { dir: 'account', name: 'desk-client', persona: 'managed-officer', go: async (page) => page.goto(await firstHref(page, '/desk', '/desk/clients/')).then(() => undefined), full: true },
  238 |     { dir: 'account', name: 'sign-in', persona: null, go: '/sign-in', full: true },
  239 |     { dir: 'account', name: 'sign-up', persona: null, go: '/sign-up', full: true },
  240 |     /* API reference (M14): its webhooks section, as the gallery takes a section. */
  241 |     { dir: 'api', name: 'app-settings-api-reference', persona: 'owner', go: '/app/settings/api/reference', sections: ['#webhooks'] },
  242 |     /* Console (M4). */
  243 |     { dir: 'console', name: 'console', persona: 'officer', go: '/console', full: true },
  244 |     { dir: 'console', name: 'queue', persona: 'officer', go: '/console/queue', full: true },
  245 |     { dir: 'console', name: 'matches', persona: 'officer', go: '/console/matches', full: true },
  246 |     { dir: 'console', name: 'match-review', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/matches', '/console/matches/')).then(() => undefined), full: true },
  247 |     { dir: 'console', name: 'parties', persona: 'officer', go: '/console/parties', full: true },
  248 |     { dir: 'console', name: 'party', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/parties', '/console/parties/')).then(() => undefined), full: true },
  249 |     { dir: 'console', name: 'party-company', persona: 'officer', go: `/console/parties/${company}`, full: true },
  250 |     { dir: 'console', name: 'decisions', persona: 'officer', go: '/console/decisions', full: true },
  251 |     { dir: 'console', name: 'reports', persona: 'officer', go: '/console/reports', full: true },
  252 |     { dir: 'console', name: 'report', persona: 'officer', go: async (page) => page.goto(await firstHref(page, '/console/reports', '/console/reports/')).then(() => undefined), full: true },
  253 |     { dir: 'console', name: 'monitoring', persona: 'officer', go: '/console/monitoring', full: true },
  254 |     /* Buyer files and the developer portal (M5). */
  255 |     { dir: 'files', name: 'console-parties-id-buyer-file', persona: 'officer', go: async (page) => {
  256 |       const party = storeRows<{ id: string; subjectId: string }>('files').find((row) => row.id === shared.fileId)?.subjectId ?? ''
  257 |       await page.goto(`/console/parties/${party}`)
  258 |       await streamed(page)
  259 |     }, crop: '[data-testid="buyer-file-panel"]' },
  260 |     { dir: 'files', name: 'developer', persona: 'developer-owner', go: '/developer', full: true },
  261 |     { dir: 'files', name: 'developer-brokers', persona: 'developer-owner', go: '/developer/brokers', full: true },
  262 |     { dir: 'files', name: 'developer-projects', persona: 'developer-owner', go: '/developer/projects', full: true },
  263 |     { dir: 'files', name: 'developer-settings', persona: 'developer-owner', go: '/developer/settings', full: true },
  264 |     { dir: 'files', name: 'developer-search-empty', persona: 'developer-owner', go: '/developer?q=Demo%20nobody%20by%20this%20name', full: true },
  265 |     { dir: 'files', name: 'developer-files-id', persona: 'developer-owner', go: `/developer/files/${encodeURIComponent(shared.fileId)}`, full: true },
  266 |     { dir: 'files', name: 'developer-verify', persona: 'developer-owner', go: '/developer/verify', full: true },
  267 |     { dir: 'files', name: 'developer-verify-verified', persona: 'developer-owner', go: '/developer/verify', full: true, act: (page) => verifyPdf(page, shared.pdf, 'verified') },
  268 |     { dir: 'files', name: 'developer-verify-refused', persona: 'developer-owner', go: '/developer/verify', full: true, act: (page) => verifyPdf(page, changed, 'changed') },
  269 |     { dir: 'files', name: 'f-file-number', persona: 'developer-owner', go: async (page) => page.goto(`/f/${await fileNumber(page)}`).then(() => undefined), full: true },
  270 |     { dir: 'files', name: 'f-unknown', persona: null, go: '/f/IL-0000-0000-0000', full: true },
  271 |     /* The style guide (M1). */
  272 |     { dir: 'm1', name: 'design-en', persona: null, go: '/design', full: true },
  273 |     /* The app shell specimen (#shell): its rail collapsed at 1440, as the section; its phone rail sheet open at 390, as the window. */
  274 |     { dir: 'm1', name: 'design-en-shell', persona: null, go: '/design', only: { width: 1440, file: 'design-en-1440-shell-collapsed.png' }, crop: '#shell', act: async (page) => {
  275 |       await page.locator('#shell').getByRole('button', { name: /collapse/i }).first().click()
  276 |     } },
  277 |     { dir: 'm1', name: 'design-en-sheet', persona: null, go: '/design', only: { width: 390, file: 'design-en-390-rail-sheet.png' }, act: async (page) => {
  278 |       await page.locator('#shell').scrollIntoViewIfNeeded()
  279 |       await page.locator('#shell').getByRole('button', { name: /menu/i }).first().click()
  280 |       await expect(page.getByRole('dialog').filter({ visible: true }).first()).toBeVisible()
  281 |     } },
  282 |     /* Marketing site: sector pages, security, inspection, coming next and the Sectors menu (site-sectors). */
  283 |     ...['auditors-and-accountants', 'corporate-service-providers', 'precious-metals-and-stones', 'security', 'inspection', 'coming-next'].map((route) => ({ ...site(route, `/${route}`), dir: 'site-sectors' })),
  284 |     { ...site('nav-sectors', '/'), dir: 'site-sectors', full: false, act: async (page: Page, width: number) => {
  285 |       await page.evaluate(() => window.scrollTo(0, 0))
  286 |       if (width === 390) await page.locator('.ed-menu-button').click()
  287 |       else await page.locator('button[aria-controls="ed-sectors"]').click()
  288 |     } },
  289 |     /* Marketing site, every address (site-v2). */
  290 |     ...['about', 'coming-next', 'contact', 'guides', 'how-it-works', 'inspection', 'pricing', 'privacy', 'real-estate', 'security', 'terms'].map((route) => site(route, `/${route}`)),
  291 |     site('home', '/'),
  292 |     site('not-found', '/no-such-page'),
  293 |     ...guides.map((slug) => site(`guides-${slug}`, `/guides/${slug}`)),
  294 |     ...drawings.map((slug) => site(`guides-${slug}-drawing`, `/guides/${slug}`, { full: false, crop: '.ed-g-figure' })),
  295 |     site('real-estate-guide-links', '/real-estate', { full: false, crop: '#screening' }),
  296 |     ...['contact', 'guides-source-of-funds', 'privacy', 'real-estate'].map((name) => ({ ...firstScreen('site-v2/seo', name, `/${name.replace(/^guides-/, 'guides/')}`) })),
  297 |   ]
  298 | }
  299 | 
  300 | /** The social cards (/og/<path>), saved as drawn: they are images, not pages. */
  301 | async function retakeCards(page: Page): Promise<void> {
  302 |   const dir = path.join(ROOT, 'site-v2', 'og')
> 303 |   for (const file of fs.readdirSync(dir).filter((name) => name.startsWith('og-') && name.endsWith('.png'))) {
      |                         ^ Error: ENOENT: no such file or directory, scandir '/tmp/claude-0/s/055897259651/scratchpad/integ/integ-gallery/site-v2/og'
  304 |     const route = file.replace(/^og-/, '').replace(/\.png$/, '').replace(/^guides-/, 'guides/')
  305 |     const response = await page.request.get(`/og/${route}`)
  306 |     expect(response.status(), route).toBe(200)
  307 |     fs.writeFileSync(path.join(dir, file), await response.body())
  308 |   }
  309 | }
  310 | 
  311 | /**
  312 |  * The platform admin's own live emergency access grant at Demo Realty: opened
  313 |  * with a written reason on the first visit, followed from the list after that
  314 |  * (one live grant per person and organisation).
  315 |  */
  316 | async function openGrant(page: Page): Promise<void> {
  317 |   await page.goto('/admin/emergency')
  318 |   await streamed(page)
  319 |   const open = page.getByTestId('open-emergency-record').first()
  320 |   if ((await open.count()) > 0) {
  321 |     await page.goto((await open.getAttribute('href')) ?? '/admin/emergency')
  322 |     await streamed(page)
  323 |     return
  324 |   }
  325 |   const form = page.getByTestId('emergency-access-form')
  326 |   await form.getByRole('combobox').click()
  327 |   await page.getByRole('option', { name: 'Demo Realty', exact: true }).click()
  328 |   await form.getByRole('radio', { name: 'One hour' }).check()
  329 |   await form.getByLabel('Reason').fill('Demo Realty owner asked us to check why a record page fails')
  330 |   await form.getByRole('button', { name: 'Open emergency access' }).click()
  331 |   await page.waitForURL(/\/admin\/emergency\/[^/]+$/)
  332 |   /* Load it again, so the toast saying the grant opened is not in the picture. */
  333 |   await page.reload()
  334 |   await streamed(page)
  335 | }
  336 | 
  337 | /** A party of the organisation whose source of funds names an uploaded document, read from this run's store. */
  338 | function documentParty(orgId: string): string {
  339 |   const file = path.resolve(import.meta.dirname, '..', '.data', process.env['E2E_DATA_NAME'] ?? 'gallery', 'local.json')
  340 |   const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { collections: { sourceOfFunds?: { orgId: string; partyId: string; documentPaths: string[] }[] } }
  341 |   const row = (data.collections.sourceOfFunds ?? []).find((entry) => entry.orgId === orgId && /\/[0-9a-f]{64}\.pdf$/.test(entry.documentPaths[0] ?? ''))
  342 |   if (row === undefined) throw new Error(`The seed has no uploaded document at ${orgId}`)
  343 |   return row.partyId
  344 | }
  345 | 
  346 | /**
  347 |  * The surfaces added after the M7 to M14 gallery: emergency access, raising a
  348 |  * report from the record, an officer reading an uploaded document, and the
  349 |  * framed 404s. Platform admin first, so the officer's audit page holds the
  350 |  * grant and its reads. Sign-up in supabase mode, the second factor and the
  351 |  * reset approval on /app/team need the Postgres fixture: SHOTS_DIR on
  352 |  * e2e/second-factor.spec.ts writes those.
  353 |  */
  354 | function recentShots(): Shot[] {
  355 |   const seed = seedInfo() as ReturnType<typeof seedInfo> & { parties: Record<string, string> }
  356 |   const marinaGate = seed.deals['marinaGate'] ?? ''
  357 |   const estates = seed.deals['estates'] ?? ''
  358 |   return [
  359 |     { dir: 'account', name: 'admin-emergency-grant', persona: 'platform-admin', go: openGrant, sections: ['#reports-title', '#events-title'] },
  360 |     { dir: 'account', name: 'admin-emergency', persona: 'platform-admin', go: '/admin/emergency', sections: ['#access-title', '#access-log-title'] },
  361 |     { dir: 'not-found', name: 'admin-record', persona: 'platform-admin', go: '/admin/emergency/not-a-grant' },
  362 |     { dir: 'console', name: 'audit', persona: 'officer', go: '/console/audit', sections: ['#emergency-access'] },
  363 |     { dir: 'console', name: 'decision-raise-report', persona: 'officer', go: `/console/decisions/${marinaGate}`, sections: ['#raise'] },
  364 |     { dir: 'console', name: 'party-documents', persona: 'officer', go: `/console/parties/${documentParty('org-demo-realty')}`, sections: ['#funds', '#raise'] },
  365 |     { dir: 'not-found', name: 'console', persona: 'officer', go: '/console/no-such-page' },
  366 |     { dir: 'desk', name: 'desk-console-decision-raise-report', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', `/desk/console/decisions/${estates}`), sections: ['#raise'] },
  367 |     { dir: 'desk', name: 'desk-console-party-documents', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', `/desk/console/parties/${documentParty('org-demo-estates')}`), sections: ['#funds', '#raise'] },
  368 |     { dir: 'not-found', name: 'desk', persona: 'managed-officer', go: '/desk/no-such-page' },
  369 |     { dir: 'not-found', name: 'workspace', persona: 'agent', go: '/app/no-such-page' },
  370 |     { dir: 'not-found', name: 'site-signed-in', persona: 'agent', go: '/no-such-page' },
  371 |     { dir: 'not-found', name: 'address-not-readable-signed-in', persona: 'agent', go: '/app/%E0%A4%A' },
  372 |     { dir: 'not-found', name: 'site', persona: null, go: '/no-such-page' },
  373 |     { dir: 'not-found', name: 'address-not-readable', persona: null, go: '/%E0%A4%A' },
  374 |   ]
  375 | }
  376 | 
  377 | function shots(): Shot[] {
  378 |   if (PHASE === 'recent') return recentShots()
  379 |   if (PHASE === 'retake') return retakeShots()
  380 |   const seed = seedInfo() as ReturnType<typeof seedInfo> & {
  381 |     dealer: Record<string, string>
  382 |     engagements: Record<'csp' | 'auditors', { engagementId: string }>
  383 |   }
  384 |   const list: Shot[] = [
  385 |     /* Inspection pack (M7). */
  386 |     { dir: 'inspection', name: `inspection-${PHASE}`, persona: 'officer', go: '/console/inspection', sections: ['Exported packs', 'What a pack holds'] },
  387 |     /* Business risk assessment, policies and training (M8). */
  388 |     { dir: 'programme', name: `risk-${PHASE}`, persona: 'officer', go: '/console/risk', sections: ['Builder'] },
  389 |     { dir: 'programme', name: `policies-${PHASE}`, persona: 'officer', go: '/console/policies', sections: ['policy-register'] },
  390 |     { dir: 'programme', name: `training-${PHASE}`, persona: 'officer', go: '/console/training', sections: [PHASE === 'filled' ? 'training-courses' : 'Courses', 'training-team'] },
  391 |     /* API settings (M14). */
  392 |     { dir: 'api', name: 'app-settings-api', persona: 'owner', go: '/app/settings/api', sections: ['Webhooks', 'Recent API calls'] },
  393 |     { dir: 'api', name: 'app-settings-api-read-only', persona: 'agent', go: '/app/settings/api' },
  394 |     { dir: 'api', name: 'app-settings-api-reference', persona: 'owner', go: '/app/settings/api/reference', sections: ['operation'] },
  395 |     /* Reused identities (M10). */
  396 |     { dir: 'reuse', name: 'console-reused', persona: 'officer', go: '/console/reused' },
  397 |     /* The desk (M9). */
  398 |     { dir: 'desk', name: 'desk', persona: 'managed-officer', go: '/desk', sections: ['clients'] },
  399 |     { dir: 'desk', name: 'desk-queue', persona: 'managed-officer', go: '/desk/queue' },
  400 |     { dir: 'desk', name: 'desk-client', persona: 'managed-officer', go: async (page) => page.goto(await firstHref(page, '/desk', '/desk/clients/')).then(() => undefined), sections: ['Hand-off notes'] },
  401 |     { dir: 'desk', name: 'desk-console', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console') },
  402 |     { dir: 'desk', name: `desk-console-risk-${PHASE}`, persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console/risk') },
  403 |     { dir: 'desk', name: 'desk-console-reused', persona: 'managed-officer', go: (page) => openDeskClient(page, 'Demo Estates', '/desk/console/reused') },
```