import { Button, Checkbox, Field, IconButton, IndexCard, Input, Link, RadioGroup, Select, Switch, Textarea } from '@identlayer/ui'
import { ChevronRight, Copy, MoreHorizontal, PanelLeftClose, Plus, Send, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Dir, Messages } from './messages'
import { Grid, Section, Specimen, Sub } from './parts'

type Variant = 'primary' | 'secondary' | 'quiet' | 'destructive-quiet' | 'brand'

const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const

function ButtonRow({ t, variant, name, label, leading }: { t: Messages; variant: Variant; name: string; label: string; leading: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end lg:gap-6">
      <div className="text-label text-ink lg:col-span-2 lg:pb-3">{name}</div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4 lg:col-span-10">
        <Specimen label={t.state.medium}>
          <Button variant={variant}>{label}</Button>
        </Specimen>
        <Specimen label={t.state.small}>
          <Button variant={variant} size="sm">
            {label}
          </Button>
        </Specimen>
        <Specimen label={t.state.large}>
          <Button variant={variant} size="lg">
            {label}
          </Button>
        </Specimen>
        <Specimen label={t.state.withIcon}>
          <Button variant={variant} icon={leading}>
            {label}
          </Button>
        </Specimen>
        <Specimen label={t.state.loading}>
          <Button variant={variant} loading loadingLabel={t.state.loading}>
            {label}
          </Button>
        </Specimen>
        <Specimen label={t.state.disabled}>
          <Button variant={variant} disabled>
            {label}
          </Button>
        </Specimen>
      </div>
    </div>
  )
}

export function ControlsSection({ t, dir }: { t: Messages; dir: Dir }) {
  const c = t.controls
  const paymentOptions = [
    { value: 'transfer', label: c.payment.options.transfer },
    { value: 'cash', label: c.payment.options.cash },
    { value: 'cheque', label: c.payment.options.cheque },
    { value: 'crypto', label: c.payment.options.crypto, disabled: true },
  ]
  return (
    <Section id="controls" title={c.title} intro={c.intro}>
      <Sub title={c.buttons}>
        <div className="flex flex-col gap-8">
          <ButtonRow t={t} variant="primary" name={c.variant.primary} label={t.action.recordDecision} leading={<Plus {...icon} />} />
          <ButtonRow t={t} variant="secondary" name={c.variant.secondary} label={t.action.askForDocuments} leading={<Send {...icon} className="rtl:-scale-x-100" />} />
          <ButtonRow t={t} variant="quiet" name={c.variant.quiet} label={t.action.copyLink} leading={<Copy {...icon} />} />
          <ButtonRow t={t} variant="destructive-quiet" name={c.variant.destructive} label={t.action.removeAccess} leading={<Trash2 {...icon} />} />
          <ButtonRow t={t} variant="brand" name={c.variant.brand} label={t.buyer.start} leading={<Plus {...icon} />} />
        </div>
      </Sub>

      <Grid className="gap-y-12">
        <Sub title={c.links} className="lg:col-span-7">
          <p className="text-body text-ink">
            {c.link.sentence} <Link href="#colour">{c.link.inline}</Link>
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="#cards" quiet className="text-label">
              {c.link.quiet}
            </Link>
            {/* An icon that implies direction mirrors in Arabic. */}
            <Button variant="secondary" trailingIcon={<ChevronRight {...icon} className="rtl:-scale-x-100" />}>
              {t.action.open}
            </Button>
          </div>
        </Sub>
        <Sub title={c.iconButtons} className="lg:col-span-5">
          <div className="flex flex-wrap items-end gap-6">
            <Specimen label={c.variant.quiet}>
              <IconButton label={t.action.moreActions}>
                <MoreHorizontal {...icon} />
              </IconButton>
            </Specimen>
            <Specimen label={c.variant.secondary}>
              <IconButton label={t.shell.labels.collapse} variant="secondary">
                <PanelLeftClose {...icon} className="rtl:-scale-x-100" />
              </IconButton>
            </Specimen>
            <Specimen label={t.state.small}>
              <IconButton label={t.action.copyLink} variant="secondary" size="sm">
                <Copy {...icon} />
              </IconButton>
            </Specimen>
            <Specimen label={t.state.disabled}>
              <IconButton label={t.action.removeAccess} variant="secondary" disabled>
                <Trash2 {...icon} />
              </IconButton>
            </Specimen>
          </div>
        </Sub>
      </Grid>

      <Grid className="gap-y-12">
        <Sub title={c.fields} className="lg:col-span-7">
          <IndexCard tab={c.fieldsTab} sector="lagoon">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <Field label={c.name.label} hint={c.name.hint} required>
                <Input defaultValue={c.name.value} autoComplete="off" />
              </Field>
              <Field label={c.idNumber.label} hint={c.idNumber.hint}>
                <Input mono dir="ltr" defaultValue={c.idNumber.value} autoComplete="off" />
              </Field>
              <Field label={c.passport.label} error={c.passport.error} required>
                <Input mono dir="ltr" defaultValue={c.passport.value} autoComplete="off" />
              </Field>
              <Field label={c.payment.label} error={c.payment.error} required>
                <Select options={paymentOptions} placeholder={c.payment.placeholder} dir={dir} />
              </Field>
              <Field label={c.payment.label}>
                <Select options={paymentOptions} defaultValue="transfer" dir={dir} />
              </Field>
              <Field label={c.price.label} optionalLabel={t.state.readOnly}>
                <Input mono dir="ltr" readOnly defaultValue={c.price.value} />
              </Field>
              <Field label={c.agent.label} optionalLabel={t.state.disabled} disabled>
                <Input defaultValue={c.agent.value} />
              </Field>
              <Field label={c.notes.label} optionalLabel={c.notes.optional} className="sm:col-span-2">
                <Textarea placeholder={c.notes.placeholder} />
              </Field>
            </div>
          </IndexCard>
        </Sub>
        <Sub title={c.choices} className="lg:col-span-5">
          <div className="flex flex-col gap-8">
            <Field group label={c.partyType.label}>
              <RadioGroup
                dir={dir}
                defaultValue="company"
                options={[
                  { value: 'person', label: c.partyType.person, hint: c.partyType.personHint },
                  { value: 'company', label: c.partyType.company, hint: c.partyType.companyHint },
                  { value: 'trust', label: c.partyType.trust, hint: c.partyType.trustHint, disabled: true },
                ]}
              />
            </Field>
            <div className="flex flex-col gap-3">
              <Checkbox label={c.consent.label} hint={c.consent.hint} defaultChecked />
              <Checkbox label={c.consent.share} />
              <Checkbox label={c.consent.all} checked="indeterminate" />
              <Checkbox label={c.consent.locked} checked disabled />
            </div>
            <Field group label={c.consent.legend} error={c.consent.error}>
              <Checkbox label={c.consent.label} invalid />
            </Field>
            <div className="flex flex-col gap-3">
              <Switch label={c.switches.remind} hint={c.switches.remindHint} defaultChecked dir={dir} />
              <Switch label={c.switches.eastern} dir={dir} />
              <Switch label={c.switches.dense} disabled dir={dir} />
            </div>
          </div>
        </Sub>
      </Grid>
    </Section>
  )
}
