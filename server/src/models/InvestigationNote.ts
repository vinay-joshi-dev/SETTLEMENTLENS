import mongoose, { Document, Schema } from 'mongoose';

export interface IInvestigationNote extends Document {
  _id: mongoose.Types.ObjectId;
  workspaceId: mongoose.Types.ObjectId;
  discrepancyId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  authorName: string;
  note: string;
  actionType: 'comment' | 'status_change' | 'assignment' | 'evidence' | 'resolution';
  createdAt: Date;
  updatedAt: Date;
}

const InvestigationNoteSchema = new Schema<IInvestigationNote>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    discrepancyId: { type: Schema.Types.ObjectId, ref: 'Discrepancy', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true },
    note: { type: String, required: true, trim: true },
    actionType: {
      type: String,
      enum: ['comment', 'status_change', 'assignment', 'evidence', 'resolution'],
      default: 'comment',
    },
  },
  { timestamps: true }
);

export const InvestigationNote = mongoose.model<IInvestigationNote>(
  'InvestigationNote',
  InvestigationNoteSchema
);
