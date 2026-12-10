import { IndexCard, PageHeader, RowCard } from "@identlayer/ui";
import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { formatDate, plural } from "@/i18n/format";
import { getPageContext } from "@/server/context";
import {
  ASSIGNABLE_ROLES,
  secondFactorResetsForOwner,
  teamForOrg,
  type SecondFactorResetView,
} from "@/server/usecases";
import { OfficerForm } from "@/components/console/OfficerForm";
import {
  FormDisclosure,
  formErrors,
  ReadOnlyNote,
  Section,
} from "@/components/workspace/parts";
import { InvitationList } from "@/components/workspace/InvitationList";
import {
  approveSecondFactorResetAction,
  changeRoleAction,
  inviteMemberAction,
  resendInvitationAction,
  withdrawInvitationAction,
} from "./actions";

export default async function TeamPage() {
  const page = await getPageContext("workspace");
  if (page === null) return null;
  const team = await teamForOrg(page.ctx);
  /* Only an owner sees and approves second factor resets. */
  const resets: SecondFactorResetView[] =
    page.user.role === "owner"
      ? (await secondFactorResetsForOwner(page.ctx)).requests
      : [];
  const t = await getTranslations("workspace");
  const errors = formErrors(t);
  /* Only the owner appoints admins (memberships policies; maySendInvitation in core): an admin is offered agent and viewer. */
  const isOwner = page.user.role === "owner";
  const roleOptions = ASSIGNABLE_ROLES.filter(
    (role) => isOwner || role !== "admin",
  ).map((role) => ({
    value: role,
    label: t(`team.role.${role}`),
  }));

  return (
    <div className="flex flex-col gap-16">
      <PageHeader
        title={t("team.title")}
        subtitle={t("team.subtitle", plural(team.members.length))}
      />
      {!team.canManage ? (
        <ReadOnlyNote>{t("team.readOnly")}</ReadOnlyNote>
      ) : null}

      <Section
        id="officer"
        title={t("team.officerTitle")}
        description={t("team.officerDescription")}
      >
        {team.officers.length === 0 ? (
          <p className="max-w-reading text-body text-ink-2">
            {t("team.officerNone")}
          </p>
        ) : (
          <ul
            className="grid gap-6 md:grid-cols-2"
            data-testid="named-officers"
          >
            {team.officers.map((officer, index) => (
              <li key={`${officer.kind}-${index}`} className="min-w-0">
                <IndexCard
                  tab={t(`team.officerKind.${officer.kind}`)}
                  sector="lagoon"
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck
                      aria-hidden
                      size={24}
                      strokeWidth={1.75}
                      className="shrink-0 text-lagoon-700"
                    />
                    <span className="text-card text-ink">
                      {officer.name ?? t("team.unnamed")}
                    </span>
                  </div>
                  <p className="text-label font-normal text-ink-2">
                    {officer.approvedAt !== null
                      ? t("team.approvedOn", {
                          date: formatDate(officer.approvedAt),
                        })
                      : t("team.approvalPending")}
                  </p>
                  {officer.outsourced ? (
                    <p className="text-label font-normal text-ink-2">
                      {t("team.outsourced")}
                    </p>
                  ) : null}
                </IndexCard>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="members" title={t("team.membersTitle")}>
        <ul className="flex flex-col gap-3" data-testid="members">
          {team.members.map((member) => {
            const name = member.name ?? t("team.unnamed");
            return (
              <li key={member.membershipId}>
                <RowCard
                  className="flex flex-col gap-1"
                  data-testid="member"
                  data-role={member.role}
                >
                  <span className="text-body font-medium text-ink">
                    {name}
                    {member.isYou ? (
                      <span className="ms-2 text-label font-normal text-ink-2">
                        ({t("team.you")})
                      </span>
                    ) : null}
                  </span>
                  <span className="text-label font-normal text-ink-2">
                    {t(`team.role.${member.role}`)} ·{" "}
                    {t("team.joined", { date: formatDate(member.joinedAt) })}
                  </span>
                  {member.roleChangeable ? (
                    <FormDisclosure
                      label={t("team.changeRoleFor", { name })}
                      plain
                      className="mt-3"
                    >
                      <OfficerForm
                        testId={`change-role-${member.membershipId}`}
                        action={changeRoleAction.bind(
                          null,
                          member.membershipId,
                        )}
                        fields={[
                          {
                            kind: "select",
                            name: "role",
                            label: t("team.roleLabel", { name }),
                            placeholder: t(`team.role.${member.role}`),
                            options: roleOptions,
                            required: t("team.changeRole"),
                          },
                        ]}
                        submit={t("team.changeRole")}
                        submitting={t("team.changingRole")}
                        done={t("team.roleChanged")}
                        errors={errors}
                        buttonVariant="secondary"
                      />
                    </FormDisclosure>
                  ) : null}
                </RowCard>
              </li>
            );
          })}
        </ul>
      </Section>

      {resets.length > 0 ? (
        <Section
          id="second-factor-resets"
          title={t("team.resets.title")}
          description={t("team.resets.description")}
        >
          <ul
            className="flex flex-col gap-3"
            data-testid="second-factor-resets"
          >
            {resets.map((request) => {
              const name = request.name ?? t("team.unnamed");
              return (
                <li key={request.membershipId}>
                  <RowCard
                    className="flex flex-col gap-3"
                    data-testid="second-factor-reset"
                  >
                    <div className="flex flex-col gap-1">
                      <span className="text-body font-medium text-ink">
                        {name}
                      </span>
                      <span className="text-label font-normal text-ink-2">
                        {t("team.resets.requested", {
                          role: t(`team.role.${request.role}`),
                          date: formatDate(request.requestedAt),
                        })}
                      </span>
                    </div>
                    {request.mayApprove ? (
                      <OfficerForm
                        testId={`approve-reset-${request.membershipId}`}
                        action={approveSecondFactorResetAction.bind(
                          null,
                          request.membershipId,
                        )}
                        fields={[]}
                        submit={t("team.resets.approve")}
                        submitting={t("team.resets.approving")}
                        done={t("team.resets.approved")}
                        errors={{
                          ...errors,
                          not_configured: t(
                            "team.resets.errors.not_configured",
                          ),
                        }}
                        buttonVariant="secondary"
                      />
                    ) : (
                      <p className="text-label font-normal text-ink-2">
                        {request.approvableHere
                          ? t("team.resets.ownRequest")
                          : t("team.resets.notHere")}
                      </p>
                    )}
                  </RowCard>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {team.canManage ? (
        <Section
          id="invite"
          title={t("team.inviteTitle")}
          description={t("team.inviteDescription")}
        >
          <OfficerForm
            testId="invite"
            action={inviteMemberAction}
            fields={[
              {
                kind: "text",
                name: "email",
                label: t("team.email"),
                required: t("team.emailRequired"),
                maxLength: 254,
              },
              {
                kind: "radio",
                name: "role",
                label: t("team.inviteRole"),
                defaultValue: "agent",
                options: roleOptions,
              },
            ]}
            submit={t("team.invite")}
            submitting={t("team.inviting")}
            done={t("team.invited")}
            errors={errors}
          />
          <InvitationList
            invitations={team.invitations}
            withdraw={(id) => withdrawInvitationAction.bind(null, id)}
            resend={(id) => resendInvitationAction.bind(null, id)}
            mayResend={(invitation) => isOwner || invitation.role !== "admin"}
            words={{
              title: t("team.invitationsTitle"),
              line: (invitation) =>
                t("team.invitation", {
                  role: t(`team.role.${invitation.role}`),
                  date: formatDate(invitation.sentAt),
                }),
              when: (invitation) =>
                invitation.closedAt !== null
                  ? t("team.invitationClosed", {
                      date: formatDate(invitation.closedAt),
                    })
                  : t("team.invitationUntil", {
                      date: formatDate(invitation.expiresAt),
                    }),
              state: {
                pending: t("team.invitationState.pending"),
                accepted: t("team.invitationState.accepted"),
                withdrawn: t("team.invitationState.withdrawn"),
                expired: t("team.invitationState.expired"),
              },
              withdraw: t("team.withdraw"),
              withdrawing: t("team.withdrawing"),
              withdrawn: t("team.withdrawn"),
              errors: { ...errors, conflict: t("team.withdrawConflict") },
              resend: t("team.resend"),
              resendDescription: t("team.resendDescription"),
              resendEmail: t("team.resendEmail"),
              resendEmailRequired: t("team.resendEmailRequired"),
              resendSubmit: t("team.resendSubmit"),
              resending: t("team.resending"),
              resent: t("team.resent"),
              resendErrors: {
                ...errors,
                conflict: t("team.withdrawConflict"),
                invalid_input: t("team.resendWrongEmail"),
              },
            }}
          />
        </Section>
      ) : null}
    </div>
  );
}
