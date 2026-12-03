import mongoose, { Document, Schema } from 'mongoose';

export type DiscrepancyType =
  | 'missing_gateway_payment'
  | 'missing_bank_settlement'
  | 'duplicate_transaction'
  | 'amount_mismatch'
  | 'unexpected_gateway_fee'
  | 'refund_mismatch'
  | 'partial_settlement'
  | 'delayed_settlement'
  | 'unmatched_bank_credit'
  | 'unknown_transaction';

export type DiscrepancySeverity = 'critical' | 'high' | 'medium' | 'low';
export type DiscrepancyStatus =
  | 'open'
  | 'under_investigation'
  | 'resolved'
  | 'disputed'
  | 'ignored';

export interface IEvidenceAttachment {
  title: string;
  reference: string;
  addedBy: mongoose.Types.ObjectId;
  addedAt: Date;
}

export interface IDiscrepancy extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  runId: mongoose.Types.ObjectId;
  discrepancyCode: string;
  type: DiscrepancyType;
  severity: DiscrepancySeverity;
  status: DiscrepancyStatus;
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
  assignedTo?: mongoose.Types.ObjectId;
  resolutionNote?: string;
  ignoreReason?: string;
  evidenceAttachments: IEvidenceAttachment[];
  resolvedBy?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DiscrepancySchema = new Schema<IDiscrepancy>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    runId: { type: Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    discrepancyCode: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'missing_gateway_payment',
        'missing_bank_settlement',
        'duplicate_transaction',
        'amount_mismatch',
        'unexpected_gateway_fee',
        'refund_mismatch',
        'partial_settlement',
        'delayed_settlement',
        'unmatched_bank_credit',
        'unknown_transaction',
      ],
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['open', 'under_investigation', 'resolved', 'disputed', 'ignored'],
      default: 'open',
      index: true,
    },
    relatedOrderId: { type: String, trim: true },
    orderRefId: { type: Schema.Types.ObjectId, ref: 'Order' },
    gatewayTxRefId: { type: Schema.Types.ObjectId, ref: 'GatewayTransaction' },
    bankTxRefId: { type: Schema.Types.ObjectId, ref: 'BankTransaction' },
    refundRefId: { type: Schema.Types.ObjectId, ref: 'Refund' },
    expectedAmountPaise: { type: Number, required: true },
    actualAmountPaise: { type: Number, required: true },
    differencePaise: { type: Number, required: true },
    transactionDate: { type: Date, required: true, index: true },
    source: { type: String, required: true, trim: true },
    explanation: { type: String, required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
    resolutionNote: { type: String },
    ignoreReason: { type: String },
    evidenceAttachments: [
      {
        title: { type: String, required: true },
        reference: { type: String, required: true },
        addedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        addedAt: { type: Date, default: Date.now },
      },
    ],
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

DiscrepancySchema.index({ workspaceId: 1, discrepancyCode: 1 });
DiscrepancySchema.index({ workspaceId: 1, status: 1, severity: 1 });

export const Discrepancy = mongoose.model<IDiscrepancy>('Discrepancy', DiscrepancySchema);
