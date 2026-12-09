/** Chapter 4's drawing: four names against two lists, as the screening sheet of the file records the run at 10:37. */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { plain } from '../site/rich'
import { Label } from '../site/type'
import { Sheet, Status } from './Sheet'

export async function ScreeningSheet() {
  const t = await getTranslations('marketing.realEstate.screening')
  const names = [DEMO.buyer, DEMO.holding, DEMO.owners[0].name, DEMO.owners[1].name]
  return (
    <figure className="ed-rfig ed-rfig-screening" aria-label={plain(t, 'alt')}>
      <Label>{plain(t, 'label')}</Label>
      <Sheet tab={t('sheet')} slot={3} title={t('sheet')} meta={DEMO.spine[4].time}>
        <table className="ed-rtable ed-rtable-lists">
          <thead>
            <tr>
              <th scope="col">{t('cols.name')}</th>
              <th scope="col">{t('cols.local')}</th>
              <th scope="col">{t('cols.un')}</th>
            </tr>
          </thead>
          <tbody>
            {names.map((name) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td data-list={t('cols.local')}>
                  <Status kind="none">{t('none')}</Status>
                </td>
                <td data-list={t('cols.un')}>
                  <Status kind="none">{t('none')}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ed-rsheet-foot">{t('again')}</p>
      </Sheet>
    </figure>
  )
}
