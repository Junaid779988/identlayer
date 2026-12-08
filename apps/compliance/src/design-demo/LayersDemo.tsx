'use client'

import {
  Button,
  CommandPalette,
  Dialog,
  DialogClose,
  DropdownMenu,
  Field,
  IconButton,
  Select,
  Textarea,
  Tooltip,
  useToast,
} from '@identlayer/ui'
import { Copy, FileDown, Gavel, Info, MoreHorizontal, Plus, Send, Share2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { QUEUE } from './data'
import { dirOf, getMessages, type Lang } from './messages'
import { Mono, Section } from './parts'

const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const

export function LayersDemo({ lang }: { lang: Lang }) {
  const t = getMessages(lang)
  const dir = dirOf(lang)
  const l = t.layers
  const { toast } = useToast()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  const chosen = (label: string) => toast({ title: label, description: l.palette.chosen })

  return (
    <Section id="layers" title={l.title} intro={l.intro}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-4">
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          trigger={<Button variant="secondary">{l.dialog.open}</Button>}
          title={l.dialog.title}
          description={l.dialog.description}
          closeLabel={t.action.close}
          footer={
            <>
              <DialogClose>
                <Button variant="secondary">{t.action.cancel}</Button>
              </DialogClose>
              <Button
                onClick={() => {
                  setDialogOpen(false)
                  toast({ title: t.action.decisionRecorded })
                }}
              >
                {t.action.recordDecision}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-6">
            <Field label={l.dialog.outcome} required>
              <Select
                dir={dir}
                defaultValue="cleared"
                options={[
                  { value: 'cleared', label: t.statusName.cleared },
                  { value: 'hold', label: t.statusName.hold },
                  { value: 'declined', label: t.statusName.declined },
                ]}
              />
            </Field>
            <Field label={l.dialog.reason} hint={l.dialog.reasonHint} required>
              <Textarea defaultValue={l.dialog.reasonValue} />
            </Field>
          </div>
        </Dialog>

        <DropdownMenu
          dir={dir}
          align="start"
          trigger={
            <Button variant="secondary" icon={<MoreHorizontal {...icon} />}>
              {l.menu.open}
            </Button>
          }
          items={[
            { type: 'label', id: 'label', label: l.menu.group },
            { id: 'copy', label: t.action.copyLink, icon: <Copy {...icon} />, onSelect: () => toast({ title: t.action.copyLink }) },
            { id: 'share', label: t.action.shareWithDeveloper, icon: <Share2 {...icon} />, checked: true },
            { id: 'export', label: t.action.exportPack, icon: <FileDown {...icon} />, disabled: true },
            { type: 'separator', id: 'separator' },
            { id: 'remove', label: t.action.removeAccess, icon: <Trash2 {...icon} />, destructive: true },
          ]}
        />

        <Tooltip content={l.tooltip.content} dir={dir}>
          <Button variant="quiet" icon={<Info {...icon} />}>
            {l.tooltip.trigger}
          </Button>
        </Tooltip>

        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: l.toast.linkSent,
              description: l.toast.linkSentBody,
              action: { label: t.action.undo, altText: l.toast.undoAlt, onAction: () => toast({ title: l.toast.undone }) },
            })
          }
        >
          {l.toast.changed}
        </Button>
        <Button variant="secondary" onClick={() => toast({ tone: 'problem', title: l.toast.notSent, description: l.toast.notSentBody })}>
          {l.toast.problem}
        </Button>

        <Button variant="secondary" onClick={() => setPaletteOpen(true)}>
          {l.palette.open}
        </Button>
        <span className="text-label font-normal text-ink-2">{l.palette.shortcut}</span>
        <Tooltip content={t.action.moreActions} dir={dir} side="end">
          <IconButton label={t.action.moreActions} variant="secondary">
            <MoreHorizontal {...icon} />
          </IconButton>
        </Tooltip>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        title={l.palette.title}
        placeholder={l.palette.placeholder}
        emptyMessage={l.palette.empty}
        groups={[
          {
            id: 'actions',
            heading: l.palette.groupActions,
            items: [
              { id: 'new-deal', label: t.action.newDeal, icon: <Plus {...icon} />, onSelect: () => chosen(t.action.newDeal) },
              { id: 'send-link', label: t.action.sendLink, icon: <Send {...icon} className="rtl:-scale-x-100" />, onSelect: () => chosen(t.action.sendLink) },
              { id: 'record', label: t.action.recordDecision, icon: <Gavel {...icon} />, onSelect: () => chosen(t.action.recordDecision) },
              { id: 'export', label: t.action.exportPack, icon: <FileDown {...icon} />, onSelect: () => undefined, disabled: true },
            ],
          },
          {
            id: 'deals',
            heading: l.palette.groupDeals,
            items: QUEUE.slice(0, 4).map((item) => ({
              id: item.ref,
              label: t.queue[item.key].title,
              hint: <Mono>{item.ref}</Mono>,
              keywords: [item.party, item.ref],
              onSelect: () => chosen(t.queue[item.key].title),
            })),
          },
        ]}
      />
    </Section>
  )
}
