/**
 * The drawings of the sector pages: one per chapter, each a sheet of paper
 * from a file in the demo organisation, flat, white, ruled in ink, with its
 * index tab on the edge (../realestate/Sheet.tsx). No motion. Each figure has
 * a plain-text name for screen readers that says what it shows.
 *
 * Names and amounts come from ./words.ts; the services, the kinds of work and
 * the secrecy statements are read from the sector packs, so the page cannot
 * say what the rules in identlayer do not.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { aeAuditors, aeCsp, DPMSR_THRESHOLD_AED, engagementReportingPath, type RuleSource } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { Sheet, Status } from '../realestate/Sheet'
import { Label } from '../site/type'
import { aed, AUDITORS_DEMO, CSP_DEMO, DPMS_DEMO, SECRECY_SHOWN, sum, type SectorKey } from './words'

type T = (key: string, values?: Record<string, string>) => string

async function words(sector: SectorKey, chapter: string): Promise<{ t: T; s: T }> {
  const all = (await getTranslations('marketing.sectors')) as unknown as T
  return { t: (key, values) => all(`${sector}.${chapter}.${key}`, values), s: (key, values) => all(`shared.${key}`, values) }
}

function Figure({ label, alt, className, children }: { label: string; alt: string; className?: string; children: ReactNode }) {
  return (
    <figure className={['ed-rfig', 'ed-sx-fig', className].filter(Boolean).join(' ')} aria-label={alt}>
      <Label>{label}</Label>
      {children}
    </figure>
  )
}

/** "Waiting on compliance": a clock face, for the one status word staff see. */
function Waiting({ children }: { children: ReactNode }) {
  return (
    <span className="ed-rstatus">
      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
      {children}
    </span>
  )
}

/** Where a statement comes from, as the officer's page prints it. */
function cited(source: RuleSource): string {
  return source.kind === 'guidance' ? `${source.document}, ${source.section}` : ''
}

/* Dealers ------------------------------------------------------------------ */

async function DpmsSale() {
  const { t } = await words('dpms', 'scope')
  const [one, two] = DPMS_DEMO.cash
  const cash = sum(DPMS_DEMO.cash)
  const total = cash + DPMS_DEMO.bank
  /* The scale runs a little past the larger of the cash and the line, so both marks sit inside the track. */
  const scale = Math.max(cash, DPMSR_THRESHOLD_AED) * 1.25
  const values = { total: aed(total), customer: DPMS_DEMO.customer, cashOne: aed(one), cashTwo: aed(two), bank: aed(DPMS_DEMO.bank), cash: aed(cash), line: aed(DPMSR_THRESHOLD_AED) }
  return (
    <Figure label={t('label')} alt={t('alt', values)} className="ed-sx-fig-sale">
      <Sheet tab={t('sheet')} slot={0} title={t('sheet')} meta={DPMS_DEMO.sale}>
        <p className="ed-sx-kv">
          <small>{t('customer')}</small>
          <span>{DPMS_DEMO.customer}</span>
        </p>
        <ul className="ed-rrows">
          <li>
            <span>{t('cashOne')}</span>
            <span className="ed-mono">AED {aed(one)}</span>
          </li>
          <li>
            <span>{t('cashTwo')}</span>
            <span className="ed-mono">AED {aed(two)}</span>
          </li>
          <li>
            <span>{t('bank')}</span>
            <span className="ed-mono">AED {aed(DPMS_DEMO.bank)}</span>
          </li>
        </ul>
        <div className="ed-sx-meter" style={{ '--one': one / scale, '--two': two / scale, '--at': DPMSR_THRESHOLD_AED / scale } as React.CSSProperties} aria-hidden>
          <span className="ed-sx-meter-one" />
          <span className="ed-sx-meter-two" />
          <span className="ed-sx-meter-line">
            <em>{t('line', { line: aed(DPMSR_THRESHOLD_AED) })}</em>
          </span>
        </div>
        <div className="ed-sx-total">
          <p>
            <small>{t('cashTotal')}</small>
            <span>AED {aed(cash)}</span>
          </p>
          <Status kind="ok">{t('reached')}</Status>
        </div>
        <p className="ed-rsheet-foot">{t('foot')}</p>
      </Sheet>
    </Figure>
  )
}

async function DpmsParties() {
  const { t, s } = await words('dpms', 'parties')
  const rows = [
    { name: DPMS_DEMO.customer, part: t('customerPart') },
    { name: DPMS_DEMO.supplier, part: t('supplierPart') },
  ]
  return (
    <Figure label={t('label')} alt={t('alt', { customer: DPMS_DEMO.customer, supplier: DPMS_DEMO.supplier })} className="ed-sx-fig-wide">
      <Sheet tab={t('sheet')} slot={1} title={t('sheet')} meta={DPMS_DEMO.sale}>
        <table className="ed-rtable">
          <thead>
            <tr>
              <th scope="col">{t('cols.name')}</th>
              <th scope="col">{t('cols.part')}</th>
              <th scope="col">{t('cols.identity')}</th>
              <th scope="col">{t('cols.screening')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td>{row.part}</td>
                <td>
                  <Status kind="ok">{s('verified')}</Status>
                </td>
                <td>
                  <Status kind="none">{s('noMatch')}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sheet>
    </Figure>
  )
}

/** The same record on two screens: what the person who did the work sees, and what the officer sees. */
async function TwoViews({ sector, chapter }: { sector: SectorKey; chapter: string }) {
  const { t, s } = await words(sector, chapter)
  if (sector === 'dpms') {
    const amount = aed(sum(DPMS_DEMO.cash) + DPMS_DEMO.bank)
    return (
      <Figure label={t('label')} alt={t('alt', { staff: DPMS_DEMO.staff, officer: DPMS_DEMO.officer })} className="ed-sx-fig-two">
        <div className="ed-sx-two">
          <div className="ed-sx-view">
            <p className="ed-label">{s('staffSees', { name: DPMS_DEMO.staff, role: t('staffRole') })}</p>
            <Sheet tab={t('tabStaff')} slot={0} title={DPMS_DEMO.customer} meta={DPMS_DEMO.sale}>
              <ul className="ed-rrows">
                <li>
                  <span>AED {amount}</span>
                  <Waiting>{t('withCompliance')}</Waiting>
                </li>
              </ul>
            </Sheet>
          </div>
          <div className="ed-sx-view">
            <p className="ed-label">{s('officerSees', { name: DPMS_DEMO.officer })}</p>
            <Sheet tab={t('tabOfficer')} slot={0} title={t('reportName')} meta={DPMS_DEMO.sale}>
              <ul className="ed-rrows">
                <li>
                  <span>{t('draft')}</span>
                </li>
                <li>
                  <span>{t('raised')}</span>
                  <span className="ed-mono">AED {aed(sum(DPMS_DEMO.cash))}</span>
                </li>
                <li>
                  <span>{t('deadline')}</span>
                  <Status kind="none">{t('notConfirmed')}</Status>
                </li>
              </ul>
            </Sheet>
          </div>
        </div>
        <p className="ed-sx-cap">{t('foot')}</p>
      </Figure>
    )
  }
  const demo = sector === 'csp' ? CSP_DEMO : AUDITORS_DEMO
  const client = sector === 'csp' ? CSP_DEMO.client : AUDITORS_DEMO.client
  return (
    <Figure label={t('label')} alt={t('alt', { staff: demo.staff, officer: demo.officer })} className="ed-sx-fig-two">
      <div className="ed-sx-two">
        <div className="ed-sx-view">
          <p className="ed-label">{s('staffSees', { name: demo.staff, role: t('staffRole') })}</p>
          <Sheet tab={t('tabStaff')} slot={0} title={client} meta={demo.engagement}>
            <ul className="ed-rrows">
              <li>
                <span>{t('service')}</span>
                <Waiting>{t('withCompliance')}</Waiting>
              </li>
            </ul>
          </Sheet>
        </div>
        <div className="ed-sx-view">
          <p className="ed-label">{s('officerSees', { name: demo.officer })}</p>
          <Sheet tab={t('tabOfficer')} slot={0} title={client} meta={demo.engagement}>
            <ul className="ed-rrows">
              <li>
                <span>{t('redFlag')}</span>
                <span className="ed-mono">1</span>
              </li>
              <li>
                <span>{t('rating')}</span>
                <span>{t('high')}</span>
              </li>
              <li>
                <span>{t('report')}</span>
                <span>{t('draft')}</span>
              </li>
            </ul>
          </Sheet>
        </div>
      </div>
      <p className="ed-sx-cap">{t('foot')}</p>
    </Figure>
  )
}

async function DpmsSupplier() {
  const { t, s } = await words('dpms', 'gold')
  return (
    <Figure label={t('label')} alt={t('alt', { supplier: DPMS_DEMO.supplier, country: DPMS_DEMO.originCountry })} className="ed-sx-fig-supplier">
      <Sheet tab={t('sheet')} slot={2} title={DPMS_DEMO.supplier} meta={DPMS_DEMO.supplierFile}>
        <div className="ed-sx-groups">
          <div>
            <p className="ed-sx-group">{t('origin')}</p>
            <ul className="ed-rrows">
              <li>
                <span>{DPMS_DEMO.originCountry}</span>
                <span>{t('form')}</span>
              </li>
            </ul>
          </div>
          <div>
            <p className="ed-sx-group">{t('documents')}</p>
            <ul className="ed-rrows">
              <li>
                <span>{t('proof')}</span>
                <span className="ed-mono">{DPMS_DEMO.documents.proof}</span>
              </li>
              <li>
                <span>{t('assay')}</span>
                <span className="ed-mono">{DPMS_DEMO.documents.assay}</span>
              </li>
            </ul>
          </div>
          <div>
            <p className="ed-sx-group">{t('checks')}</p>
            <ul className="ed-rrows">
              <li>
                <span>{t('checkOne')}</span>
                <Status kind="ok">{s('recorded')}</Status>
              </li>
              <li>
                <span>{t('checkTwo')}</span>
                <Status kind="ok">{s('recorded')}</Status>
              </li>
            </ul>
          </div>
        </div>
      </Sheet>
    </Figure>
  )
}

/* Providers and accountants --------------------------------------------------- */

/** The five services or kinds of work, as the pack's scope rule lists them. */
async function Scope({ sector }: { sector: 'csp' | 'auditors' }) {
  const { t } = await words(sector, 'scope')
  const pack = sector === 'csp' ? aeCsp : aeAuditors
  const rule = pack.scope[0]
  const activities = rule?.activities ?? []
  const source = rule?.source.kind === 'guidance' ? rule.source : null
  return (
    <Figure label={t('label')} alt={t('alt')} className="ed-sx-fig-wide">
      <Sheet tab={t('sheet')} slot={0} title={t('sheet')} meta={source ? source.section : undefined}>
        <ol className="ed-sx-list">
          {activities.map((activity, index) => (
            <li key={activity.id}>
              <span className="ed-mono">{index + 1}</span>
              <span>{activity.text}</span>
            </li>
          ))}
        </ol>
        <p className="ed-rsheet-foot">{t('foot')}</p>
      </Sheet>
    </Figure>
  )
}

async function Nominee() {
  const { t, s } = await words('csp', 'nominees')
  const values = { client: CSP_DEMO.client, nominee: CSP_DEMO.nominee, owner: CSP_DEMO.owner }
  return (
    <Figure label={t('label')} alt={t('alt', values)} className="ed-sx-fig-chain">
      <ol className="ed-sx-chain">
        <li>
          <p className="ed-sx-chain-role">{t('clientRole')}</p>
          <p className="ed-sx-chain-name">{CSP_DEMO.client}</p>
        </li>
        <li data-nominee>
          <p className="ed-sx-chain-role">{t('nomineeRole')}</p>
          <p className="ed-sx-chain-name">{CSP_DEMO.nominee}</p>
          <p className="ed-sx-chain-via">{t('holds', { share: `${CSP_DEMO.share}%` })}</p>
          <Status kind="ok">{s('verified')}</Status>
        </li>
        <li>
          <p className="ed-sx-chain-role">{t('ownerRole')}</p>
          <p className="ed-sx-chain-name">{CSP_DEMO.owner}</p>
          <Status kind="ok">{s('verified')}</Status>
        </li>
      </ol>
    </Figure>
  )
}

async function Trust() {
  const { t, s } = await words('csp', 'trusts')
  const [benOne, benTwo] = CSP_DEMO.beneficiaries
  const rows: { role: string; name: string; ok: boolean }[] = [
    { role: t('trustee'), name: CSP_DEMO.trustee, ok: true },
    { role: t('settlor'), name: CSP_DEMO.settlor, ok: true },
    { role: t('protector'), name: s('notNamed'), ok: false },
    { role: t('beneficiary'), name: benOne, ok: true },
    { role: t('beneficiary'), name: benTwo, ok: true },
  ]
  const values = { trust: CSP_DEMO.trust, trustee: CSP_DEMO.trustee, settlor: CSP_DEMO.settlor, benOne, benTwo }
  return (
    <Figure label={t('label')} alt={t('alt', values)} className="ed-sx-fig-trust">
      <Sheet tab={t('sheet')} slot={1} title={CSP_DEMO.trust} meta={CSP_DEMO.engagement}>
        <table className="ed-rtable">
          <thead>
            <tr>
              <th scope="col">{t('cols.name')}</th>
              <th scope="col">{t('cols.role')}</th>
              <th scope="col">{t('cols.result')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.role}${row.name}`}>
                <th scope="row">{row.name}</th>
                <td>{row.role}</td>
                <td>{row.ok ? <Status kind="ok">{s('verified')}</Status> : <Status kind="none">{s('onceNamed')}</Status>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sheet>
    </Figure>
  )
}

async function Secrecy() {
  const { t } = await words('auditors', 'secrecy')
  const carveOut = engagementReportingPath(aeAuditors).carveOut
  const shown = SECRECY_SHOWN.map((id) => carveOut?.statements.find((statement) => statement.id === id)).filter((statement) => statement !== undefined)
  return (
    <Figure label={t('label')} alt={t('alt')} className="ed-sx-fig-wide">
      <Sheet tab={t('sheet')} slot={1} title={t('sheet')} meta={AUDITORS_DEMO.engagement}>
        <ul className="ed-sx-statements">
          {shown.map((statement) => (
            <li key={statement.id}>
              <p className="ed-sx-kind">{t(`kinds.${statement.kind === 'exemption' ? 'exemption' : 'limit'}`)}</p>
              <p>{statement.text}</p>
              <p className="ed-sx-source">{cited(statement.source)}</p>
            </li>
          ))}
        </ul>
        <p className="ed-rsheet-foot">{t('foot')}</p>
      </Sheet>
    </Figure>
  )
}

export function SectorDrawing({ sector, chapter }: { sector: SectorKey; chapter: string }) {
  const id = `${sector}.${chapter}`
  switch (id) {
    case 'dpms.scope':
      return <DpmsSale />
    case 'dpms.parties':
      return <DpmsParties />
    case 'dpms.report':
      return <TwoViews sector="dpms" chapter="report" />
    case 'dpms.gold':
      return <DpmsSupplier />
    case 'csp.scope':
      return <Scope sector="csp" />
    case 'csp.nominees':
      return <Nominee />
    case 'csp.trusts':
      return <Trust />
    case 'csp.staff':
      return <TwoViews sector="csp" chapter="staff" />
    case 'auditors.scope':
      return <Scope sector="auditors" />
    case 'auditors.secrecy':
      return <Secrecy />
    case 'auditors.staff':
      return <TwoViews sector="auditors" chapter="staff" />
    default:
      throw new Error(`No drawing for ${id}`)
  }
}
