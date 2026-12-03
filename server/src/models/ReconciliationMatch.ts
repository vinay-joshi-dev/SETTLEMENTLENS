import mongoose, { Document, Schema } from 'mongoose';

export type MatchStatus = 'matched' | 'probable_match' | 'unmatched' | 'needs_review' | 'disputed';
export type MatchMethod =
  | 'exact_reference'
  | 'exact_amount_date'
  | 'fee_adjusted'
  | 'fuzzy'
  | 'manual'
  | 'none';

export interface IMatchEvidence {
  factor: string;
  score: number;
  detail: string;
}

export interface IReconciliationMatch extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  runId: mongoose.Types.ObjectId;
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
  isManual: boolean;
  matchedBy?: mongoose.Types.ObjectId;
  matchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReconciliationMatchSchema = new Schema<IReconciliationMatch>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    runId: { type: Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    orderRefId: { type: Schema.Types.ObjectId, ref: 'Order' },
    gatewayTxRefId: { type: Schema.Types.ObjectId, ref: 'GatewayTransaction' },
    bankTxRefId: { type: Schema.Types.ObjectId, ref: 'BankTransaction' },
    refundRefId: { type: Schema.Types.ObjectId, ref: 'Refund' },
    orderId: { type: String, trim: true },
    gatewayPaymentId: { type: String, trim: true },
    utr: { type: String, trim: true },
    matchStatus: {
      type: String,
      enum: ['matched', 'probable_match', 'unmatched', 'needs_review', 'disputed'],
      required: true,
      index: true,
    },
    matchMethod: {
      type: String,
      enum: ['exact_reference', 'exact_amount_date', 'fee_adjusted', 'fuzzy', 'manual', 'none'],
      required: true,
    },
    confidenceScore: { type: Number, required: true, min: 0, max: 100 },
    explanation: { type: String, required: true },
    evidence: [
      {
        factor: { type: String, required: true },
        score: { type: Number, required: true },
        detail: { type: String, required: true },
      },
    ],
    isManual: { type: Boolean, default: false },
    matchedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    matchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

ReconciliationMatchSchema.index({ workspaceId: 1, runId: 1, matchStatus: 1 });

export const ReconciliationMatch = mongoose.model<IReconciliationMatch>(
  'ReconciliationMatch',
  ReconciliationMatchSchema
);
