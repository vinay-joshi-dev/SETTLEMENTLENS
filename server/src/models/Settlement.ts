import mongoose, { Document, Schema } from 'mongoose';

export type SettlementStatus =
  | 'pending'
  | 'partially_settled'
  | 'settled'
  | 'delayed'
  | 'needs_review';

export interface ISettlement extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  runId: mongoose.Types.ObjectId;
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
  createdAt: Date;
  updatedAt: Date;
}

const SettlementSchema = new Schema<ISettlement>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    runId: { type: Schema.Types.ObjectId, ref: 'ReconciliationRun', required: true, index: true },
    orderId: { type: String, trim: true },
    gatewayPaymentId: { type: String, trim: true },
    settlementReference: { type: String, trim: true },
    gatewayName: { type: String, default: 'Razorpay', trim: true },
    grossAmountPaise: { type: Number, required: true },
    gatewayFeePaise: { type: Number, default: 0 },
    taxDeductionPaise: { type: Number, default: 0 },
    expectedSettlementPaise: { type: Number, required: true },
    actualBankCreditPaise: { type: Number, default: 0 },
    variancePaise: { type: Number, default: 0 },
    transactionDate: { type: Date, required: true },
    expectedSettlementDate: { type: Date, required: true },
    actualSettlementDate: { type: Date },
    delayDays: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['pending', 'partially_settled', 'settled', 'delayed', 'needs_review'],
      required: true,
      index: true,
    },
    orderRefId: { type: Schema.Types.ObjectId, ref: 'Order' },
    gatewayTxRefId: { type: Schema.Types.ObjectId, ref: 'GatewayTransaction' },
    bankTxRefId: { type: Schema.Types.ObjectId, ref: 'BankTransaction' },
  },
  { timestamps: true }
);

SettlementSchema.index({ workspaceId: 1, status: 1, expectedSettlementDate: -1 });

export const Settlement = mongoose.model<ISettlement>('Settlement', SettlementSchema);
