/**
 * Security and data handling (docs/site/v2/DIRECTION.md, section 10.5), set
 * as a document: a left rail of the section heads, numbered clauses, real
 * tables with ink rules, and the status of each control as a word in its own
 * column. No motion.
 *
 * Copy comes from docs/DATA.md only. Nothing is claimed as in place unless
 * DATA.md lists it under "Security measures in the build" or the code in
 * packages/core/src/platform does it (events.ts, manifest.ts, hash.ts). A
 * control written against an outside service that has no account or keys yet
 * (the sign-in service, file storage, Stripe) is "Built, not connected", the
 * word docs/STATUS.md calls a seam, and its row says so in plain words. The
 * services the code is written for are named as DATA.md names them, "Where it
 * is processed"; no certification, audit, encryption standard, uptime or
 * hosting region is named until DATA.md records it as decided.
 */
import { ICON_SIZE } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { ROUTES } from '@/components/marketing/site/links'
import { say } from '@/components/marketing/site/rich'
import { Button, Head, Lede, Notes, Section, TextLink } from '@/components/marketing/site/type'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/security/security.css'

export const generateMetadata = () => pageMetadata('security')

type Status = 'inPlace' | 'seam' | 'notBuilt' | 'notDecided'

/* docs/DATA.md, "What we store and why": logos, officer approval uploads, link uploads and documents copied from Sumsub included. */
const KEEP = ['firm', 'team', 'approval', 'logo', 'deals', 'parties', 'identity', 'screening', 'funds', 'uploads', 'copies', 'risk', 'reports', 'record'] as const
/* docs/DATA.md, "What we do not store". Card details: payment is on Stripe's pages, and billing waits on a Stripe account (docs/STATUS.md, "Seams"). */
const NOT_KEEP = [
  { key: 'links', status: 'inPlace' },
  { key: 'logs', status: 'inPlace' },
  { key: 'documents', status: 'inPlace' },
  { key: 'cards', status: 'seam' },
] as const satisfies readonly { key: string; status: Status }[]
const ACCESS = ['agent', 'officer', 'owner', 'party', 'developer', 'managed', 'admin'] as const
/* docs/DATA.md, "Security measures in the build", "Where it is processed" and "Retention". */
const RECORD = [
  { key: 'append', status: 'inPlace' },
  { key: 'chain', status: 'inPlace' },
  { key: 'files', status: 'inPlace' },
  { key: 'reads', status: 'inPlace' },
  { key: 'links', status: 'inPlace' },
  { key: 'uploads', status: 'inPlace' },
  /* Emergency access: /admin/emergency, every read in the firm's access log (DATA.md, "Who can see what"). Legal holds: officer-only, never edited. */
  { key: 'emergency', status: 'inPlace' },
  { key: 'holds', status: 'inPlace' },
  /* Supabase Auth and Supabase Storage are seams: tested against fakes only (docs/STATUS.md). */
  { key: 'mfa', status: 'seam' },
  { key: 'signed', status: 'seam' },
  /* The purge is written and off until the owner approves (137); how a stored file goes is open (126). */
  { key: 'deletion', status: 'notDecided' },
] as const satisfies readonly { key: string; status: Status }[]
const OPEN = ['region', 'identity', 'processors', 'transfer'] as const
const PARTS = ['keep', 'notKeep', 'access', 'record', 'open', 'questions'] as const

const ICON: Record<Status, ReactNode> = {
  inPlace: <path d="M4 12l5 5L20 6" />,
  /* A plug with its lead loose: the part is made, the socket is not there yet. */
  seam: (
    <>
      <path d="M9 3v4M15 3v4" />
      <path d="M7 7h10v4a5 5 0 0 1-10 0z" />
      <path d="M12 16v5" strokeDasharray="2 2" />
    </>
  ),
  notBuilt: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
    </>
  ),
  notDecided: <circle cx="12" cy="12" r="8" />,
}

function StatusWord({ status, label }: { status: Status; label: string }) {
  return (
    <span className="ed-doc-state" data-status={status}>
      <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        {ICON[status]}
      </svg>
      {label}
    </span>
  )
}

export default async function SecurityPage() {
  const t = await getTranslations('marketing.security')
  const status = (value: Status) => <StatusWord status={value} label={t(`status.${value}`)} />
  const part = (key: (typeof PARTS)[number]) => ({ id: `sec-${key}`, n: PARTS.indexOf(key) + 1 })
  const Clause = ({ of, children }: { of: (typeof PARTS)[number]; children: ReactNode }) => {
    const { id, n } = part(of)
    return (
      <section id={id} className="ed-doc-part" aria-labelledby={`${id}-h`}>
        <h2 id={`${id}-h`} className="ed-doc-head">
          <span className="ed-mono">{n}</span>
          {t(`${of}.title`)}
        </h2>
        {children}
      </section>
    )
  }
  const no = (of: (typeof PARTS)[number], index: number) => <td className="ed-doc-no ed-mono">{`${part(of).n}.${index + 1}`}</td>

  return (
    <>
      <PageLd page="security" />
      <Section className="ed-doc-top" labelledBy="sec-head" rule={false}>
        <Head as="h1" id="sec-head">
          {t('title')}
        </Head>
        <Lede>
          <p>{t('today')}</p>
        </Lede>
      </Section>

      <div className="ed-wrap ed-grid ed-doc">
        <div className="ed-rule" aria-hidden />
        <nav className="ed-doc-rail" aria-label={t('contents')}>
          <p>{t('contents')}</p>
          <ol>
            {PARTS.map((key) => (
              <li key={key}>
                <a href={`#${part(key).id}`}>
                  <span className="ed-mono">{part(key).n}</span>
                  {t(`${key}.title`).replace(/\.$/, '')}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="ed-doc-body">
          <Clause of="keep">
            <table className="ed-doc-table">
              <thead>
                <tr>
                  <th scope="col" className="ed-doc-no" />
                  <th scope="col">{t('cols.what')}</th>
                  <th scope="col">{t('cols.why')}</th>
                </tr>
              </thead>
              <tbody>
                {KEEP.map((key, index) => (
                  <tr key={key}>
                    {no('keep', index)}
                    <td>{t(`keep.rows.${key}.what`)}</td>
                    <td className="ed-doc-quiet">{t(`keep.rows.${key}.why`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ed-doc-after">
              <p className="ed-doc-p">{say(t, 'keep.kept', 'keep')}</p>
              <Notes scope="keep" notes={(['1', '2'] as const).map((n) => ({ n, text: t(`keep.notes.n${n}`) }))} />
            </div>
          </Clause>

          <Clause of="notKeep">
            <table className="ed-doc-table">
              <thead>
                <tr>
                  <th scope="col" className="ed-doc-no" />
                  <th scope="col">{t('cols.what')}</th>
                  <th scope="col">{t('cols.instead')}</th>
                  <th scope="col">{t('cols.status')}</th>
                </tr>
              </thead>
              <tbody>
                {NOT_KEEP.map((row, index) => (
                  <tr key={row.key}>
                    {no('notKeep', index)}
                    <td>{t(`notKeep.rows.${row.key}.what`)}</td>
                    <td className="ed-doc-quiet">{t(`notKeep.rows.${row.key}.instead`)}</td>
                    <td className="ed-doc-status">{status(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Clause>

          <Clause of="access">
            <table className="ed-doc-table">
              <thead>
                <tr>
                  <th scope="col" className="ed-doc-no" />
                  <th scope="col">{t('cols.who')}</th>
                  <th scope="col">{t('cols.sees')}</th>
                </tr>
              </thead>
              <tbody>
                {ACCESS.map((key, index) => (
                  <tr key={key}>
                    {no('access', index)}
                    <th scope="row">{t(`access.rows.${key}.who`)}</th>
                    <td className="ed-doc-quiet">{t(`access.rows.${key}.sees`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ed-doc-p ed-doc-after">{t('access.tipping')}</p>
          </Clause>

          <Clause of="record">
            <table className="ed-doc-table">
              <thead>
                <tr>
                  <th scope="col" className="ed-doc-no" />
                  <th scope="col">{t('cols.control')}</th>
                  <th scope="col">{t('cols.status')}</th>
                </tr>
              </thead>
              <tbody>
                {RECORD.map((row, index) => (
                  <tr key={row.key}>
                    {no('record', index)}
                    <td>{t(`record.rows.${row.key}`)}</td>
                    <td className="ed-doc-status">{status(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ed-doc-p ed-doc-after">{t('statusNote')}</p>
            <p className="ed-doc-after">
              <TextLink href={ROUTES.inspection}>{t('record.more')}</TextLink>
            </p>
          </Clause>

          <Clause of="open">
            <table className="ed-doc-table">
              <thead>
                <tr>
                  <th scope="col" className="ed-doc-no" />
                  <th scope="col">{t('cols.question')}</th>
                  <th scope="col">{t('cols.status')}</th>
                </tr>
              </thead>
              <tbody>
                {OPEN.map((key, index) => (
                  <tr key={key}>
                    {no('open', index)}
                    <td>{t(`open.rows.${key}`)}</td>
                    <td className="ed-doc-status">{status('notDecided')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ed-doc-p ed-doc-after">{t('open.certs')}</p>
          </Clause>

          <Clause of="questions">
            <p className="ed-doc-p">{t('questions.body')}</p>
            <p className="ed-doc-after">
              <Button href={ROUTES.contact} variant="line">
                {t('questions.button')}
              </Button>
            </p>
          </Clause>
        </div>
      </div>
    </>
  )
}
