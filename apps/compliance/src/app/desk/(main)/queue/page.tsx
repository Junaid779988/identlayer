import { EmptyState, OverlapIllustration } from "@identlayer/ui";
import { OpenedRowCard, OpensRecord } from "@/components/shell/OpenedCard";
import { ArrowRight, Users } from "lucide-react";
import { Note } from "@/components/account/parts";
import { getTranslations } from "next-intl/server";
import {
  ActionButton,
  DeskDeadline,
  deskConsoleHref,
} from "@/components/desk/parts";
import {
  ConsoleTable,
  DenseHeader,
  DenseModeProvider,
  type ConsoleRow,
} from "@/components/console/DenseMode";
import { deadlineSort, tableWords, DenseSwitch } from "@/components/console/dense";
import { deskViewFor, saveDeskView } from "@/components/desk/dense";
import { sectorNouns, type SectorNouns } from "@/components/console/sectorNouns";
import { recordColumnHeader } from "@/components/desk/record-header";
import { consoleSectorFor } from "@/config/console-sector";
import { plural } from "@/i18n/format";
import { getPageContext } from "@/server/context";
import { deskQueue } from "@/server/usecases";
import { openDeskClientAction } from "@/app/desk/actions";

export const dynamic = "force-dynamic";

/**
 * The cross-client queue: every item at the clients this officer is named
 * for, ordered by deadline. A row names the client, the kind of work and the
 * deal, never a party: the names are in the client's console, one step on.
 */
export default async function DeskQueue() {
  const page = await getPageContext("desk");
  if (page === null) return null;
  const view = await deskQueue(page.ctx);
  const t = await getTranslations("desk");
  const ct = await getTranslations("console");
  /*
   * Stale review (11 December 2026): each item's record in its client's sector
   * words (sectorNouns `title`, as the desk's client console reads it): a
   * dealer's sale by its goods, a provider's engagement by its title. Before,
   * every record read as a deal, "{community}, unit {unit}", so the invoice
   * reference and the service id were shown as a unit.
   */
  const nounsByClient = new Map<string, SectorNouns>();
  for (const entry of view.items) {
    if (nounsByClient.has(entry.clientOrgId)) continue;
    nounsByClient.set(
      entry.clientOrgId,
      await sectorNouns({
        sector: consoleSectorFor(entry.clientPackId, entry.clientOrgId),
        base: "/desk/console",
      }),
    );
  }
  const dealOf = ({ clientOrgId, item }: (typeof view.items)[number]) => {
    const nouns = nounsByClient.get(clientOrgId);
    const ref =
      item.dealId === null
        ? null
        : { dealId: item.dealId, community: item.community, unit: item.unit };
    return nouns === undefined ? t("client.noDeal") : nouns.title(ref);
  };
  const open = (
    { clientOrgId, clientName, item }: (typeof view.items)[number],
    variant: "secondary" | "quiet",
  ) => {
    const what = t(`kind.${item.kind}`);
    return (
      <ActionButton
        action={openDeskClientAction.bind(
          null,
          clientOrgId,
          /* Desk pass: a match review returns to this queue (config/return-paths.ts, checked again by core safeDeskConsolePath on the way in). */
          deskConsoleHref(item, "/desk/queue"),
        )}
        label={t("queue.open")}
        pendingLabel={t("home.openingConsole")}
        variant={variant}
        ariaLabel={t("queue.openAbout", { what, client: clientName })}
        icon={<ArrowRight aria-hidden size={20} strokeWidth={1.75} />}
        testId="open-item"
      />
    );
  };
  /* The dense table (brief 6.7): the same items in the same order, one row each. Still no party names: those are one step on, in the client's console. */
  const rows: ConsoleRow[] = view.items.map((entry) => {
    const what = t(`kind.${entry.item.kind}`);
    const deal = dealOf(entry);
    return {
      id: `${entry.clientOrgId}:${entry.item.id}`,
      cells: {
        client: {
          node: <span className="font-medium">{entry.clientName}</span>,
          sort: entry.clientName,
        },
        what: { node: what, sort: what },
        deal: { node: deal, sort: deal },
        deadline: {
          node: <DeskDeadline t={t} deadline={entry.item.deadline} />,
          sort: deadlineSort(entry.item.deadline),
        },
        open: { node: open(entry, "quiet") },
      },
    };
  });
  const listView = await deskViewFor(page.ctx);
  return (
    <DenseModeProvider
      initialView={listView}
      saveView={saveDeskView}
    >
      <div className="flex flex-col gap-16">
        <DenseHeader
          title={t("queue.title")}
          subtitle={t("queue.subtitle", plural(view.items.length))}
          toggleLabel={ct("dense.toggle")}
          saveFailed={ct("dense.notSaved")}
        />
        <p className="max-w-reading text-body text-ink-2">{t("queue.body")}</p>
        {view.clientsNamed === 0 ? (
          <EmptyState
            illustration={<OverlapIllustration sector="lagoon" />}
            message={t("queue.closed")}
          />
        ) : view.items.length === 0 ? (
          <EmptyState
            illustration={<OverlapIllustration sector="lagoon" />}
            message={t("queue.empty")}
          />
        ) : (
          <DenseSwitch
            view={listView}
            table={
              <ConsoleTable
                testId="desk-queue-table"
                words={tableWords(ct, t("queue.tableCaption"))}
                columns={[
                  { id: "client", header: t("queue.columns.client") },
                  { id: "what", header: t("queue.columns.what") },
                  {
                    id: "deal",
                    /* Copy pass (11 December 2026): the clients' own word for the record ("Deal", "Sale", "Engagement"), each sector once. */
                    header: recordColumnHeader(
                      [...nounsByClient.values()].map((nouns) => nouns.record),
                      t("queue.columns.deal"),
                    ),
                  },
                  { id: "deadline", header: t("queue.columns.deadline") },
                  {
                    id: "open",
                    header: t("queue.columns.open"),
                    sortable: false,
                  },
                ]}
                rows={rows}
              />
            }
            cards={
              <ul className="flex flex-col gap-6" data-testid="desk-queue">
                {view.items.map(({ clientOrgId, clientName, clientPackId, item }) => {
                  const what = t(`kind.${item.kind}`);
                  return (
                    <li
                      key={`${clientOrgId}:${item.id}`}
                      data-client={clientName}
                      data-kind={item.kind}
                      data-deadline-kind={item.deadline.kind}
                    >
                      <OpenedRowCard
                        openKey={`${clientOrgId}:${item.id}`}
                        className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <p className="text-caption text-ink-2">
                            {clientName}
                          </p>
                          <p className="text-label text-ink">{what}</p>
                          <p className="text-caption font-normal text-ink-2">
                            {dealOf({ clientOrgId, clientName, clientPackId, item })}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end">
                          <DeskDeadline t={t} deadline={item.deadline} />
                          <OpensRecord>
                            {open({ clientOrgId, clientName, clientPackId, item }, "secondary")}
                          </OpensRecord>
                        </div>
                      </OpenedRowCard>
                    </li>
                  );
                })}
              </ul>
            }
          />
        )}
        {view.clientsAssisted > 0 ? (
          <div className="max-w-reading">
            <Note
              icon={<Users size={20} strokeWidth={1.75} />}
              testId="assisted-count"
            >
              {t("queue.assisted", plural(view.clientsAssisted))}
            </Note>
          </div>
        ) : null}
      </div>
    </DenseModeProvider>
  );
}
