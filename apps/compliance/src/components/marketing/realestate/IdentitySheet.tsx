/** Chapter 1's drawing: the identity sheet in the file for unit 1804, at full size. */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { Label } from '../site/type'
import { Sheet, Status } from './Sheet'

export async function IdentitySheet() {
  const t = await getTranslations('marketing.realEstate.buyer')
  const [one, two] = DEMO.owners
  const verified = DEMO.spine[1].time
  const traced = DEMO.spine[2].time
  const rows = [
    { name: DEMO.buyer, part: plain(t, 'buyerPart'), time: verified },
    { name: one.name, part: t('signs'), time: verified },
    { name: one.name, part: plain(t, 'owns', { share: `${one.share}%` }), time: traced },
    { name: two.name, part: plain(t, 'owns', { share: `${two.share}%` }), time: traced },
  ]
  return (
    <figure className="ed-rfig ed-rfig-identity" aria-label={plain(t, 'alt')}>
      <Label>{plain(t, 'label')}</Label>
      <Sheet tab={t('sheet')} slot={0} title={t('sheet')} meta={DEMO.file}>
        <table className="ed-rtable">
          <thead>
            <tr>
              <th scope="col">{t('cols.name')}</th>
              <th scope="col">{t('cols.part')}</th>
              <th scope="col">{t('cols.time')}</th>
              <th scope="col">{t('cols.result')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.name}${row.part}`}>
                <th scope="row">{row.name}</th>
                <td>{row.part}</td>
                <td className="ed-mono">{row.time}</td>
                <td>
                  <Status kind="ok">{t('verified')}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ed-rsheet-foot">{t('foot')}</p>
      </Sheet>
    </figure>
  )
}
