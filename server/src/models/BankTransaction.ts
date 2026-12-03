import mongoose, { Document, Schema } from 'mongoose';
import { RecordReconciliationStatus } from './Order';

export interface IBankTransaction extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  importJobId?: mongoose.Types.ObjectId;
  bankReference: string;
  utr?: string;
  description: string;
  valueDate: Date;
  creditAmountPaise: number;
  debitAmountPaise: number;
  netAmountPaise: number;
  bankAccount?: string;
  currency: string;
  reconciliationStatus: RecordReconciliationStatus;
  rawRow?: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

const BankTransactionSchema = new Schema<IBankTransaction>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob' },
    bankReference: { type: String, required: true, trim: true },
    utr: { type: String, trim: true },
    description: { type: String, default: '', trim: true },
    valueDate: { type: Date, required: true, index: true },
    creditAmountPaise: { type: Number, default: 0 },
    debitAmountPaise: { type: Number, default: 0 },
    netAmountPaise: { type: Number, required: true },
    bankAccount: { type: String, trim: true },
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

BankTransactionSchema.index({ workspaceId: 1, bankReference: 1 });
BankTransactionSchema.index({ workspaceId: 1, utr: 1 });

export const BankTransaction = mongoose.model<IBankTransaction>(
  'BankTransaction',
  BankTransactionSchema
);
