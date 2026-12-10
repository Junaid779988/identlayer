import {
  EmptyState,
  FilesIllustration,
  Link,
  RowCard,
  SummaryCard,
} from "@identlayer/ui";
import { CircleSlash } from "lucide-react";
import { getTranslations } from "next-intl/server";
import NextLink from "next/link";
import { Note } from "@/components/account/parts";
import {
  dealTitle,
  listName,
  Section,
  type CommonT,
  type ConsoleT,
} from "@/components/console/parts";
import {
  ConsoleTable,
  DenseHeader,
  DenseModeProvider,
  type ConsoleRow,
} from "@/components/console/DenseMode";
import { deadlineSort, tableWords, DenseSwitch } from "@/components/console/dense";
import { deskViewFor, saveDeskView } from "@/components/desk/dense";
import {
  ActivityList,
  DeskDeadline,
  deskConsoleHref,
  targetWords,
  type DeskT,
} from "@/components/desk/parts";
import { formatDate, formatDateTime, plural } from "@/i18n/format";
import { getPageContext } from "@/server/context";
import { deskClientInSession } from "@/server/desk-session";
import { deskConsole, type QueueItem } from "@/server/usecases";
import {
  Banner,
  ConsoleUnavailable,
  consoleGate,
} from "@/app/desk/console/parts";

export const dynamic = "force-dynamic";

/** What the item is, in the console's own words. This page is the client's console, open to its named officer only. */
function what(t: ConsoleT, item: QueueItem): string {
  const party = item.partyName ?? t("item.unknownParty");
  switch (item.kind) {
    case "match_review":
      return t(
        item.band === "strong"
          ? "item.match_review_strong"
          : "item.match_review",
        { party, list: listName(t, item.list) },
      );
    case "report":
      return t(
        item.reportStatus === "ready"
          ? "item.report_ready"
          : "item.report_draft",
        { type: item.reportType },
      );
    case "decision_needed":
      return t(item.onHold ? "item.decision_on_hold" : "item.decision_needed", {
        party,
        rating: t(`rating.${item.rating}`),
      });
    case "identity_failed":
      return t("item.identity_failed", { party });
  }
}

function openLink(ct: ConsoleT, item: QueueItem) {
  return (
    <Link asChild className="text-label">
      <NextLink href={deskConsoleHref(item)}>
        {item.kind === "report" || item.kind === "identity_failed"
          ? ct("action.open")
          : ct("action.review")}
        <span className="sr-only">
          {ct("action.about", { what: what(ct, item) })}
        </span>
      </NextLink>
    </Link>
  );
}

/** The dense table of the same queue (brief 6.7): one row each, in the same order, sortable. */
function ConsoleQueueTable({
  t,
  ct,
  c,
  items,
}: {
  t: DeskT;
  ct: ConsoleT;
  c: CommonT;
  items: readonly QueueItem[];
}) {
  const rows: ConsoleRow[] = items.map((item) => {
    const deal = dealTitle(
      ct,
      c,
      item.dealId === null
        ? null
        : { dealId: item.dealId, community: item.community, unit: item.unit },
    );
    const said = what(ct, item);
    return {
      id: item.id,
      cells: {
        deal: { node: <span className="font-medium">{deal}</span>, sort: deal },
        what: { node: said, sort: said },
        deadline: {
          node: <DeskDeadline t={t} deadline={item.deadline} />,
          sort: deadlineSort(item.deadline),
        },
        since: { node: formatDate(item.since), sort: item.since },
        open: { node: openLink(ct, item) },
      },
    };
  });
  return (
    <ConsoleTable
      testId="console-queue-table"
      words={tableWords(ct, ct("dense.queue.caption"))}
      columns={[
        { id: "deal", header: ct("dense.queue.deal") },
        { id: "what", header: ct("dense.queue.what") },
        { id: "deadline", header: ct("dense.queue.deadline") },
        { id: "since", header: ct("dense.queue.since"), mono: true },
        { id: "open", header: ct("dense.queue.open"), sortable: false },
      ]}
      rows={rows}
    />
  );
}

function ConsoleQueue({
  t,
  ct,
  c,
  items,
}: {
  t: DeskT;
  ct: ConsoleT;
  c: CommonT;
  items: readonly QueueItem[];
}) {
  return (
    <ul className="flex flex-col gap-3" data-testid="console-queue">
      {items.map((item) => (
        <li key={item.id}>
          <RowCard
            interactive
            className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6"
            data-kind={item.kind}
            data-deadline-kind={item.deadline.kind}
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-label text-ink">
                {dealTitle(
                  ct,
                  c,
                  item.dealId === null
                    ? null
                    : {
                        dealId: item.dealId,
                        community: item.community,
                        unit: item.unit,
                      },
                )}
              </p>
              <p className="text-body break-words text-ink-2">
                {what(ct, item)}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-start gap-4 md:justify-end">
              <DeskDeadline t={t} deadline={item.deadline} />
              {openLink(ct, item)}
            </div>
          </RowCard>
        </li>
      ))}
    </ul>
  );
}

export default async function DeskConsoleHome() {
  const page = await getPageContext("desk", await deskClientInSession());
  if (page === null) return null;
  const t = await getTranslations("desk");
  const gate = await consoleGate(page.ctx);
  if (gate.state !== "open")
    return <ConsoleUnavailable t={t} state={gate.state} />;
  const view = await deskConsole(page.ctx);
  const ct = await getTranslations("console");
  const c = await getTranslations("common");
  const target = targetWords(t, view.service.target);

  const listView = await deskViewFor(page.ctx);
  return (
    <DenseModeProvider
      initialView={listView}
      saveView={saveDeskView}
    >
      <div className="flex flex-col gap-12" data-testid="desk-console">
        <div className="flex flex-col gap-6">
          <Banner t={t} client={view.client} />
          <DenseHeader
            title={t("console.title", { name: view.client.name })}
            subtitle={t("console.subtitle")}
            toggleLabel={ct("dense.toggle")}
            saveFailed={ct("dense.notSaved")}
          />
          {view.officerApproved ? null : (
            <Note
              icon={<CircleSlash size={20} strokeWidth={1.75} />}
              tone="hold"
              testId="console-approval"
            >
              {t("console.approvalClosed")}
            </Note>
          )}
        </div>

        {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
        <div
          className="grid gap-6 md:grid-cols-12"
          data-testid="console-service"
        >
          <SummaryCard
            className="md:col-span-6"
            tone="lagoon"
            label={t("console.summaryOpen")}
            figure={plural(view.service.open).n}
            note={`${t("console.summaryOpenNote", plural(view.service.urgent))}. ${view.service.lastActivityAt === null ? t("console.noActivity") : t("console.lastActivity", { when: formatDateTime(view.service.lastActivityAt) })}.`}
          />
          <SummaryCard
            className="md:col-span-3"
            tone={view.service.overdue > 0 ? "declined" : "cleared"}
            label={t("console.summaryOverdue")}
            figure={plural(view.service.overdue).n}
            note={t(
              "console.summaryOverdueNote",
              plural(view.service.notConfirmed),
            )}
          />
          <SummaryCard
            className="md:col-span-3"
            tone={target.tone}
            label={t("console.summaryTarget")}
            data-testid="console-target"
            data-state={view.service.target.state}
          >
            <p className="text-card">{target.value}</p>
            {target.note === null ? null : (
              <p className="text-label font-normal">{target.note}</p>
            )}
          </SummaryCard>
        </div>

        <div className="grid gap-12 lg:grid-cols-12 lg:gap-6">
          <Section
            id="queue"
            title={t("console.queueTitle")}
            description={t("console.queueBody")}
            className="min-w-0 lg:col-span-8"
          >
            {view.queue.length === 0 ? (
              <EmptyState
                illustration={<FilesIllustration />}
                message={t("console.queueEmpty")}
              />
            ) : (
              <DenseSwitch
                view={listView}
                cards={<ConsoleQueue t={t} ct={ct} c={c} items={view.queue} />}
                table={
                  <ConsoleQueueTable t={t} ct={ct} c={c} items={view.queue} />
                }
              />
            )}
          </Section>
          <Section
            id="activity"
            title={t("client.activityTitle")}
            description={t("client.activityBody")}
            className="min-w-0 lg:col-span-4"
          >
            <ActivityList
              t={t}
              activity={view.activity}
              empty={t("client.activityEmpty")}
            />
            <Link asChild className="text-label">
              <NextLink
                href={`/desk/clients/${encodeURIComponent(view.client.orgId)}#notes-title`}
              >
                {t("console.notesLink")}
              </NextLink>
            </Link>
          </Section>
        </div>
      </div>
    </DenseModeProvider>
  );
}
