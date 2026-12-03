export type WorkspaceRole = 'owner' | 'admin' | 'analyst' | 'viewer';

export interface WorkspaceSettings {
  amountTolerancePaise: number;
  dateWindowDays: number;
  expectedSettlementDays: number;
  expectedGatewayFeeBps: number;
  gstOnFeeBps: number;
  fuzzyMatchThreshold: number;
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  currency: string;
  isDemo: boolean;
  role: WorkspaceRole;
  settings: WorkspaceSettings;
}

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  defaultWorkspaceId?: string;
}

export interface SessionResponse {
  user: UserInfo;
  workspaces: WorkspaceInfo[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface OrderRecord {
  _id: string;
  orderId: string;
  customerName?: string;
  customerEmail?: string;
  orderDate: string;
  grossAmountPaise: number;
  discountPaise: number;
  taxPaise: number;
  netOrderAmountPaise: number;
  paymentMethod?: string;
  status: string;
  reconciliationStatus: string;
  rawRow?: Record<string, string>;
}

export interface GatewayTxRecord {
  _id: string;
  gatewayPaymentId: string;
  orderId?: string;
  utr?: string;
  gatewayName: string;
  transactionDate: string;
  settlementDate?: string;
  grossAmountPaise: number;
  gatewayFeePaise: number;
  gstOnFeePaise: number;
  netSettlementExpectedPaise: number;
  paymentMethod?: string;
  status: string;
  reconciliationStatus: string;
  rawRow?: Record<string, string>;
}

export interface BankTxRecord {
  _id: string;
  bankReference: string;
  utr?: string;
  description: string;
  valueDate: string;
  creditAmountPaise: number;
  debitAmountPaise: number;
  netAmountPaise: number;
  bankAccount?: string;
  reconciliationStatus: string;
  rawRow?: Record<string, string>;
}

export interface RefundRecord {
  _id: string;
  refundId: string;
  orderId?: string;
  gatewayPaymentId?: string;
  utr?: string;
  refundDate: string;
  refundAmountPaise: number;
  reason?: string;
  status: string;
  reconciliationStatus: string;
  rawRow?: Record<string, string>;
}

export interface ReconciliationRunRecord {
  _id: string;
  status: 'running' | 'completed' | 'failed';
  triggeredBy?: { name: string; email: string };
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
  configSnapshot: WorkspaceSettings;
  startedAt: string;
  completedAt?: string;
}

export interface ReconciliationMatchRecord {
  _id: string;
  orderId?: string;
  gatewayPaymentId?: string;
  utr?: string;
  matchStatus: 'matched' | 'probable_match' | 'unmatched' | 'needs_review' | 'disputed';
  matchMethod: string;
  confidenceScore: number;
  explanation: string;
  evidence: Array<{ factor: string; score: number; detail: string }>;
  isManual: boolean;
  matchedAt: string;
  orderRefId?: OrderRecord;
  gatewayTxRefId?: GatewayTxRecord;
  bankTxRefId?: BankTxRecord;
  refundRefId?: RefundRecord;
}

export interface DiscrepancyRecord {
  _id: string;
  discrepancyCode: string;
  type: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'under_investigation' | 'resolved' | 'disputed' | 'ignored';
  relatedOrderId?: string;
  expectedAmountPaise: number;
  actualAmountPaise: number;
  differencePaise: number;
  transactionDate: string;
  source: string;
  explanation: string;
  assignedTo?: { _id: string; name: string; email: string };
  resolvedBy?: { _id: string; name: string; email: string };
  resolutionNote?: string;
  ignoreReason?: string;
  evidenceAttachments: Array<{ title: string; reference: string; addedAt: string }>;
  orderRefId?: OrderRecord;
  gatewayTxRefId?: GatewayTxRecord;
  bankTxRefId?: BankTxRecord;
  refundRefId?: RefundRecord;
  createdAt: string;
}

export interface InvestigationNoteRecord {
  _id: string;
  authorName: string;
  note: string;
  actionType: string;
  createdAt: string;
}

export interface SettlementRecord {
  _id: string;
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
  transactionDate: string;
  expectedSettlementDate: string;
  actualSettlementDate?: string;
  delayDays: number;
  status: 'pending' | 'partially_settled' | 'settled' | 'delayed' | 'needs_review';
  orderRefId?: OrderRecord;
  gatewayTxRefId?: GatewayTxRecord;
  bankTxRefId?: BankTxRecord;
}

export interface AuditLogRecord {
  _id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface WorkspaceMemberRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  lastLoginAt?: string;
  joinedAt: string;
}

export interface AnalyticsOverviewResponse {
  kpis: {
    totalOrderValuePaise: number;
    grossSalesPaise: number;
    totalGatewayPaymentsPaise: number;
    totalBankSettlementsPaise: number;
    totalGatewayFeesPaise: number;
    matchedTransactions: number;
    probableMatches: number;
    unmatchedTransactions: number;
    totalDiscrepancies: number;
    totalAllDiscrepancies: number;
    pendingSettlementsPaise: number;
    refundAmountPaise: number;
    reconciliationSuccessRate: number;
    refundRate: number;
    discrepancyRate: number;
    recordCounts: {
      orders: number;
      gateway: number;
      bank: number;
      refunds: number;
    };
  };
  discrepancyBreakdown: Array<{
    type: string;
    count: number;
    openCount: number;
    totalImpactPaise: number;
  }>;
  recentRuns: ReconciliationRunRecord[];
  recentUnmatched: {
    orders: OrderRecord[];
    bank: BankTxRecord[];
  };
}

export interface AnalyticsTrendsResponse {
  granularity: 'daily' | 'monthly';
  timeline: Array<{
    period: string;
    orderAmountPaise: number;
    orderCount: number;
    gatewayAmountPaise: number;
    gatewayFeePaise: number;
    gatewayCount: number;
    bankSettlementPaise: number;
    bankCount: number;
    refundAmountPaise: number;
    refundCount: number;
  }>;
  gatewayFeeBreakdown: Array<{
    gatewayName: string;
    txCount: number;
    grossVolumePaise: number;
    feePaise: number;
    gstPaise: number;
    effectiveFeePercent: number;
  }>;
}
