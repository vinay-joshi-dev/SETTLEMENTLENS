import mongoose, { Document, Schema } from 'mongoose';

export type RecordReconciliationStatus =
  | 'unreconciled'
  | 'matched'
  | 'probable_match'
  | 'unmatched'
  | 'needs_review'
  | 'disputed';

export interface IOrder extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  importJobId?: mongoose.Types.ObjectId;
  orderId: string;
  customerName?: string;
  customerEmail?: string;
  orderDate: Date;
  grossAmountPaise: number;
  discountPaise: number;
  taxPaise: number;
  netOrderAmountPaise: number;
  currency: string;
  paymentMethod?: string;
  status: string;
  reconciliationStatus: RecordReconciliationStatus;
  rawRow?: Record<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

const OrderSchema = new Schema<IOrder>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob' },
    orderId: { type: String, required: true, trim: true },
    customerName: { type: String, trim: true },
    customerEmail: { type: String, trim: true, lowercase: true },
    orderDate: { type: Date, required: true, index: true },
    grossAmountPaise: { type: Number, required: true },
    discountPaise: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
    netOrderAmountPaise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    paymentMethod: { type: String, trim: true },
    status: { type: String, default: 'paid', trim: true },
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

OrderSchema.index({ workspaceId: 1, orderId: 1 });
OrderSchema.index({ workspaceId: 1, orderDate: -1 });

export const Order = mongoose.model<IOrder>('Order', OrderSchema);
