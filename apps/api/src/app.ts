import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './config/logger';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { healthRouter } from './modules/health/health.router';
import { authRouter } from './modules/auth/auth.router';
import { orgRouter } from './modules/org/org.router';
import { usersRouter } from './modules/users/users.router';
import { dashboardRouter } from './modules/dashboard/dashboard.router';
import { accountingRouter } from './modules/accounting/accounting.router';
import { vendorsRouter } from './modules/vendors/vendors.router';
import { procurementRouter } from './modules/procurement/procurement.router';
import { approvalsRouter } from './modules/approvals/approvals.router';
import { inventoryRouter } from './modules/inventory/inventory.router';
import { customersRouter } from './modules/customers/customers.router';
import { salesRouter } from './modules/sales/sales.router';
import { invoicesRouter } from './modules/invoices/invoices.router';
import { paymentsRouter } from './modules/payments/payments.router';
import { auditRouter } from './modules/audit/audit.router';
import { notificationsRouter } from './modules/notifications/notifications.router';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin) || env.nodeEnv !== 'production') {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Structured request log
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.endsWith('/health')) return;
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          durationMs: Date.now() - start,
        },
        'http_request'
      );
    });
    next();
  });

  // Rate limits
  app.use(
    '/api/v1/auth',
    rateLimit({
      windowMs: env.rateLimitWindowMs,
      max: env.authRateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );
  app.use(
    '/api/v1',
    rateLimit({
      windowMs: env.rateLimitWindowMs,
      max: env.rateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Mount v1 routes
  app.use('/api/v1', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/org', orgRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/accounting', accountingRouter);
  app.use('/api/v1/vendors', vendorsRouter);
  app.use('/api/v1/procurement', procurementRouter);
  app.use('/api/v1/approvals', approvalsRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/customers', customersRouter);
  app.use('/api/v1/sales', salesRouter);
  app.use('/api/v1/invoices', invoicesRouter);
  app.use('/api/v1/payments', paymentsRouter);
  app.use('/api/v1/audit', auditRouter);
  app.use('/api/v1/notifications', notificationsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
