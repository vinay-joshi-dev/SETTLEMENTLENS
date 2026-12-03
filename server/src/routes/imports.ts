import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { env } from '../config/env';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { BankTransaction } from '../models/BankTransaction';
import { GatewayTransaction } from '../models/GatewayTransaction';
import { ImportJob, ImportSourceType } from '../models/ImportJob';
import { Order } from '../models/Order';
import { Refund } from '../models/Refund';
import { recordAuditLog } from '../services/auditService';
import {
  NormalizedBankRow,
  NormalizedGatewayRow,
  NormalizedOrderRow,
  NormalizedRefundRow,
  SOURCE_FIELD_SPECS,
  parseUploadedBuffer,
  validateAndNormalizeRows,
} from '../services/importParser';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.csv' || ext === '.xlsx' || ext === '.xls') {
      cb(null, true);
    } else {
      cb(new Error('Only CSV and XLSX files are allowed'));
    }
  },
});

const sourceTypeSchema = z.enum(['orders', 'gateway', 'bank', 'refunds']);
const mappingBodySchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
});

router.post(
  '/',
  requireAuth,
  requireWorkspace('analyst'),
  upload.single('file'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'Please upload a CSV or XLSX file');
      }

      const sourceType = sourceTypeSchema.parse(req.body.sourceType) as ImportSourceType;
      const safeFilename = path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');

      let parsed;
      try {
        parsed = parseUploadedBuffer(req.file.buffer, safeFilename, sourceType);
      } catch (err) {
        throw new AppError(
          400,
          'FILE_PARSE_ERROR',
          err instanceof Error ? err.message : 'Unable to parse uploaded file'
        );
      }

      const job = await ImportJob.create({
        workspaceId: req.workspace!._id,
        uploadedBy: req.user!._id,
        filename: safeFilename,
        fileFormat: parsed.fileFormat,
        sourceType,
        status: 'parsed',
        headers: parsed.headers,
        columnMapping: parsed.suggestedMapping,
        previewRows: parsed.rows.slice(0, 15),
        rawRows: parsed.rows,
        totalRows: parsed.rows.length,
        successfulRows: 0,
        failedRows: 0,
        validationErrors: [],
      });

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'import.uploaded',
        entityType: 'ImportJob',
        entityId: String(job._id),
        details: {
          filename: safeFilename,
          sourceType,
          totalRows: parsed.rows.length,
        },
        ipAddress: req.ip,
      });

      res.status(201).json({
        importJob: {
          id: String(job._id),
          filename: job.filename,
          fileFormat: job.fileFormat,
          sourceType: job.sourceType,
          status: job.status,
          headers: job.headers,
          suggestedMapping: job.columnMapping,
          fieldSpecs: SOURCE_FIELD_SPECS[sourceType],
          previewRows: job.previewRows,
          totalRows: job.totalRows,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };
      if (req.query.sourceType) {
        filter.sourceType = String(req.query.sourceType);
      }

      const [jobs, total] = await Promise.all([
        ImportJob.find(filter)
          .select('-rawRows -previewRows')
          .populate('uploadedBy', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        ImportJob.countDocuments(filter),
      ]);

      res.json({
        items: jobs.map((j) => ({
          id: String(j._id),
          filename: j.filename,
          fileFormat: j.fileFormat,
          sourceType: j.sourceType,
          status: j.status,
          totalRows: j.totalRows,
          successfulRows: j.successfulRows,
          failedRows: j.failedRows,
          errorCount: j.validationErrors.length,
          uploadedBy: j.uploadedBy,
          confirmedAt: j.confirmedAt,
          createdAt: j.createdAt,
        })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const job = await ImportJob.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      }).select('-rawRows');

      if (!job) {
        throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import job not found');
      }

      res.json({
        importJob: {
          id: String(job._id),
          filename: job.filename,
          fileFormat: job.fileFormat,
          sourceType: job.sourceType,
          status: job.status,
          headers: job.headers,
          columnMapping: job.columnMapping,
          fieldSpecs: SOURCE_FIELD_SPECS[job.sourceType],
          previewRows: job.previewRows,
          totalRows: job.totalRows,
          successfulRows: job.successfulRows,
          failedRows: job.failedRows,
          validationErrors: job.validationErrors.slice(0, 200),
          confirmedAt: job.confirmedAt,
          createdAt: job.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/validate',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { columnMapping } = mappingBodySchema.parse(req.body);
      const job = await ImportJob.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      });

      if (!job) {
        throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import job not found');
      }

      if (job.status === 'completed' || job.status === 'partial') {
        throw new AppError(400, 'ALREADY_CONFIRMED', 'This import job has already been confirmed');
      }

      const result = validateAndNormalizeRows(job.sourceType, job.rawRows, columnMapping);
      job.columnMapping = columnMapping;
      job.validationErrors = result.errors.slice(0, 500);
      job.successfulRows = result.validRecords.length;
      job.failedRows = job.totalRows - result.validRecords.length;
      job.status = 'validated';
      await job.save();

      res.json({
        validCount: result.validRecords.length,
        failedCount: job.failedRows,
        duplicateInFileCount: result.duplicateInFileCount,
        errors: result.errors.slice(0, 200),
        sampleValid: result.validRecords.slice(0, 5),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/confirm',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const bodyMapping = req.body?.columnMapping
        ? mappingBodySchema.parse(req.body).columnMapping
        : undefined;

      const job = await ImportJob.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      });

      if (!job) {
        throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import job not found');
      }

      if (job.status === 'completed' || job.status === 'partial') {
        throw new AppError(400, 'ALREADY_CONFIRMED', 'This import job has already been confirmed');
      }

      const mappingToUse = bodyMapping ?? job.columnMapping;
      const result = validateAndNormalizeRows(job.sourceType, job.rawRows, mappingToUse);

      if (result.validRecords.length === 0) {
        job.columnMapping = mappingToUse;
        job.validationErrors = result.errors.slice(0, 500);
        job.successfulRows = 0;
        job.failedRows = job.totalRows;
        job.status = 'failed';
        await job.save();
        throw new AppError(
          400,
          'NO_VALID_ROWS',
          'No valid rows found to import. Review validation errors.',
          { errors: result.errors.slice(0, 50) }
        );
      }

      const workspaceId = req.workspace!._id;
      const importJobId = job._id;

      if (job.sourceType === 'orders') {
        const docs = (result.validRecords as NormalizedOrderRow[]).map((r) => ({
          ...r,
          workspaceId,
          importJobId,
          currency: req.workspace!.currency,
        }));
        await Order.insertMany(docs);
      } else if (job.sourceType === 'gateway') {
        const docs = (result.validRecords as NormalizedGatewayRow[]).map((r) => ({
          ...r,
          workspaceId,
          importJobId,
          currency: req.workspace!.currency,
        }));
        await GatewayTransaction.insertMany(docs);
      } else if (job.sourceType === 'bank') {
        const docs = (result.validRecords as NormalizedBankRow[]).map((r) => ({
          ...r,
          workspaceId,
          importJobId,
          currency: req.workspace!.currency,
        }));
        await BankTransaction.insertMany(docs);
      } else if (job.sourceType === 'refunds') {
        const docs = (result.validRecords as NormalizedRefundRow[]).map((r) => ({
          ...r,
          workspaceId,
          importJobId,
          currency: req.workspace!.currency,
        }));
        await Refund.insertMany(docs);
      }

      job.columnMapping = mappingToUse;
      job.validationErrors = result.errors.slice(0, 500);
      job.successfulRows = result.validRecords.length;
      job.failedRows = Math.max(0, job.totalRows - result.validRecords.length);
      job.status = job.failedRows > 0 ? 'partial' : 'completed';
      job.confirmedAt = new Date();
      job.rawRows = [];
      await job.save();

      await recordAuditLog({
        workspaceId,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'import.confirmed',
        entityType: 'ImportJob',
        entityId: String(job._id),
        details: {
          filename: job.filename,
          sourceType: job.sourceType,
          successfulRows: job.successfulRows,
          failedRows: job.failedRows,
          status: job.status,
        },
        ipAddress: req.ip,
      });

      res.json({
        importJob: {
          id: String(job._id),
          filename: job.filename,
          sourceType: job.sourceType,
          status: job.status,
          totalRows: job.totalRows,
          successfulRows: job.successfulRows,
          failedRows: job.failedRows,
          validationErrors: job.validationErrors.slice(0, 100),
          confirmedAt: job.confirmedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
