import mongoose, { Document, Schema } from 'mongoose';

export interface IWorkspaceSettings {
  amountTolerancePaise: number;
  dateWindowDays: number;
  expectedSettlementDays: number;
  expectedGatewayFeeBps: number; // basis points, e.g., 200 = 2.00%
  gstOnFeeBps: number; // basis points, e.g., 1800 = 18.00%
  fuzzyMatchThreshold: number; // 0-100
}

export interface IWorkspace extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  currency: string;
  isDemo: boolean;
  settings: IWorkspaceSettings;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const WorkspaceSchema = new Schema<IWorkspace>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    currency: { type: String, required: true, default: 'INR', uppercase: true },
    isDemo: { type: Boolean, default: false },
    settings: {
      amountTolerancePaise: { type: Number, default: 100 }, // ₹1.00 tolerance
      dateWindowDays: { type: Number, default: 5 },
      expectedSettlementDays: { type: Number, default: 2 },
      expectedGatewayFeeBps: { type: Number, default: 200 }, // 2.00%
      gstOnFeeBps: { type: Number, default: 1800 }, // 18% GST on gateway fee
      fuzzyMatchThreshold: { type: Number, default: 65 },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const Workspace = mongoose.model<IWorkspace>('Workspace', WorkspaceSchema);
