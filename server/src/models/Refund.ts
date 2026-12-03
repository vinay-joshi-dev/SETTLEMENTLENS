import mongoose, { Document, Schema } from 'mongoose';
import { RecordReconciliationStatus } from './Order';

export interface IRefund extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  importJobId?: mongoose.Types.ObjectId;
  refundId: string;
  orderId?: string;
  gatewayPaymentId?: string;
  utr?: string;
  refundDate: Date;
  refundAmountPaise: number;
  reason?: string;
  status: string;
  currency: string;
  reconciliationStatus: RecordReconciliationStatus;
  rawRow?: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

const RefundSchema = new Schema<IRefund>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob' },
    refundId: { type: String, required: true, trim: true },
    orderId: { type: String, trim: true },
    gatewayPaymentId: { type: String, trim: true },
    utr: { type: String, trim: true },
    refundDate: { type: Date, required: true, index: true },
    refundAmountPaise: { type: Number, required: true },
    reason: { type: String, trim: true },
    status: { type: String, default: 'processed', trim: true },
    currency: { type: String, default: 'INR' },
    reconciliationStatus: {
      type: String,
      enum: ['unreconciled', 'matched', 'probable_match', 'unmatched', 'needs_review', 'disputed'],
      default: 'unreconciled',
      index: true,
    },
    rawRow: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

RefundSchema.index({ workspaceId: 1, refundId: 1 });
RefundSchema.index({ workspaceId: 1, orderId: 1 });

export const Refund = mongoose.model<IRefund>('Refund', RefundSchema);
