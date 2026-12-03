import mongoose, { Document, Schema } from 'mongoose';

export interface IReconciliationSummary {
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
}

export interface IReconciliationRun extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  triggeredBy: mongoose.Types.ObjectId;
  status: 'running' | 'completed' | 'failed';
  idempotencyKey?: string;
  configSnapshot: {
    amountTolerancePaise: number;
    dateWindowDays: number;
    expectedSettlementDays: number;
    expectedGatewayFeeBps: number;
    gstOnFeeBps: number;
    fuzzyMatchThreshold: number;
  };
  summary: IReconciliationSummary;
  errorMessage?: string;
  startedAt: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReconciliationRunSchema = new Schema<IReconciliationRun>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    triggeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['running', 'completed', 'failed'],
      default: 'running',
    },
    idempotencyKey: { type: String },
    configSnapshot: {
      amountTolerancePaise: { type: Number, required: true },
      dateWindowDays: { type: Number, required: true },
      expectedSettlementDays: { type: Number, required: true },
      expectedGatewayFeeBps: { type: Number, required: true },
      gstOnFeeBps: { type: Number, required: true },
      fuzzyMatchThreshold: { type: Number, required: true },
    },
    summary: {
      totalOrders: { type: Number, default: 0 },
      totalGateway: { type: Number, default: 0 },
      totalBank: { type: Number, default: 0 },
      totalRefunds: { type: Number, default: 0 },
      matchedCount: { type: Number, default: 0 },
      probableMatchCount: { type: Number, default: 0 },
      unmatchedCount: { type: Number, default: 0 },
      needsReviewCount: { type: Number, default: 0 },
      discrepancyCount: { type: Number, default: 0 },
      reconciliationRate: { type: Number, default: 0 },
    },
    errorMessage: { type: String },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

ReconciliationRunSchema.index({ workspaceId: 1, createdAt: -1 });

export const ReconciliationRun = mongoose.model<IReconciliationRun>(
  'ReconciliationRun',
  ReconciliationRunSchema
);
