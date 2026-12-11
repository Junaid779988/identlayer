import {
  CONSOLE_QUEUE_VIEWS,
  consoleGreeting,
  reportsReady,
  type ConsoleQueueView,
} from "@identlayer/core";
import {
  Button,
  EmptyState,
  FilesIllustration,
  Link,
  RowCard,
  SummaryCard,
} from "@identlayer/ui";
import { CircleSlash, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import NextLink from "next/link";
import { Note } from "@/components/account/parts";
import {
  FilterLinks,
  listName,
  Section,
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
  WaitingList,
  WaitingTable,
} from "@/components/console/WaitingOnClient";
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
  deskConsoleSector,
} from "@/app/desk/console/parts";
import { sectorNouns, type SectorNouns } from "@/components/console/sectorNouns";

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
    case "reassessment_needed":
      return t("item.reassessment_needed", {
        party,
        rating: t(`rating.${item.rating}`),
      });
  }
}

/** The record an item is on, for the client's sector nouns (a deal, a sale or an engagement; desk pass). */
const recordOf = (item: QueueItem) =>
  item.dealId === null
    ? null
    : { dealId: item.dealId, community: item.community, unit: item.unit };

function openLink(ct: ConsoleT, item: QueueItem) {
  return (
    <Link asChild className="text-label">
      <NextLink href={deskConsoleHref(item, '/desk/console')}>
        {item.kind === "report" || item.kind === "identity_failed" || item.kind === "reassessment_needed"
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
  nouns,
  items,
}: {
  t: DeskT;
  ct: ConsoleT;
  nouns: SectorNouns;
  items: readonly QueueItem[];
}) {
  const rows: ConsoleRow[] = items.map((item) => {
    const deal = nouns.title(recordOf(item));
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
        { id: "deal", header: nouns.record },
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
  nouns,
  items,
}: {
  t: DeskT;
  ct: ConsoleT;
  nouns: SectorNouns;
  items: readonly QueueItem[];
}) {
  return (
    <ul className="flex flex-col gap-6" data-testid="console-queue">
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
                {nouns.title(recordOf(item))}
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

type View = "all" | ConsoleQueueView;

export default async function DeskConsoleHome({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const page = await getPageContext("desk", await deskClientInSession());
  if (page === null) return null;
  const t = await getTranslations("desk");
  const gate = await consoleGate(page.ctx);
  if (gate.state !== "open")
    return <ConsoleUnavailable t={t} state={gate.state} />;
  /* The client's sector, read once the gate is open (config/desk-console-sector.ts, desk pass): the queue names each record in its nouns, and "New deal" is a brokerage's only. */
  const sector = await deskConsoleSector(page.ctx, "/desk/console");
  const nouns = await sectorNouns({ sector, base: "/desk/console" });
  const home = await deskConsole(page.ctx);
  const ct = await getTranslations("console");
  const c = await getTranslations("common");
  const target = targetWords(t, home.service.target);
  /* Parity with the console home (brief 7.1): the greeting by the Dubai clock, to the desk officer reading, and "Reports ready" counted the same way (core consoleGreeting and reportsReady). */
  const greeting = consoleGreeting(page.ctx.now, page.user.displayName);
  const reports = reportsReady(home.queue);

  const listView = await deskViewFor(page.ctx);
  /* The console home's views (brief 7.1), with the console's definitions and words (consoleHomeForOfficer). */
  const asked = (await searchParams).view;
  const view: View = (CONSOLE_QUEUE_VIEWS as readonly string[]).includes(
    String(asked),
  )
    ? (asked as ConsoleQueueView)
    : "all";
  const items: Record<Exclude<View, "waiting_on_client">, QueueItem[]> = {
    all: home.queue,
    today: home.today,
    this_week: home.thisWeek,
  };
  const count = (value: View) =>
    value === "waiting_on_client"
      ? home.waitingOnClient.length
      : items[value].length;
  const href = (value: View) =>
    value === "all"
      ? "/desk/console#queue"
      : `/desk/console?view=${value}#queue`;
  return (
    <DenseModeProvider
      initialView={listView}
      saveView={saveDeskView}
    >
      <div className="flex flex-col gap-16" data-testid="desk-console">
        <div className="flex flex-col gap-6">
          <Banner t={t} client={home.client} />
          <DenseHeader
            title={
              greeting.name === null
                ? ct(`home.greetingPlain.${greeting.part}`)
                : ct(`home.greeting.${greeting.part}`, { name: greeting.name })
            }
            /* Brief 7.1: "Four things need you today", the console home's shared words and count (the Today view's, as on the console home). The client's name is in the banner above, "You are working in <client>" (brief 6.5: a one-line subtitle). */
            subtitle={ct("home.subtitle", plural(home.today.length))}
            action={
              /* Brief 5: our managed officer creates deals for the client. Brief 7.1 and 6.5: the header's primary action. The wizard is a property deal's: a dealer or provider client gets none (268). */
              sector.kind !== "brokerage" ? undefined : <Button asChild data-testid="header-new-deal">
                <NextLink href="/desk/console/deals/new">
                  <Plus
                    aria-hidden
                    size={20}
                    strokeWidth={1.75}
                    className="shrink-0"
                  />
                  {t("console.newDeal")}
                </NextLink>
              </Button>
            }
            toggleLabel={ct("dense.toggle")}
            saveFailed={ct("dense.notSaved")}
          />
          {home.officerApproved ? null : (
            <Note
              icon={<CircleSlash size={20} strokeWidth={1.75} />}
              tone="hold"
              testId="console-approval"
            >
              {t("console.approvalClosed")}
            </Note>
          )}
        </div>

        {/* 6 + 3 + 3 of twelve columns (brief 6.5): open items, overdue, and "Reports ready" as on the console home (brief 7.1). The service target sits with the activity. */}
        <div
          className="grid gap-6 md:grid-cols-12"
          data-testid="console-service"
        >
          <SummaryCard
            className="md:col-span-6"
            tone="lagoon"
            label={t("console.summaryOpen")}
            figure={plural(home.service.open).n}
            note={`${t("console.summaryOpenNote", plural(home.service.urgent))}. ${home.service.lastActivityAt === null ? t("console.noActivity") : t("console.lastActivity", { when: formatDateTime(home.service.lastActivityAt) })}.`}
          />
          <SummaryCard
            className="md:col-span-3"
            tone={home.service.overdue > 0 ? "declined" : "cleared"}
            label={t("console.summaryOverdue")}
            figure={plural(home.service.overdue).n}
            note={t(
              "console.summaryOverdueNote",
              plural(home.service.notConfirmed),
            )}
          />
          <SummaryCard
            className="md:col-span-3"
            tone="lagoon"
            label={ct("home.summary.reports")}
            figure={plural(reports.ready).n}
            note={ct("home.summary.reportsDrafts", plural(reports.drafts))}
            data-testid="summary-reports"
            data-ready={reports.ready}
            data-drafts={reports.drafts}
          />
        </div>

        <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
          <Section
            id="queue"
            title={t("console.queueTitle")}
            description={
              view === "all"
                ? t("console.queueBody")
                : view === "waiting_on_client"
                  ? nouns.waiting.definition
                  : ct(`home.views.${view}.definition`)
            }
            className="min-w-0 lg:col-span-8"
          >
            <FilterLinks
              label={ct("home.views.label")}
              items={(["all", ...CONSOLE_QUEUE_VIEWS] as const).map(
                (value) => ({
                  href: href(value),
                  label: ct(`home.views.${value}.label`),
                  count: count(value),
                  current: view === value,
                }),
              )}
            />
            <div data-testid="home-view" data-view={view}>
              {view === "waiting_on_client" ? (
                home.waitingOnClient.length === 0 ? (
                  <EmptyState
                    illustration={<FilesIllustration />}
                    message={nouns.waiting.empty}
                  />
                ) : (
                  <DenseSwitch
                    view={listView}
                    cards={
                      <WaitingList
                        t={ct}
                        c={c}
                        items={home.waitingOnClient}
                        base="/desk/console"
                        nouns={nouns}
                      />
                    }
                    table={
                      <WaitingTable
                        t={ct}
                        c={c}
                        items={home.waitingOnClient}
                        base="/desk/console"
                        nouns={nouns}
                      />
                    }
                  />
                )
              ) : items[view].length === 0 ? (
                <EmptyState
                  illustration={<FilesIllustration />}
                  message={
                    view === "all"
                      ? t("console.queueEmpty")
                      : ct(`home.views.${view}.empty`)
                  }
                />
              ) : (
                <DenseSwitch
                  view={listView}
                  cards={
                    <ConsoleQueue t={t} ct={ct} nouns={nouns} items={items[view]} />
                  }
                  table={
                    <ConsoleQueueTable
                      t={t}
                      ct={ct}
                      nouns={nouns}
                      items={items[view]}
                    />
                  }
                />
              )}
            </div>
          </Section>
          <Section
            id="activity"
            title={t("client.activityTitle")}
            description={t("client.activityBody")}
            className="min-w-0 lg:col-span-4"
          >
            <SummaryCard
              tone={target.tone}
              label={t("console.summaryTarget")}
              data-testid="console-target"
              data-state={home.service.target.state}
            >
              <p className="text-card">{target.value}</p>
              {target.note === null ? null : (
                <p className="text-label font-normal">{target.note}</p>
              )}
            </SummaryCard>
            <ActivityList
              t={t}
              activity={home.activity}
              empty={t("client.activityEmpty")}
            />
            <Link asChild className="text-label">
              <NextLink
                href={`/desk/clients/${encodeURIComponent(home.client.orgId)}#notes-title`}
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
