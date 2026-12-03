import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import analyticsRoutes from './routes/analytics';
import auditRoutes from './routes/audit';
import authRoutes from './routes/auth';
import discrepancyRoutes from './routes/discrepancies';
import importRoutes from './routes/imports';
import reconciliationRoutes from './routes/reconciliation';
import sampleRoutes from './routes/samples';
import settlementRoutes from './routes/settlements';
import transactionRoutes from './routes/transactions';
import workspaceRoutes from './routes/workspaces';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'settlementlens-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/workspaces', workspaceRoutes);
  app.use('/api/imports', importRoutes);
  app.use('/api', transactionRoutes);
  app.use('/api/reconciliation', reconciliationRoutes);
  app.use('/api/discrepancies', discrepancyRoutes);
  app.use('/api/settlements', settlementRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/audit-logs', auditRoutes);
  app.use('/api/samples', sampleRoutes);

  app.use(errorHandler);

  return app;
}
