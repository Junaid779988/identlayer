import { IndexCard, PageHeader, StatusPill } from "@identlayer/ui";
import { CreditCard } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/account/ActionButton";
import type { AccountErrorWords } from "@/components/account/AccountForm";
import { OfficerForm } from "@/components/console/OfficerForm";
import { FileFacts, FileSection } from "@/components/files/parts";
import { NotificationsForm } from "@/components/workspace/SettingsForms";
import { formatAmount, formatDate, plural } from "@/i18n/format";
import { getPageContext } from "@/server/context";
import {
  developerBilling,
  developerSettings,
  developerTeam,
  workspaceSettings,
} from "@/server/usecases";
import { InvitationList } from "@/components/workspace/InvitationList";
import {
  cancelDeveloperCheckoutAction,
  inviteDeveloperMemberAction,
  openDeveloperPortalAction,
  resendDeveloperInvitationAction,
  withdrawDeveloperInvitationAction,
  startDeveloperCheckoutAction,
  updateDeveloperNotificationsAction,
} from "./actions";

export default async function DeveloperSettingsPage() {
  const page = await getPageContext("developer");
  if (page === null) return null;
  const settings = await developerSettings(page.ctx);
  const team = await developerTeam(page.ctx);
  const prefs = await workspaceSettings(page.ctx);
  const billing = team.canBill ? await developerBilling(page.ctx) : null;
  const t = await getTranslations("developer");
  const c = await getTranslations("common");
  const errors: AccountErrorWords = {
    invalid_input: t("settings.errors.invalid_input"),
    not_permitted: t("settings.errors.not_permitted"),
    not_found: t("settings.errors.not_found"),
    blocked: t("settings.errors.blocked"),
    conflict: t("settings.errors.conflict"),
    not_configured: t("settings.errors.not_configured"),
    error: t("settings.errors.error"),
  };
  const others = team.members.filter((member) => !member.isYou);
  const price = billing === null ? null : formatAmount(billing.monthlyPriceAed);

  return (
    <div className="flex flex-col gap-16">
      <PageHeader
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
      />
      <div className="grid gap-16 lg:grid-cols-12 lg:gap-6">
        <div className="flex min-w-0 flex-col gap-16 lg:col-span-8">
          <FileSection id="organisation" title={t("settings.organisation")}>
            <IndexCard>
              <FileFacts
                items={[
                  [t("settings.name"), settings.organisation],
                  [t("settings.type"), t("settings.typeValue")],
                  [
                    t("settings.yourName"),
                    settings.you.name ?? t("settings.nameNotOnRecord"),
                  ],
                  [
                    t("settings.yourRole"),
                    t(`settings.role.${settings.you.role}`),
                  ],
                ]}
              />
            </IndexCard>
          </FileSection>

          <FileSection
            id="people"
            title={t("settings.people")}
            description={t(
              "settings.peopleDescription",
              plural(team.members.length),
            )}
          >
            {others.length === 0 ? (
              <p className="text-body text-ink-2">
                {t("settings.peopleEmpty")}
              </p>
            ) : (
              <ul className="flex flex-col" data-testid="developer-people">
                {others.map((member) => (
                  <li
                    key={member.membershipId}
                    className="flex items-center justify-between gap-4 border-t border-line py-4 last:border-b"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="truncate text-body text-ink">
                        {member.name ?? t("settings.nameNotOnRecord")}
                      </span>
                      <span className="text-caption text-ink-2">
                        {t("settings.joined", {
                          date: formatDate(member.joinedAt),
                        })}
                      </span>
                    </span>
                    <span className="shrink-0 text-label text-ink-2">
                      {t(`settings.role.${member.role}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {team.canInvite ? (
              <div
                className="flex flex-col gap-4 rounded-index border border-line bg-canvas p-6 md:p-7"
                data-testid="developer-invite"
              >
                <h3 className="text-label text-ink">
                  {t("settings.inviteTitle")}
                </h3>
                <OfficerForm
                  testId="developer-invite-form"
                  action={inviteDeveloperMemberAction}
                  submit={t("settings.inviteSubmit")}
                  submitting={t("settings.inviteSubmitting")}
                  done={t("settings.inviteDone")}
                  errors={errors}
                  buttonVariant="secondary"
                  fields={[
                    {
                      kind: "text",
                      name: "email",
                      label: t("settings.inviteEmail"),
                      hint: t("settings.inviteEmailHint"),
                      required: t("settings.inviteEmailRequired"),
                      maxLength: 254,
                    },
                    {
                      kind: "radio",
                      name: "role",
                      label: t("settings.inviteRole"),
                      defaultValue: "viewer",
                      options: [
                        {
                          value: "viewer",
                          label: t("settings.role.viewer"),
                          hint: t("settings.roleHint.viewer"),
                        },
                        /* Only the owner appoints admins (memberships policies; maySendInvitation in core). */
                        ...(settings.you.role === "owner"
                          ? [
                              {
                                value: "admin",
                                label: t("settings.role.admin"),
                                hint: t("settings.roleHint.admin"),
                              },
                            ]
                          : []),
                      ],
                    },
                  ]}
                />
                <InvitationList
                  invitations={team.invitations}
                  withdraw={(id) =>
                    withdrawDeveloperInvitationAction.bind(null, id)
                  }
                  resend={(id) =>
                    resendDeveloperInvitationAction.bind(null, id)
                  }
                  mayResend={(invitation) =>
                    settings.you.role === "owner" || invitation.role !== "admin"
                  }
                  words={{
                    title: t("settings.invitationsTitle"),
                    line: (invitation) =>
                      t("settings.invitation", {
                        role: t(
                          `settings.role.${invitation.role === "agent" ? "viewer" : invitation.role}`,
                        ),
                        date: formatDate(invitation.sentAt),
                      }),
                    when: (invitation) =>
                      invitation.closedAt !== null
                        ? t("settings.invitationClosed", {
                            date: formatDate(invitation.closedAt),
                          })
                        : t("settings.invitationUntil", {
                            date: formatDate(invitation.expiresAt),
                          }),
                    state: {
                      pending: t("settings.invitationState.pending"),
                      accepted: t("settings.invitationState.accepted"),
                      withdrawn: t("settings.invitationState.withdrawn"),
                      expired: t("settings.invitationState.expired"),
                    },
                    withdraw: t("settings.withdraw"),
                    withdrawing: t("settings.withdrawing"),
                    withdrawn: t("settings.withdrawn"),
                    errors: {
                      ...errors,
                      conflict: t("settings.withdrawConflict"),
                    },
                    resend: t("settings.resend"),
                    resendDescription: t("settings.resendDescription"),
                    resendEmail: t("settings.resendEmail"),
                    resendEmailRequired: t("settings.resendEmailRequired"),
                    resendSubmit: t("settings.resendSubmit"),
                    resending: t("settings.resending"),
                    resent: t("settings.resent"),
                    resendErrors: {
                      ...errors,
                      conflict: t("settings.withdrawConflict"),
                      invalid_input: t("settings.resendWrongEmail"),
                    },
                  }}
                />
              </div>
            ) : null}
          </FileSection>

          <FileSection
            id="notifications"
            title={t("settings.notificationsTitle")}
            description={t("settings.notificationsDescription")}
          >
            <NotificationsForm
              kinds={prefs.notificationKinds}
              initial={prefs.notifications}
              canManage={prefs.canManage}
              action={updateDeveloperNotificationsAction}
              words={{
                save: t("settings.notificationsSave"),
                saving: t("settings.notificationsSaving"),
                saved: t("settings.notificationsSaved"),
                errors,
                items: {
                  developerFileShared: {
                    label: t("settings.notification.developerFileShared"),
                    hint: t("settings.notification.developerFileSharedHint"),
                  },
                },
              }}
            />
          </FileSection>

          {billing !== null ? (
            <FileSection
              id="billing"
              title={t("settings.billingTitle")}
              description={t("settings.billingDescription")}
            >
              <IndexCard
                tab={t("settings.billingPlan")}
                sector="cobalt"
                className="flex flex-col gap-6"
                data-testid="developer-billing"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex flex-col gap-1">
                    <p className="text-card text-ink">
                      {t("settings.billingPlan")}
                    </p>
                    <p className="font-mono text-body text-ink-2 tabular-nums">
                      {price === null
                        ? c("money.notSet")
                        : t("settings.perMonth", {
                            price: c("money.aed", { amount: price }),
                          })}
                    </p>
                  </div>
                  {billing.subscription !== null ? (
                    <StatusPill
                      status={billing.subscription.live ? "cleared" : "hold"}
                      label={
                        billing.subscription.live
                          ? t("settings.billingLive")
                          : t("settings.billingNotLive")
                      }
                    />
                  ) : (
                    <StatusPill
                      status="progress"
                      label={t("settings.billingNone")}
                    />
                  )}
                </div>
                {billing.subscription !== null ? (
                  <FileFacts
                    items={[
                      [
                        t("settings.billingSeats"),
                        <span key="seats" className="font-mono tabular-nums">
                          {billing.subscription.seatsBought === null
                            ? String(billing.subscription.seatsTaken)
                            : t("settings.billingSeatsOf", {
                                taken: String(billing.subscription.seatsTaken),
                                bought: String(
                                  billing.subscription.seatsBought,
                                ),
                              })}
                        </span>,
                      ],
                      [
                        t("settings.billingPeriodEnd"),
                        billing.subscription.periodEnd === null
                          ? t("settings.notGiven")
                          : formatDate(billing.subscription.periodEnd),
                      ],
                    ]}
                  />
                ) : null}
                {billing.gateway !== "stripe" ? (
                  <p
                    className="text-body text-ink-2"
                    data-testid="developer-billing-closed"
                  >
                    {t("settings.billingClosed")}
                  </p>
                ) : null}
                {billing.pendingCheckout !== null ? (
                  <div
                    className="flex flex-col gap-3"
                    data-testid="developer-pending-checkout"
                  >
                    <StatusPill
                      size="sm"
                      status="progress"
                      label={t("settings.pendingCheckout.label")}
                      className="self-start"
                    />
                    <p className="text-body text-ink-2">
                      {t("settings.pendingCheckout.body", {
                        date: formatDate(billing.pendingCheckout.openedAt),
                      })}
                    </p>
                    <div>
                      <ActionButton
                        action={cancelDeveloperCheckoutAction}
                        label={t("settings.pendingCheckout.cancel")}
                        working={t("settings.pendingCheckout.cancelling")}
                        done={t("settings.pendingCheckout.cancelled")}
                        errors={errors}
                        variant="secondary"
                        testId="developer-cancel-checkout"
                      />
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-4">
                  {billing.subscription === null ||
                  !billing.subscription.live ? (
                    <ActionButton
                      action={startDeveloperCheckoutAction}
                      label={t("settings.billingCheckout")}
                      working={t("settings.billingCheckingOut")}
                      errors={errors}
                      variant="secondary"
                      testId="developer-checkout"
                    />
                  ) : null}
                  {billing.portalOpen ? (
                    <ActionButton
                      action={openDeveloperPortalAction}
                      label={t("settings.billingPortal")}
                      working={t("settings.billingOpening")}
                      errors={errors}
                      variant="quiet"
                      icon={
                        <CreditCard aria-hidden size={20} strokeWidth={1.75} />
                      }
                      testId="developer-portal"
                    />
                  ) : null}
                </div>
                {billing.invoices.length > 0 ? (
                  <ul
                    className="flex flex-col"
                    data-testid="developer-invoices"
                  >
                    {billing.invoices.map((invoice) => (
                      <li
                        key={invoice.id}
                        className="flex items-center justify-between gap-4 border-t border-line py-3 text-label"
                      >
                        <span>{formatDate(invoice.issuedOn)}</span>
                        <span className="font-mono tabular-nums">
                          {formatAmount(invoice.amountAed) === null
                            ? c("money.notSet")
                            : c("money.aed", {
                                amount: formatAmount(invoice.amountAed) ?? "",
                              })}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </IndexCard>
            </FileSection>
          ) : null}
        </div>
        <aside
          className="flex flex-col gap-3 self-start rounded-index border border-line bg-canvas p-7 lg:col-span-4"
          aria-labelledby="how-title"
        >
          <h2 id="how-title" className="text-card text-ink">
            {t("settings.howTitle")}
          </h2>
          <p className="text-body text-ink-2">{t("settings.how")}</p>
        </aside>
      </div>
    </div>
  );
}
