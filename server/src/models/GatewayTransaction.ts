import mongoose, { Document, Schema } from 'mongoose';
import { RecordReconciliationStatus } from './Order';

export interface IGatewayTransaction extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  importJobId?: mongoose.Types.ObjectId;
  gatewayPaymentId: string;
  orderId?: string;
  utr?: string;
  gatewayName: string;
  transactionDate: Date;
  settlementDate?: Date;
  grossAmountPaise: number;
  gatewayFeePaise: number;
  gstOnFeePaise: number;
  netSettlementExpectedPaise: number;
  currency: string;
  paymentMethod?: string;
  status: string;
  reconciliationStatus: RecordReconciliationStatus;
  rawRow?: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

const GatewayTransactionSchema = new Schema<IGatewayTransaction>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob' },
    gatewayPaymentId: { type: String, required: true, trim: true },
    orderId: { type: String, trim: true },
    utr: { type: String, trim: true },
    gatewayName: { type: String, default: 'Razorpay', trim: true },
    transactionDate: { type: Date, required: true, index: true },
    settlementDate: { type: Date },
    grossAmountPaise: { type: Number, required: true },
    gatewayFeePaise: { type: Number, default: 0 },
    gstOnFeePaise: { type: Number, default: 0 },
    netSettlementExpectedPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    paymentMethod: { type: String, trim: true },
    status: { type: String, default: 'captured', trim: true },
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

GatewayTransactionSchema.index({ workspaceId: 1, gatewayPaymentId: 1 });
GatewayTransactionSchema.index({ workspaceId: 1, orderId: 1 });
GatewayTransactionSchema.index({ workspaceId: 1, utr: 1 });

export const GatewayTransaction = mongoose.model<IGatewayTransaction>(
  'GatewayTransaction',
  GatewayTransactionSchema
);
