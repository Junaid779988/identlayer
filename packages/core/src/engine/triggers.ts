// evaluateTriggers: which threshold reports a deal's payments call for.
// It reads the pack's trigger conditions as data. It never raises a
// suspicion report: those come only from an officer's recorded decision.

import type { DealScope, PaymentMethod, ReportTrigger, SectorPack } from '../sectors/types'
import { checkCountryList, onCountryList } from './countries'
import { assertBuilt } from './guard'
import type { DealInput, EngineGap, FiredTrigger, PaymentInput, TriggerContext, TriggerEvaluation } from './types'

function toFils(amountAed: number): number {
  return Math.round(amountAed * 100)
}

export function formatAed(amountAed: number): string {
  const [whole = '0', fraction] = amountAed.toFixed(2).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction === '00' ? `AED ${grouped}` : `AED ${grouped}.${fraction}`
}

const METHOD_PHRASE: Record<PaymentMethod, string> = {
  bank_transfer: 'by bank transfer',
  cheque: 'by cheque',
  cash: 'in cash',
  virtual_asset: 'in a virtual asset',
  mortgage: 'by mortgage',
  other: 'by another method',
}

function packGaps(pack: SectorPack, openQuestions: number[]): EngineGap[] {
  const gaps: EngineGap[] = []
  for (const number of openQuestions) {
    const gap = pack.gaps.find((candidate) => candidate.openQuestion === number)
    gaps.push({
      code: `open_question_${number}`,
      text: gap ? gap.text : `See open question ${number}.`,
      openQuestion: number,
    })
  }
  return gaps
}

interface ScopeResult {
  inScope: boolean
  gaps: EngineGap[]
}

function checkScope(deal: DealInput, scope: DealScope): ScopeResult {
  if (!scope.dealTypes.includes(deal.type)) return { inScope: false, gaps: [] }
  if (deal.tenure === 'unknown') {
    return {
      inScope: scope.tenures.includes(scope.unknownTenureTreatedAs),
      gaps: [
        {
          code: 'tenure_unknown',
          text: `The tenure of this property is not recorded, so it is treated as ${scope.unknownTenureTreatedAs}. Record the tenure to confirm whether the report applies.`,
        },
      ],
    }
  }
  return { inScope: scope.tenures.includes(deal.tenure), gaps: [] }
}

function fire(
  trigger: ReportTrigger,
  pack: SectorPack,
  paymentIds: string[],
  explanation: string,
  extraGaps: EngineGap[],
): FiredTrigger {
  return {
    triggerId: trigger.id,
    reportType: trigger.reportType,
    paymentIds,
    decisionIds: [],
    deadline: trigger.deadline,
    dueOn: null,
    deadlineConfirmed: trigger.deadline !== null && trigger.source.kind === 'guidance',
    explanation,
    gaps: [...extraGaps, ...packGaps(pack, trigger.openQuestions)],
    source: trigger.source,
  }
}

/**
 * Evaluates the pack's engine triggers against one deal and its payments.
 *
 * Cash is "linked" in the narrowest way the wording supports: every cash
 * payment on this deal is added up, with no time window (open question 3).
 * A deal with unknown tenure is treated as the pack says and carries a gap.
 */
export function evaluateTriggers(
  deal: DealInput,
  payments: PaymentInput[],
  pack: SectorPack,
  context: TriggerContext = {},
): TriggerEvaluation {
  assertBuilt(pack)
  const fired: FiredTrigger[] = []
  const gaps: EngineGap[] = []

  // Only this deal's payments count. A payment passed twice counts once.
  const seenIds = new Set<string>()
  const repeated = new Set<string>()
  const own: PaymentInput[] = []
  for (const payment of payments) {
    if (payment.dealId !== deal.id) continue
    if (seenIds.has(payment.id)) {
      repeated.add(payment.id)
      continue
    }
    seenIds.add(payment.id)
    own.push(payment)
  }
  if (repeated.size > 0) {
    gaps.push({
      code: 'payment_repeated',
      text: `${repeated.size === 1 ? 'One payment was' : `${repeated.size} payments were`} passed in more than once (${[...repeated].join(', ')}). Each is counted once.`,
    })
  }
  const unusable = own.filter((payment) => !Number.isFinite(payment.amountAed))
  if (unusable.length > 0) {
    gaps.push({
      code: 'payment_amount_invalid',
      text: `${unusable.length === 1 ? 'One payment has' : `${unusable.length} payments have`} no usable amount (${unusable.map((payment) => payment.id).join(', ')}), so the cash total may be too low. Correct the amount.`,
    })
  }

  for (const trigger of pack.triggers) {
    if (trigger.raisedBy !== 'engine') continue
    const condition = trigger.condition

    switch (condition.kind) {
      case 'cash_total_at_least': {
        const scope = checkScope(deal, condition.scope)
        if (!scope.inScope) break
        const cash = own.filter(
          (payment) => payment.method === 'cash' && Number.isFinite(payment.amountAed) && payment.amountAed > 0,
        )
        const totalFils = cash.reduce((sum, payment) => sum + toFils(payment.amountAed), 0)
        // A refund does not undo cash that was paid. The guidance speaks of
        // cash paid and says nothing of netting, so negative amounts are left
        // out of the total and the officer is told.
        const refunds = own.filter(
          (payment) => payment.method === 'cash' && Number.isFinite(payment.amountAed) && payment.amountAed < 0,
        )
        if (refunds.length > 0) {
          gaps.push({
            code: 'cash_refund_not_netted',
            text: `${refunds.length === 1 ? 'One cash payment has' : `${refunds.length} cash payments have`} a negative amount (${refunds.map((payment) => payment.id).join(', ')}). Refunds are not taken off the cash total: the guidance counts cash paid and says nothing about netting.`,
          })
        }
        if (totalFils >= toFils(condition.thresholdAed)) {
          const count = cash.length === 1 ? 'one cash payment' : `${cash.length} cash payments`
          fired.push(
            fire(
              trigger,
              pack,
              cash.map((payment) => payment.id),
              `Cash paid on this deal comes to ${formatAed(totalFils / 100)} across ${count}, which is ${formatAed(condition.thresholdAed)} or more. The guidance does not define how payments are linked, so every cash payment on the deal is added up, with no time window. Cash on other deals is not counted.`,
              scope.gaps,
            ),
          )
        } else if (
          totalFils > 0 &&
          (deal.priceAed === undefined ||
            !Number.isFinite(deal.priceAed) ||
            toFils(deal.priceAed) >= toFils(condition.thresholdAed))
        ) {
          // Under the other reading of "the amount" the report would be due
          // unless the deal is known to be worth less than the threshold.
          gaps.push(...scope.gaps, {
            code: 'cash_amount_reading',
            text: `Cash on this deal comes to ${formatAed(totalFils / 100)}, below ${formatAed(condition.thresholdAed)}, so the cash report does not fire. The guidance says "the amount" without saying whether it means the cash or the price. This reading takes it as the cash. The officer should confirm.`,
            openQuestion: 26,
          })
        }
        break
      }
      case 'payment_method': {
        const scope = checkScope(deal, condition.scope)
        if (!scope.inScope) break
        const matching = own.filter((payment) => payment.method === condition.method)
        if (matching.length > 0) {
          fired.push(
            fire(
              trigger,
              pack,
              matching.map((payment) => payment.id),
              `${matching.length === 1 ? 'One payment is' : `${matching.length} payments are`} made ${METHOD_PHRASE[condition.method]}. Any amount counts: there is no minimum.`,
              scope.gaps,
            ),
          )
        }
        break
      }
      case 'virtual_asset_conversion': {
        const scope = checkScope(deal, condition.scope)
        if (!scope.inScope) break
        const matching = own.filter(
          (payment) =>
            payment.virtualAssetConversion !== undefined &&
            payment.virtualAssetConversion !== 'none' &&
            condition.directions.includes(payment.virtualAssetConversion),
        )
        if (matching.length > 0) {
          const from = matching.some((payment) => payment.virtualAssetConversion === 'from_virtual_asset')
          const to = matching.some((payment) => payment.virtualAssetConversion === 'to_virtual_asset')
          const direction = from && to ? 'from and to' : from ? 'from' : 'to'
          fired.push(
            fire(
              trigger,
              pack,
              matching.map((payment) => payment.id),
              `Funds on this deal were converted ${direction} a virtual asset. Any amount counts: there is no minimum.`,
              scope.gaps,
            ),
          )
        }
        break
      }
      case 'high_risk_country_link': {
        const list = context.highRiskCountries
        const checked = checkCountryList(list, 'the high-risk country report could not be checked')
        if (!checked.usable || !list) {
          if (!checked.usable) gaps.push(checked.gap)
          break
        }
        const countries = checked.countries
        const matchingPayments = own.filter((payment) => onCountryList(payment.originCountry, countries))
        const matchingParties = (context.parties ?? []).filter(
          (party) =>
            onCountryList(party.residenceCountry, countries) ||
            onCountryList(party.nationalityCountry, countries) ||
            onCountryList(party.incorporationCountry, countries),
        )
        if (matchingPayments.length > 0 || matchingParties.length > 0) {
          const parts: string[] = []
          if (matchingPayments.length > 0) {
            parts.push(`${matchingPayments.length === 1 ? 'one payment comes' : `${matchingPayments.length} payments come`} from a listed country`)
          }
          if (matchingParties.length > 0) {
            parts.push(`${matchingParties.length === 1 ? 'one party is' : `${matchingParties.length} parties are`} linked to a listed country`)
          }
          const joined = parts.join(' and ')
          const hold = pack.reportTypes.find((report) => report.code === trigger.reportType)?.holdAfterReporting
          fired.push(
            fire(
              trigger,
              pack,
              matchingPayments.map((payment) => payment.id),
              `${joined.charAt(0).toUpperCase()}${joined.slice(1)}, on the high-risk country list from ${list.sourceName} dated ${list.asOf}. The guidance gives no filing deadline.${hold ? ` ${hold.text}` : ''}`,
              matchingPayments.length === 0
                ? [
                    {
                      code: 'high_risk_country_party_link_only',
                      text: 'The only link to a listed country is a party, not a payment. The guidance does not say whether that makes the transaction "related to" a high-risk country. The officer should confirm.',
                      openQuestion: 28,
                    },
                  ]
                : [],
            ),
          )
        }
        break
      }
      case 'payment_total_at_least': {
        // A threshold on payments by method and by the kind of counterparty,
        // with no property behind it (the report of dealers in precious
        // metals and stones). The parties passed in the context are the
        // counterparties on the deal. When a party has no kind recorded it may
        // be of the kind the rule names, so the rule is still evaluated and a
        // fired result says the kind is unknown. Only when every party has a
        // kind, and none matches, does the rule not apply.
        const parties = context.parties ?? []
        const kinds = parties.flatMap((party) => (party.kind ? [party.kind] : []))
        const unknownKinds = parties.length === 0 ? 1 : parties.length - kinds.length
        const kindMatches = kinds.some((kind) => condition.counterpartyKinds.includes(kind))
        if (!kindMatches && unknownKinds === 0) break
        const counted = own.filter(
          (payment) => condition.methods.includes(payment.method) && Number.isFinite(payment.amountAed) && payment.amountAed > 0,
        )
        const thresholdFils = toFils(condition.thresholdAed)
        const reaching =
          condition.aggregation === 'single_transaction'
            ? counted.filter((payment) => toFils(payment.amountAed) >= thresholdFils)
            : counted
        const totalFils = reaching.reduce((sum, payment) => sum + toFils(payment.amountAed), 0)
        if (reaching.length === 0 || totalFils < thresholdFils) {
          // A cheque or another method may be a cash equivalent, such as a
          // cashier's cheque, or a transfer the rule counts. The sources do not
          // say whether those count for the report (open question 41), so the
          // officer is told when they would bring the total to the threshold.
          const uncertain = own.filter(
            (payment) =>
              (payment.method === 'cheque' || payment.method === 'other') &&
              !condition.methods.includes(payment.method) &&
              Number.isFinite(payment.amountAed) &&
              payment.amountAed > 0,
          )
          const countedFils = counted.reduce((sum, payment) => sum + toFils(payment.amountAed), 0)
          const uncertainFils = uncertain.reduce((sum, payment) => sum + toFils(payment.amountAed), 0)
          if (uncertain.length > 0 && countedFils < thresholdFils && countedFils + uncertainFils >= thresholdFils) {
            gaps.push({
              code: 'payment_method_not_counted',
              text: `Payments by cheque or another method on this deal (${uncertain.map((payment) => payment.id).join(', ')}) are not counted for ${trigger.id}. With them the total would be ${formatAed((countedFils + uncertainFils) / 100)}, which is ${formatAed(condition.thresholdAed)} or more. If any is a cash equivalent, such as a cashier's cheque, or a transfer the rule counts, the report may be due. The officer should check.`,
              openQuestion: 41,
            })
          }
          break
        }
        const methods = condition.methods.map((method) => METHOD_PHRASE[method]).join(' or ')
        const count = reaching.length === 1 ? 'one payment' : `${reaching.length} payments`
        const extra: EngineGap[] = []
        if (!kindMatches) {
          extra.push({
            code: 'counterparty_kind_unknown',
            text:
              kinds.length === 0
                ? `No counterparty on this deal has its kind recorded (individual, company or legal arrangement), so the rule ${trigger.id} was applied without that test. Record the counterparty to confirm whether the report is due.`
                : `${unknownKinds === 1 ? 'One counterparty' : `${unknownKinds} counterparties`} on this deal ${unknownKinds === 1 ? 'has' : 'have'} no kind recorded (individual, company or legal arrangement) and may be of the kind the rule ${trigger.id} names, so the rule was applied. Record the counterparty to confirm whether the report is due.`,
          })
        }
        const refunds = own.filter(
          (payment) => condition.methods.includes(payment.method) && Number.isFinite(payment.amountAed) && payment.amountAed < 0,
        )
        if (refunds.length > 0) {
          extra.push({
            code: 'payment_refund_not_netted',
            text: `${refunds.length === 1 ? 'One payment has' : `${refunds.length} payments have`} a negative amount (${refunds.map((payment) => payment.id).join(', ')}). Refunds are not taken off the total: the sources count what was paid and say nothing about netting.`,
          })
        }
        fired.push(
          fire(
            trigger,
            pack,
            reaching.map((payment) => payment.id),
            condition.aggregation === 'single_transaction'
              ? `${count.charAt(0).toUpperCase()}${count.slice(1)} made ${methods} on this deal ${reaching.length === 1 ? 'is' : 'are each'} ${formatAed(condition.thresholdAed)} or more.`
              : `Payments made ${methods} on this deal come to ${formatAed(totalFils / 100)} across ${count}, which is ${formatAed(condition.thresholdAed)} or more. Every such payment on the deal is added up, with no time window. Payments on other deals are not counted.`,
            extra,
          ),
        )
        break
      }
      case 'sanctions_match_decision':
      case 'officer_flagged_suspicion':
        // Never fired from deal data. See requiredReports().
        break
    }
  }

  return { fired, gaps }
}
