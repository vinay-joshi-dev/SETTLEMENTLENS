import mongoose, { Document, Schema } from 'mongoose';

export type ImportSourceType = 'orders' | 'gateway' | 'bank' | 'refunds';
export type ImportJobStatus = 'parsed' | 'validated' | 'completed' | 'partial' | 'failed';

export interface IImportValidationError {
  rowNumber: number;
  field: string;
  message: string;
  rawValue?: string;
}

export interface IImportJob extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  uploadedBy: mongoose.Types.ObjectId;
  filename: string;
  fileFormat: 'csv' | 'xlsx';
  sourceType: ImportSourceType;
  status: ImportJobStatus;
  headers: string[];
  columnMapping: Record<string, string>;
  previewRows: Array<Record<string, unknown>>;
  rawRows: Array<Record<string, unknown>>;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  validationErrors: IImportValidationError[];
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ImportJobSchema = new Schema<IImportJob>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    filename: { type: String, required: true, trim: true },
    fileFormat: { type: String, enum: ['csv', 'xlsx'], required: true },
    sourceType: {
      type: String,
      enum: ['orders', 'gateway', 'bank', 'refunds'],
      required: true,
    },
    status: {
      type: String,
      enum: ['parsed', 'validated', 'completed', 'partial', 'failed'],
      default: 'parsed',
      index: true,
    },
    headers: [{ type: String }],
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    previewRows: [{ type: Schema.Types.Mixed }],
    rawRows: [{ type: Schema.Types.Mixed }],
    totalRows: { type: Number, default: 0 },
    successfulRows: { type: Number, default: 0 },
    failedRows: { type: Number, default: 0 },
    validationErrors: [
      {
        rowNumber: { type: Number, required: true },
        field: { type: String, required: true },
        message: { type: String, required: true },
        rawValue: { type: String },
      },
    ],
    confirmedAt: { type: Date },
  },
  { timestamps: true }
);

ImportJobSchema.index({ workspaceId: 1, createdAt: -1 });

export const ImportJob = mongoose.model<IImportJob>('ImportJob', ImportJobSchema);
