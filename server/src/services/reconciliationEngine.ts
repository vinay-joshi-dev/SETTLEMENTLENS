import mongoose from 'mongoose';
import { BankTransaction, IBankTransaction } from '../models/BankTransaction';
import {
  Discrepancy,
  DiscrepancySeverity,
  DiscrepancyType,
} from '../models/Discrepancy';
import { GatewayTransaction, IGatewayTransaction } from '../models/GatewayTransaction';
import { IOrder, Order, RecordReconciliationStatus } from '../models/Order';
import {
  IMatchEvidence,
  MatchMethod,
  MatchStatus,
  ReconciliationMatch,
} from '../models/ReconciliationMatch';
import { ReconciliationRun } from '../models/ReconciliationRun';
import { Refund } from '../models/Refund';
import { Settlement, SettlementStatus } from '../models/Settlement';
import { IWorkspace, Workspace } from '../models/Workspace';
import { addDaysUtc, daysBetween } from '../utils/date';
import { applyBasisPoints, computeRatePercent, formatPaiseToInr } from '../utils/money';

interface DiscrepancyDraft {
  fingerprint: string;
  type: DiscrepancyType;
  severity: DiscrepancySeverity;
  relatedOrderId?: string;
  orderRefId?: mongoose.Types.ObjectId;
  gatewayTxRefId?: mongoose.Types.ObjectId;
  bankTxRefId?: mongoose.Types.ObjectId;
  refundRefId?: mongoose.Types.ObjectId;
  expectedAmountPaise: number;
  actualAmountPaise: number;
  differencePaise: number;
  transactionDate: Date;
  source: string;
  explanation: string;
}

interface MatchDraft {
  orderRefId?: mongoose.Types.ObjectId;
  gatewayTxRefId?: mongoose.Types.ObjectId;
  bankTxRefId?: mongoose.Types.ObjectId;
  refundRefId?: mongoose.Types.ObjectId;
  orderId?: string;
  gatewayPaymentId?: string;
  utr?: string;
  matchStatus: MatchStatus;
  matchMethod: MatchMethod;
  confidenceScore: number;
  explanation: string;
  evidence: IMatchEvidence[];
}

interface SettlementDraft {
  orderId?: string;
  gatewayPaymentId?: string;
  settlementReference?: string;
  gatewayName: string;
  grossAmountPaise: number;
  gatewayFeePaise: number;
  taxDeductionPaise: number;
  expectedSettlementPaise: number;
  actualBankCreditPaise: number;
  variancePaise: number;
  transactionDate: Date;
  expectedSettlementDate: Date;
  actualSettlementDate?: Date;
  delayDays: number;
  status: SettlementStatus;
  orderRefId?: mongoose.Types.ObjectId;
  gatewayTxRefId?: mongoose.Types.ObjectId;
  bankTxRefId?: mongoose.Types.ObjectId;
}

function normStr(val?: string): string {
  return (val ?? '').trim().toUpperCase();
}

/**
 * Computes token overlap similarity (0-1) between two strings.
 */
export function computeTextSimilarity(a: string, b: string): number {
  const tokensA = new Set(
    a
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2)
  );
  const tokensB = new Set(
    b
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2)
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : overlap / union;
}

function severityFromDifference(diffPaise: number, fallback: DiscrepancySeverity = 'medium'): DiscrepancySeverity {
  const abs = Math.abs(diffPaise);
  if (abs >= 500000) return 'critical'; // >= ₹5,000
  if (abs >= 100000) return 'high'; // >= ₹1,000
  if (abs >= 10000) return 'medium'; // >= ₹100
  return fallback;
}

export async function runReconciliationEngine(
  workspaceId: mongoose.Types.ObjectId,
  triggeredBy: mongoose.Types.ObjectId,
  options?: { idempotencyKey?: string; referenceDate?: Date }
): Promise<{
  runId: mongoose.Types.ObjectId;
  summary: {
    totalOrders: number;
    totalGateway: number;
    totalBank: number;
    totalRefunds: number;
    matchedCount: number;
    probableMatchCount: number;
    unmatchedCount: number;
    needsReviewCount: number;
    discrepancyCount: number;
    reconciliationRate: number;
  };
}> {
  const workspace: IWorkspace | null = await Workspace.findById(workspaceId);
  if (!workspace) {
    throw new Error('Workspace not found');
  }

  const settings = workspace.settings;
  const referenceNow = options?.referenceDate ?? new Date();

  const run = await ReconciliationRun.create({
    workspaceId,
    triggeredBy,
    status: 'running',
    idempotencyKey: options?.idempotencyKey,
    configSnapshot: {
      amountTolerancePaise: settings.amountTolerancePaise,
      dateWindowDays: settings.dateWindowDays,
      expectedSettlementDays: settings.expectedSettlementDays,
      expectedGatewayFeeBps: settings.expectedGatewayFeeBps,
      gstOnFeeBps: settings.gstOnFeeBps,
      fuzzyMatchThreshold: settings.fuzzyMatchThreshold,
    },
    startedAt: new Date(),
  });

  try {
    const [orders, gatewayTxs, bankTxs, refunds, manualMatches] = await Promise.all([
      Order.find({ workspaceId }).sort({ orderDate: 1 }),
      GatewayTransaction.find({ workspaceId }).sort({ transactionDate: 1 }),
      BankTransaction.find({ workspaceId }).sort({ valueDate: 1 }),
      Refund.find({ workspaceId }).sort({ refundDate: 1 }),
      ReconciliationMatch.find({ workspaceId, isManual: true }),
    ]);

    const assignedOrderIds = new Set<string>();
    const assignedGatewayIds = new Set<string>();
    const assignedBankIds = new Set<string>();
    const assignedRefundIds = new Set<string>();

    // Preserve manual match assignments first
    for (const mm of manualMatches) {
      if (mm.orderRefId) assignedOrderIds.add(String(mm.orderRefId));
      if (mm.gatewayTxRefId) assignedGatewayIds.add(String(mm.gatewayTxRefId));
      if (mm.bankTxRefId) assignedBankIds.add(String(mm.bankTxRefId));
      if (mm.refundRefId) assignedRefundIds.add(String(mm.refundRefId));
    }

    const matchDrafts: MatchDraft[] = [];
    const discrepancyDrafts: DiscrepancyDraft[] = [];
    const settlementDrafts: SettlementDraft[] = [];

    const orderStatusMap = new Map<string, RecordReconciliationStatus>();
    const gatewayStatusMap = new Map<string, RecordReconciliationStatus>();
    const bankStatusMap = new Map<string, RecordReconciliationStatus>();
    const refundStatusMap = new Map<string, RecordReconciliationStatus>();

    // Helper maps
    const orderByOrderId = new Map<string, IOrder[]>();
    for (const ord of orders) {
      const key = normStr(ord.orderId);
      const arr = orderByOrderId.get(key) ?? [];
      arr.push(ord);
      orderByOrderId.set(key, arr);
    }

    const gatewayByOrderId = new Map<string, IGatewayTransaction[]>();
    const gatewayByPaymentId = new Map<string, IGatewayTransaction[]>();
    for (const gw of gatewayTxs) {
      const pKey = normStr(gw.gatewayPaymentId);
      const pArr = gatewayByPaymentId.get(pKey) ?? [];
      pArr.push(gw);
      gatewayByPaymentId.set(pKey, pArr);

      if (gw.orderId) {
        const oKey = normStr(gw.orderId);
        const oArr = gatewayByOrderId.get(oKey) ?? [];
        oArr.push(gw);
        gatewayByOrderId.set(oKey, oArr);
      }
    }

    const bankByRef = new Map<string, IBankTransaction[]>();
    for (const bk of bankTxs) {
      for (const candidate of [bk.utr, bk.bankReference]) {
        const key = normStr(candidate);
        if (!key) continue;
        const arr = bankByRef.get(key) ?? [];
        if (!arr.some((x) => String(x._id) === String(bk._id))) {
          arr.push(bk);
          bankByRef.set(key, arr);
        }
      }
    }

    // ------------------------------------------------------------------
    // 0. DUPLICATE DETECTION
    // ------------------------------------------------------------------
    for (const [paymentId, list] of gatewayByPaymentId.entries()) {
      if (list.length > 1) {
        for (let i = 1; i < list.length; i += 1) {
          const dup = list[i];
          discrepancyDrafts.push({
            fingerprint: `dup_gw_pid:${paymentId}:${String(dup._id)}`,
            type: 'duplicate_transaction',
            severity: severityFromDifference(dup.grossAmountPaise, 'high'),
            relatedOrderId: dup.orderId,
            gatewayTxRefId: dup._id,
            expectedAmountPaise: 0,
            actualAmountPaise: dup.grossAmountPaise,
            differencePaise: dup.grossAmountPaise,
            transactionDate: dup.transactionDate,
            source: 'gateway',
            explanation: `Duplicate gateway payment ID "${dup.gatewayPaymentId}" detected (${list.length} records).`,
          });
          gatewayStatusMap.set(String(dup._id), 'needs_review');
        }
      }
    }

    for (const [oKey, list] of gatewayByOrderId.entries()) {
      const captured = list.filter((g) => g.status.toLowerCase() === 'captured');
      if (captured.length > 1) {
        for (let i = 1; i < captured.length; i += 1) {
          const dup = captured[i];
          const alreadyFlagged = discrepancyDrafts.some(
            (d) => d.type === 'duplicate_transaction' && String(d.gatewayTxRefId) === String(dup._id)
          );
          if (!alreadyFlagged) {
            discrepancyDrafts.push({
              fingerprint: `dup_gw_order:${oKey}:${String(dup._id)}`,
              type: 'duplicate_transaction',
              severity: severityFromDifference(dup.grossAmountPaise, 'high'),
              relatedOrderId: dup.orderId,
              gatewayTxRefId: dup._id,
              expectedAmountPaise: 0,
              actualAmountPaise: dup.grossAmountPaise,
              differencePaise: dup.grossAmountPaise,
              transactionDate: dup.transactionDate,
              source: 'gateway',
              explanation: `Multiple captured gateway payments (${captured.length}) found for Order "${dup.orderId}".`,
            });
            gatewayStatusMap.set(String(dup._id), 'needs_review');
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // 1. ORDER <-> GATEWAY MATCHING PIPELINE
    // ------------------------------------------------------------------
    const matchedOrderToGateway = new Map<string, IGatewayTransaction>();

    // Pass 1A: Exact Order ID reference
    for (const ord of orders) {
      const ordKey = String(ord._id);
      if (assignedOrderIds.has(ordKey)) continue;
      if (ord.status.toLowerCase() === 'cancelled') {
        orderStatusMap.set(ordKey, 'unreconciled');
        continue;
      }

      const candidates = (gatewayByOrderId.get(normStr(ord.orderId)) ?? []).filter(
        (g) => !assignedGatewayIds.has(String(g._id)) && g.status.toLowerCase() !== 'failed'
      );

      if (candidates.length > 0) {
        // Prefer exact amount match first
        const exactAmt = candidates.find((g) => g.grossAmountPaise === ord.netOrderAmountPaise);
        const gw = exactAmt ?? candidates[0];
        const gwKey = String(gw._id);

        assignedOrderIds.add(ordKey);
        assignedGatewayIds.add(gwKey);
        matchedOrderToGateway.set(ordKey, gw);

        const diff = gw.grossAmountPaise - ord.netOrderAmountPaise;
        const absDiff = Math.abs(diff);
        const dayDiff = Math.abs(daysBetween(ord.orderDate, gw.transactionDate));

        const evidence: IMatchEvidence[] = [
          { factor: 'order_id_exact', score: 65, detail: `Exact Order ID match (${ord.orderId})` },
        ];

        let matchStatus: MatchStatus = 'matched';
        let confidence = 100;
        let explanation = `Matched Order ${ord.orderId} to Gateway Payment ${gw.gatewayPaymentId} via exact Order ID`;

        if (absDiff === 0) {
          evidence.push({
            factor: 'amount_exact',
            score: 25,
            detail: `Exact amount ${formatPaiseToInr(ord.netOrderAmountPaise)}`,
          });
        } else if (absDiff <= settings.amountTolerancePaise) {
          evidence.push({
            factor: 'amount_within_tolerance',
            score: 20,
            detail: `Difference of ${formatPaiseToInr(absDiff)} within tolerance`,
          });
          confidence = 94;
        } else {
          evidence.push({
            factor: 'amount_mismatch',
            score: 5,
            detail: `Order ${formatPaiseToInr(ord.netOrderAmountPaise)} vs Gateway ${formatPaiseToInr(gw.grossAmountPaise)}`,
          });
          matchStatus = 'needs_review';
          confidence = 75;
          explanation += ` with amount mismatch of ${formatPaiseToInr(diff)}`;

          discrepancyDrafts.push({
            fingerprint: `amt_ord_gw:${ordKey}:${gwKey}`,
            type: 'amount_mismatch',
            severity: severityFromDifference(diff, 'high'),
            relatedOrderId: ord.orderId,
            orderRefId: ord._id,
            gatewayTxRefId: gw._id,
            expectedAmountPaise: ord.netOrderAmountPaise,
            actualAmountPaise: gw.grossAmountPaise,
            differencePaise: diff,
            transactionDate: ord.orderDate,
            source: 'order_vs_gateway',
            explanation: `Order ${ord.orderId} net amount (${formatPaiseToInr(ord.netOrderAmountPaise)}) does not match Gateway captured amount (${formatPaiseToInr(gw.grossAmountPaise)}).`,
          });
        }

        if (dayDiff <= settings.dateWindowDays) {
          evidence.push({
            factor: 'date_window',
            score: 10,
            detail: `${dayDiff} day(s) apart`,
          });
        } else {
          confidence = Math.max(60, confidence - 8);
        }

        orderStatusMap.set(ordKey, matchStatus);
        if (!gatewayStatusMap.has(gwKey)) {
          gatewayStatusMap.set(gwKey, matchStatus);
        }

        matchDrafts.push({
          orderRefId: ord._id,
          gatewayTxRefId: gw._id,
          orderId: ord.orderId,
          gatewayPaymentId: gw.gatewayPaymentId,
          utr: gw.utr,
          matchStatus,
          matchMethod: 'exact_reference',
          confidenceScore: confidence,
          explanation,
          evidence,
        });
      }
    }

    // Pass 1B: Exact Amount + Date Window & Fuzzy matching for remaining unassigned Orders
    for (const ord of orders) {
      const ordKey = String(ord._id);
      if (assignedOrderIds.has(ordKey)) continue;
      if (ord.status.toLowerCase() === 'cancelled') continue;

      let bestCandidate: {
        gw: IGatewayTransaction;
        score: number;
        method: MatchMethod;
        evidence: IMatchEvidence[];
      } | null = null;

      for (const gw of gatewayTxs) {
        const gwKey = String(gw._id);
        if (assignedGatewayIds.has(gwKey)) continue;
        if (gw.status.toLowerCase() === 'failed') continue;

        const dayDiff = Math.abs(daysBetween(ord.orderDate, gw.transactionDate));
        if (dayDiff > settings.dateWindowDays) continue;

        const amtDiff = Math.abs(gw.grossAmountPaise - ord.netOrderAmountPaise);
        const evidence: IMatchEvidence[] = [];
        let score = 0;

        if (amtDiff === 0) {
          score += 55;
          evidence.push({
            factor: 'amount_exact',
            score: 55,
            detail: `Exact amount ${formatPaiseToInr(ord.netOrderAmountPaise)}`,
          });
        } else if (amtDiff <= settings.amountTolerancePaise) {
          score += 45;
          evidence.push({
            factor: 'amount_tolerance',
            score: 45,
            detail: `Within tolerance (${formatPaiseToInr(amtDiff)})`,
          });
        }

        if (dayDiff === 0) {
          score += 25;
          evidence.push({ factor: 'same_day', score: 25, detail: 'Same transaction date' });
        } else {
          const datePts = Math.max(5, 25 - dayDiff * 4);
          score += datePts;
          evidence.push({ factor: 'date_proximity', score: datePts, detail: `${dayDiff} day(s) apart` });
        }

        const refSim = Math.max(
          computeTextSimilarity(ord.orderId, gw.orderId ?? ''),
          computeTextSimilarity(ord.orderId, gw.gatewayPaymentId),
          gw.orderId && normStr(gw.orderId).includes(normStr(ord.orderId)) ? 0.8 : 0
        );
        if (refSim > 0) {
          const refPts = Math.round(refSim * 20);
          score += refPts;
          evidence.push({
            factor: 'reference_similarity',
            score: refPts,
            detail: `Reference similarity ${(refSim * 100).toFixed(0)}%`,
          });
        }

        const method: MatchMethod = amtDiff === 0 && refSim === 0 ? 'exact_amount_date' : 'fuzzy';

        if (score >= settings.fuzzyMatchThreshold && (!bestCandidate || score > bestCandidate.score)) {
          bestCandidate = { gw, score: Math.min(90, score), method, evidence };
        }
      }

      if (bestCandidate) {
        const gw = bestCandidate.gw;
        const gwKey = String(gw._id);
        assignedOrderIds.add(ordKey);
        assignedGatewayIds.add(gwKey);
        matchedOrderToGateway.set(ordKey, gw);

        // Probable match only; never auto-confirm weak matches as 'matched'
        const status: MatchStatus = 'probable_match';
        orderStatusMap.set(ordKey, status);
        gatewayStatusMap.set(gwKey, status);

        matchDrafts.push({
          orderRefId: ord._id,
          gatewayTxRefId: gw._id,
          orderId: ord.orderId,
          gatewayPaymentId: gw.gatewayPaymentId,
          utr: gw.utr,
          matchStatus: status,
          matchMethod: bestCandidate.method,
          confidenceScore: bestCandidate.score,
          explanation: `Probable match between Order ${ord.orderId} and Gateway ${gw.gatewayPaymentId} (${bestCandidate.score}% confidence). Requires analyst confirmation.`,
          evidence: bestCandidate.evidence,
        });
      } else {
        orderStatusMap.set(ordKey, 'unmatched');
        matchDrafts.push({
          orderRefId: ord._id,
          orderId: ord.orderId,
          matchStatus: 'unmatched',
          matchMethod: 'none',
          confidenceScore: 0,
          explanation: `No matching payment gateway transaction found for Order ${ord.orderId}.`,
          evidence: [],
        });

        discrepancyDrafts.push({
          fingerprint: `missing_gw:${ordKey}`,
          type: 'missing_gateway_payment',
          severity: severityFromDifference(ord.netOrderAmountPaise, 'high'),
          relatedOrderId: ord.orderId,
          orderRefId: ord._id,
          expectedAmountPaise: ord.netOrderAmountPaise,
          actualAmountPaise: 0,
          differencePaise: -ord.netOrderAmountPaise,
          transactionDate: ord.orderDate,
          source: 'orders',
          explanation: `Order ${ord.orderId} (${formatPaiseToInr(ord.netOrderAmountPaise)}) has no corresponding captured payment in gateway reports.`,
        });
      }
    }

    // Check Gateway transactions with no matching Order
    for (const gw of gatewayTxs) {
      const gwKey = String(gw._id);
      if (assignedGatewayIds.has(gwKey)) continue;
      if (gw.status.toLowerCase() === 'failed') {
        gatewayStatusMap.set(gwKey, 'unreconciled');
        continue;
      }

      gatewayStatusMap.set(gwKey, 'unmatched');
      discrepancyDrafts.push({
        fingerprint: `unknown_gw:${gwKey}`,
        type: 'unknown_transaction',
        severity: severityFromDifference(gw.grossAmountPaise, 'medium'),
        relatedOrderId: gw.orderId,
        gatewayTxRefId: gw._id,
        expectedAmountPaise: 0,
        actualAmountPaise: gw.grossAmountPaise,
        differencePaise: gw.grossAmountPaise,
        transactionDate: gw.transactionDate,
        source: 'gateway',
        explanation: `Gateway payment ${gw.gatewayPaymentId} (${formatPaiseToInr(gw.grossAmountPaise)}) does not correspond to any known order record.`,
      });
    }

    // ------------------------------------------------------------------
    // 2. GATEWAY <-> BANK SETTLEMENT MATCHING & FEE/TIMING CHECKS
    // ------------------------------------------------------------------
    for (const gw of gatewayTxs) {
      if (gw.status.toLowerCase() === 'failed') continue;
      const gwKey = String(gw._id);

      // Check unexpected gateway fee against workspace rules
      const expectedFeePaise = applyBasisPoints(gw.grossAmountPaise, settings.expectedGatewayFeeBps);
      const expectedGstPaise = applyBasisPoints(expectedFeePaise, settings.gstOnFeeBps);
      const expectedTotalDeduction = expectedFeePaise + expectedGstPaise;
      const actualTotalDeduction = gw.gatewayFeePaise + gw.gstOnFeePaise;

      if (
        actualTotalDeduction > 0 &&
        actualTotalDeduction - expectedTotalDeduction > settings.amountTolerancePaise
      ) {
        const feeDiff = actualTotalDeduction - expectedTotalDeduction;
        discrepancyDrafts.push({
          fingerprint: `unexpected_fee:${gwKey}`,
          type: 'unexpected_gateway_fee',
          severity: severityFromDifference(feeDiff, 'medium'),
          relatedOrderId: gw.orderId,
          gatewayTxRefId: gw._id,
          expectedAmountPaise: expectedTotalDeduction,
          actualAmountPaise: actualTotalDeduction,
          differencePaise: feeDiff,
          transactionDate: gw.transactionDate,
          source: 'gateway',
          explanation: `Gateway fee + GST (${formatPaiseToInr(actualTotalDeduction)}) exceeded expected ${settings.expectedGatewayFeeBps / 100}% + ${settings.gstOnFeeBps / 100}% GST (${formatPaiseToInr(expectedTotalDeduction)}) by ${formatPaiseToInr(feeDiff)}.`,
        });
      }

      const expectedSettlementDate = addDaysUtc(gw.transactionDate, settings.expectedSettlementDays);

      // Find matching BankTransaction
      let matchedBank: IBankTransaction | undefined;
      let bankMethod: MatchMethod = 'exact_reference';
      let bankConfidence = 100;
      const bankEvidence: IMatchEvidence[] = [];

      // 2A. Exact UTR / BankReference match
      const utrKey = normStr(gw.utr);
      if (utrKey) {
        const candidates = (bankByRef.get(utrKey) ?? []).filter(
          (b) => !assignedBankIds.has(String(b._id)) && b.creditAmountPaise > 0
        );
        if (candidates.length > 0) {
          matchedBank = candidates[0];
          bankMethod = 'exact_reference';
          bankConfidence = 100;
          bankEvidence.push({
            factor: 'utr_exact',
            score: 70,
            detail: `Exact UTR match (${gw.utr})`,
          });
        }
      }

      // 2B. Description reference match (gatewayPaymentId or UTR inside narration)
      if (!matchedBank) {
        const pidNorm = normStr(gw.gatewayPaymentId);
        const ordNorm = normStr(gw.orderId);
        for (const bk of bankTxs) {
          if (assignedBankIds.has(String(bk._id)) || bk.creditAmountPaise <= 0) continue;
          const descNorm = normStr(bk.description);
          if ((utrKey && descNorm.includes(utrKey)) || (pidNorm && descNorm.includes(pidNorm))) {
            matchedBank = bk;
            bankMethod = 'fee_adjusted';
            bankConfidence = 92;
            bankEvidence.push({
              factor: 'narration_ref',
              score: 60,
              detail: `Bank narration references gateway/UTR identifier`,
            });
            break;
          }
          if (ordNorm && descNorm.includes(ordNorm)) {
            matchedBank = bk;
            bankMethod = 'fuzzy';
            bankConfidence = 82;
            bankEvidence.push({
              factor: 'narration_order_ref',
              score: 50,
              detail: `Bank narration contains Order ID ${gw.orderId}`,
            });
            break;
          }
        }
      }

      // 2C. Fee-adjusted amount + settlement window fuzzy match
      if (!matchedBank) {
        let bestBankScore = 0;
        let bestBk: IBankTransaction | undefined;
        let bestEvidence: IMatchEvidence[] = [];

        for (const bk of bankTxs) {
          if (assignedBankIds.has(String(bk._id)) || bk.creditAmountPaise <= 0) continue;
          const dayDelta = daysBetween(gw.transactionDate, bk.valueDate);
          if (dayDelta < 0 || dayDelta > settings.dateWindowDays + settings.expectedSettlementDays + 3) {
            continue;
          }

          const amtDiff = Math.abs(bk.creditAmountPaise - gw.netSettlementExpectedPaise);
          if (amtDiff > settings.amountTolerancePaise) continue;

          const ev: IMatchEvidence[] = [
            {
              factor: 'fee_adjusted_net_amount',
              score: 55,
              detail: `Bank credit matches fee-adjusted net settlement (${formatPaiseToInr(bk.creditAmountPaise)})`,
            },
          ];
          let score = 55;

          const expectedDelta = Math.abs(daysBetween(expectedSettlementDate, bk.valueDate));
          const dateScore = Math.max(10, 25 - expectedDelta * 5);
          score += dateScore;
          ev.push({
            factor: 'settlement_window',
            score: dateScore,
            detail: `Settled ${expectedDelta} day(s) from expected T+${settings.expectedSettlementDays}`,
          });

          const descSim = computeTextSimilarity(
            `${gw.gatewayName} settlement ${gw.orderId ?? ''}`,
            bk.description
          );
          if (descSim > 0) {
            const simPts = Math.round(descSim * 15);
            score += simPts;
            ev.push({
              factor: 'description_similarity',
              score: simPts,
              detail: `Narration similarity ${(descSim * 100).toFixed(0)}%`,
            });
          }

          if (score >= settings.fuzzyMatchThreshold && score > bestBankScore) {
            bestBankScore = Math.min(88, score);
            bestBk = bk;
            bestEvidence = ev;
          }
        }

        if (bestBk) {
          matchedBank = bestBk;
          bankMethod = 'fee_adjusted';
          bankConfidence = bestBankScore;
          bankEvidence.push(...bestEvidence);
        }
      }

      // Link settlement & bank discrepancies
      const existingOrderMatch = matchDrafts.find((m) => String(m.gatewayTxRefId) === gwKey);

      if (matchedBank) {
        const bkKey = String(matchedBank._id);
        assignedBankIds.add(bkKey);

        const actualCredit = matchedBank.creditAmountPaise;
        const expectedCredit = gw.netSettlementExpectedPaise;
        const variance = actualCredit - expectedCredit;
        const delayDays = daysBetween(expectedSettlementDate, matchedBank.valueDate);

        let settlementStatus: SettlementStatus = 'settled';
        let bankRecStatus: RecordReconciliationStatus =
          bankConfidence >= 90 ? 'matched' : 'probable_match';

        if (actualCredit < expectedCredit - settings.amountTolerancePaise) {
          settlementStatus = 'partially_settled';
          bankRecStatus = 'needs_review';
          discrepancyDrafts.push({
            fingerprint: `partial_settlement:${gwKey}:${bkKey}`,
            type: 'partial_settlement',
            severity: severityFromDifference(variance, 'high'),
            relatedOrderId: gw.orderId,
            gatewayTxRefId: gw._id,
            bankTxRefId: matchedBank._id,
            expectedAmountPaise: expectedCredit,
            actualAmountPaise: actualCredit,
            differencePaise: variance,
            transactionDate: matchedBank.valueDate,
            source: 'bank_vs_gateway',
            explanation: `Bank credited ${formatPaiseToInr(actualCredit)} against expected net settlement ${formatPaiseToInr(expectedCredit)} (shortfall of ${formatPaiseToInr(Math.abs(variance))}).`,
          });
        } else if (actualCredit > expectedCredit + settings.amountTolerancePaise) {
          settlementStatus = 'needs_review';
          bankRecStatus = 'needs_review';
          discrepancyDrafts.push({
            fingerprint: `over_settlement:${gwKey}:${bkKey}`,
            type: 'amount_mismatch',
            severity: severityFromDifference(variance, 'medium'),
            relatedOrderId: gw.orderId,
            gatewayTxRefId: gw._id,
            bankTxRefId: matchedBank._id,
            expectedAmountPaise: expectedCredit,
            actualAmountPaise: actualCredit,
            differencePaise: variance,
            transactionDate: matchedBank.valueDate,
            source: 'bank_vs_gateway',
            explanation: `Bank credited ${formatPaiseToInr(actualCredit)}, exceeding expected settlement ${formatPaiseToInr(expectedCredit)} by ${formatPaiseToInr(variance)}.`,
          });
        }

        if (delayDays > 0) {
          if (settlementStatus === 'settled') {
            settlementStatus = 'delayed';
          }
          discrepancyDrafts.push({
            fingerprint: `delayed_settlement:${gwKey}:${bkKey}`,
            type: 'delayed_settlement',
            severity: delayDays >= 5 ? 'high' : 'low',
            relatedOrderId: gw.orderId,
            gatewayTxRefId: gw._id,
            bankTxRefId: matchedBank._id,
            expectedAmountPaise: expectedCredit,
            actualAmountPaise: actualCredit,
            differencePaise: 0,
            transactionDate: matchedBank.valueDate,
            source: 'settlement_timing',
            explanation: `Settlement arrived ${delayDays} day(s) after expected T+${settings.expectedSettlementDays} date.`,
          });
        }

        bankStatusMap.set(bkKey, bankRecStatus);
        if (existingOrderMatch) {
          existingOrderMatch.bankTxRefId = matchedBank._id;
          existingOrderMatch.utr = existingOrderMatch.utr ?? matchedBank.utr ?? matchedBank.bankReference;
          existingOrderMatch.evidence.push(...bankEvidence);
          if (bankRecStatus === 'needs_review') {
            existingOrderMatch.matchStatus = 'needs_review';
          }
        } else {
          matchDrafts.push({
            gatewayTxRefId: gw._id,
            bankTxRefId: matchedBank._id,
            orderId: gw.orderId,
            gatewayPaymentId: gw.gatewayPaymentId,
            utr: gw.utr ?? matchedBank.utr ?? matchedBank.bankReference,
            matchStatus: bankRecStatus,
            matchMethod: bankMethod,
            confidenceScore: bankConfidence,
            explanation: `Gateway ${gw.gatewayPaymentId} linked to Bank credit ${matchedBank.bankReference}.`,
            evidence: bankEvidence,
          });
        }

        settlementDrafts.push({
          orderId: gw.orderId,
          gatewayPaymentId: gw.gatewayPaymentId,
          settlementReference: matchedBank.utr ?? matchedBank.bankReference,
          gatewayName: gw.gatewayName,
          grossAmountPaise: gw.grossAmountPaise,
          gatewayFeePaise: gw.gatewayFeePaise,
          taxDeductionPaise: gw.gstOnFeePaise,
          expectedSettlementPaise: expectedCredit,
          actualBankCreditPaise: actualCredit,
          variancePaise: variance,
          transactionDate: gw.transactionDate,
          expectedSettlementDate,
          actualSettlementDate: matchedBank.valueDate,
          delayDays: Math.max(0, delayDays),
          status: settlementStatus,
          orderRefId: existingOrderMatch?.orderRefId,
          gatewayTxRefId: gw._id,
          bankTxRefId: matchedBank._id,
        });
      } else {
        // No bank credit found
        const overdueDays = daysBetween(expectedSettlementDate, referenceNow);
        const isOverdue = overdueDays > 1;
        settlementDrafts.push({
          orderId: gw.orderId,
          gatewayPaymentId: gw.gatewayPaymentId,
          settlementReference: gw.utr,
          gatewayName: gw.gatewayName,
          grossAmountPaise: gw.grossAmountPaise,
          gatewayFeePaise: gw.gatewayFeePaise,
          taxDeductionPaise: gw.gstOnFeePaise,
          expectedSettlementPaise: gw.netSettlementExpectedPaise,
          actualBankCreditPaise: 0,
          variancePaise: -gw.netSettlementExpectedPaise,
          transactionDate: gw.transactionDate,
          expectedSettlementDate,
          delayDays: Math.max(0, overdueDays),
          status: isOverdue ? 'delayed' : 'pending',
          orderRefId: existingOrderMatch?.orderRefId,
          gatewayTxRefId: gw._id,
        });

        if (isOverdue) {
          if (gatewayStatusMap.get(gwKey) === 'matched') {
            gatewayStatusMap.set(gwKey, 'needs_review');
          }
          discrepancyDrafts.push({
            fingerprint: `missing_bank:${gwKey}`,
            type: 'missing_bank_settlement',
            severity: severityFromDifference(gw.netSettlementExpectedPaise, 'high'),
            relatedOrderId: gw.orderId,
            gatewayTxRefId: gw._id,
            expectedAmountPaise: gw.netSettlementExpectedPaise,
            actualAmountPaise: 0,
            differencePaise: -gw.netSettlementExpectedPaise,
            transactionDate: expectedSettlementDate,
            source: 'gateway_vs_bank',
            explanation: `Expected settlement of ${formatPaiseToInr(gw.netSettlementExpectedPaise)} for ${gw.gatewayPaymentId} is overdue by ${overdueDays} day(s) with no matching bank credit.`,
          });
        }
      }
    }

    // Unmatched Bank Credits
    for (const bk of bankTxs) {
      const bkKey = String(bk._id);
      if (assignedBankIds.has(bkKey)) continue;
      if (bk.creditAmountPaise <= 0) {
        bankStatusMap.set(bkKey, 'unreconciled');
        continue;
      }

      bankStatusMap.set(bkKey, 'unmatched');
      matchDrafts.push({
        bankTxRefId: bk._id,
        utr: bk.utr ?? bk.bankReference,
        matchStatus: 'unmatched',
        matchMethod: 'none',
        confidenceScore: 0,
        explanation: `Unmatched bank credit ${bk.bankReference} (${formatPaiseToInr(bk.creditAmountPaise)}) has no matching gateway settlement.`,
        evidence: [],
      });

      discrepancyDrafts.push({
        fingerprint: `unmatched_bank:${bkKey}`,
        type: 'unmatched_bank_credit',
        severity: severityFromDifference(bk.creditAmountPaise, 'medium'),
        bankTxRefId: bk._id,
        expectedAmountPaise: 0,
        actualAmountPaise: bk.creditAmountPaise,
        differencePaise: bk.creditAmountPaise,
        transactionDate: bk.valueDate,
        source: 'bank',
        explanation: `Bank credit of ${formatPaiseToInr(bk.creditAmountPaise)} (Ref: ${bk.bankReference}, "${bk.description}") could not be attributed to any gateway transaction.`,
      });
    }

    // ------------------------------------------------------------------
    // 3. REFUND RECONCILIATION
    // ------------------------------------------------------------------
    const orderTotalRefunded = new Map<string, number>();

    for (const ref of refunds) {
      const refKey = String(ref._id);
      if (assignedRefundIds.has(refKey)) continue;

      const ordList = ref.orderId ? orderByOrderId.get(normStr(ref.orderId)) ?? [] : [];
      const gwList = ref.gatewayPaymentId
        ? gatewayByPaymentId.get(normStr(ref.gatewayPaymentId)) ?? []
        : ref.orderId
          ? gatewayByOrderId.get(normStr(ref.orderId)) ?? []
          : [];

      const linkedOrder = ordList[0];
      const linkedGw = gwList[0];

      if (!linkedOrder && !linkedGw) {
        refundStatusMap.set(refKey, 'needs_review');
        discrepancyDrafts.push({
          fingerprint: `refund_orphan:${refKey}`,
          type: 'refund_mismatch',
          severity: severityFromDifference(ref.refundAmountPaise, 'medium'),
          relatedOrderId: ref.orderId,
          refundRefId: ref._id,
          expectedAmountPaise: 0,
          actualAmountPaise: ref.refundAmountPaise,
          differencePaise: ref.refundAmountPaise,
          transactionDate: ref.refundDate,
          source: 'refunds',
          explanation: `Refund ${ref.refundId} (${formatPaiseToInr(ref.refundAmountPaise)}) references unknown Order/Payment (${ref.orderId ?? ref.gatewayPaymentId ?? 'N/A'}).`,
        });
        continue;
      }

      const maxRefundable = linkedGw?.grossAmountPaise ?? linkedOrder?.netOrderAmountPaise ?? 0;
      const cumulativeKey = linkedOrder ? String(linkedOrder._id) : String(linkedGw!._id);
      const prevRefunded = orderTotalRefunded.get(cumulativeKey) ?? 0;
      const newCumulative = prevRefunded + ref.refundAmountPaise;
      orderTotalRefunded.set(cumulativeKey, newCumulative);

      if (newCumulative > maxRefundable + settings.amountTolerancePaise) {
        refundStatusMap.set(refKey, 'needs_review');
        const overage = newCumulative - maxRefundable;
        discrepancyDrafts.push({
          fingerprint: `refund_exceeds:${refKey}`,
          type: 'refund_mismatch',
          severity: severityFromDifference(overage, 'high'),
          relatedOrderId: ref.orderId ?? linkedOrder?.orderId,
          orderRefId: linkedOrder?._id,
          gatewayTxRefId: linkedGw?._id,
          refundRefId: ref._id,
          expectedAmountPaise: maxRefundable,
          actualAmountPaise: newCumulative,
          differencePaise: overage,
          transactionDate: ref.refundDate,
          source: 'refunds',
          explanation: `Cumulative refund (${formatPaiseToInr(newCumulative)}) exceeds captured payment (${formatPaiseToInr(maxRefundable)}) by ${formatPaiseToInr(overage)}.`,
        });
      } else {
        refundStatusMap.set(refKey, 'matched');
        matchDrafts.push({
          orderRefId: linkedOrder?._id,
          gatewayTxRefId: linkedGw?._id,
          refundRefId: ref._id,
          orderId: ref.orderId ?? linkedOrder?.orderId,
          gatewayPaymentId: linkedGw?.gatewayPaymentId ?? ref.gatewayPaymentId,
          utr: ref.utr,
          matchStatus: 'matched',
          matchMethod: 'exact_reference',
          confidenceScore: 98,
          explanation: `Refund ${ref.refundId} (${formatPaiseToInr(ref.refundAmountPaise)}) reconciled against payment ${linkedGw?.gatewayPaymentId ?? linkedOrder?.orderId}.`,
          evidence: [
            {
              factor: 'refund_within_captured_amount',
              score: 98,
              detail: `Refund within original payment (${formatPaiseToInr(maxRefundable)})`,
            },
          ],
        });
      }
    }

    // ------------------------------------------------------------------
    // 4. IDEMPOTENT PERSISTENCE
    // ------------------------------------------------------------------
    // Clear previous non-manual matches and previous settlements for this workspace
    await ReconciliationMatch.deleteMany({ workspaceId, isManual: false });
    await Settlement.deleteMany({ workspaceId });

    if (matchDrafts.length > 0) {
      await ReconciliationMatch.insertMany(
        matchDrafts.map((m) => ({
          ...m,
          workspaceId,
          runId: run._id,
          isManual: false,
          matchedAt: new Date(),
        }))
      );
    }

    if (settlementDrafts.length > 0) {
      await Settlement.insertMany(
        settlementDrafts.map((s) => ({
          ...s,
          workspaceId,
          runId: run._id,
        }))
      );
    }

    // Preserve resolved/disputed/ignored discrepancies across idempotent re-runs
    const existingDiscrepancies = await Discrepancy.find({ workspaceId });
    const existingByKey = new Map<string, (typeof existingDiscrepancies)[number]>();
    for (const d of existingDiscrepancies) {
      const k = `${d.type}|${d.relatedOrderId ?? ''}|${String(d.orderRefId ?? '')}|${String(d.gatewayTxRefId ?? '')}|${String(d.bankTxRefId ?? '')}|${String(d.refundRefId ?? '')}`;
      existingByKey.set(k, d);
    }

    let nextCodeNum = existingDiscrepancies.length + 1;
    const seenExistingIds = new Set<string>();

    for (const draft of discrepancyDrafts) {
      const key = `${draft.type}|${draft.relatedOrderId ?? ''}|${String(draft.orderRefId ?? '')}|${String(draft.gatewayTxRefId ?? '')}|${String(draft.bankTxRefId ?? '')}|${String(draft.refundRefId ?? '')}`;
      const existing = existingByKey.get(key);

      if (existing) {
        seenExistingIds.add(String(existing._id));
        existing.runId = run._id;
        existing.expectedAmountPaise = draft.expectedAmountPaise;
        existing.actualAmountPaise = draft.actualAmountPaise;
        existing.differencePaise = draft.differencePaise;
        existing.explanation = draft.explanation;
        existing.severity = draft.severity;
        await existing.save();
      } else {
        const code = `DISC-${String(nextCodeNum).padStart(4, '0')}`;
        nextCodeNum += 1;
        await Discrepancy.create({
          workspaceId,
          runId: run._id,
          discrepancyCode: code,
          type: draft.type,
          severity: draft.severity,
          status: 'open',
          relatedOrderId: draft.relatedOrderId,
          orderRefId: draft.orderRefId,
          gatewayTxRefId: draft.gatewayTxRefId,
          bankTxRefId: draft.bankTxRefId,
          refundRefId: draft.refundRefId,
          expectedAmountPaise: draft.expectedAmountPaise,
          actualAmountPaise: draft.actualAmountPaise,
          differencePaise: draft.differencePaise,
          transactionDate: draft.transactionDate,
          source: draft.source,
          explanation: draft.explanation,
        });
      }
    }

    // Remove stale open discrepancies that are no longer present after new imports
    const staleOpenIds = existingDiscrepancies
      .filter((d) => d.status === 'open' && !seenExistingIds.has(String(d._id)))
      .map((d) => d._id);
    if (staleOpenIds.length > 0) {
      await Discrepancy.deleteMany({ _id: { $in: staleOpenIds } });
    }

    // Bulk update transaction statuses
    const orderBulk = Array.from(orderStatusMap.entries()).map(([id, reconciliationStatus]) => ({
      updateOne: { filter: { _id: new mongoose.Types.ObjectId(id) }, update: { $set: { reconciliationStatus } } },
    }));
    const gwBulk = Array.from(gatewayStatusMap.entries()).map(([id, reconciliationStatus]) => ({
      updateOne: { filter: { _id: new mongoose.Types.ObjectId(id) }, update: { $set: { reconciliationStatus } } },
    }));
    const bankBulk = Array.from(bankStatusMap.entries()).map(([id, reconciliationStatus]) => ({
      updateOne: { filter: { _id: new mongoose.Types.ObjectId(id) }, update: { $set: { reconciliationStatus } } },
    }));
    const refBulk = Array.from(refundStatusMap.entries()).map(([id, reconciliationStatus]) => ({
      updateOne: { filter: { _id: new mongoose.Types.ObjectId(id) }, update: { $set: { reconciliationStatus } } },
    }));

    await Promise.all([
      orderBulk.length > 0 ? Order.bulkWrite(orderBulk) : Promise.resolve(),
      gwBulk.length > 0 ? GatewayTransaction.bulkWrite(gwBulk) : Promise.resolve(),
      bankBulk.length > 0 ? BankTransaction.bulkWrite(bankBulk) : Promise.resolve(),
      refBulk.length > 0 ? Refund.bulkWrite(refBulk) : Promise.resolve(),
    ]);

    const allMatches = await ReconciliationMatch.find({ workspaceId });
    const activeDiscrepancyCount = await Discrepancy.countDocuments({
      workspaceId,
      status: { $in: ['open', 'under_investigation', 'disputed'] },
    });

    const matchedCount = allMatches.filter((m) => m.matchStatus === 'matched').length;
    const probableMatchCount = allMatches.filter((m) => m.matchStatus === 'probable_match').length;
    const unmatchedCount = allMatches.filter((m) => m.matchStatus === 'unmatched').length;
    const needsReviewCount = allMatches.filter(
      (m) => m.matchStatus === 'needs_review' || m.matchStatus === 'disputed'
    ).length;

    const reconcilableOrders = orders.filter((o) => o.status.toLowerCase() !== 'cancelled').length;
    const matchedOrders = Array.from(orderStatusMap.values()).filter((s) => s === 'matched').length;
    const reconciliationRate = computeRatePercent(matchedOrders, reconcilableOrders);

    const summary = {
      totalOrders: orders.length,
      totalGateway: gatewayTxs.length,
      totalBank: bankTxs.length,
      totalRefunds: refunds.length,
      matchedCount,
      probableMatchCount,
      unmatchedCount,
      needsReviewCount,
      discrepancyCount: activeDiscrepancyCount,
      reconciliationRate,
    };

    run.status = 'completed';
    run.summary = summary;
    run.completedAt = new Date();
    await run.save();

    return { runId: run._id, summary };
  } catch (err) {
    run.status = 'failed';
    run.errorMessage = err instanceof Error ? err.message : 'Unknown reconciliation error';
    run.completedAt = new Date();
    await run.save();
    throw err;
  }
}
