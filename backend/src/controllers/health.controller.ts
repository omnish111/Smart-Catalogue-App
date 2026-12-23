import type { Request, Response } from 'express';
import { getDatabaseStatus } from '../config/db';
import { getIntegrationStatus } from '../config/env';

export function getHealth(_req: Request, res: Response): void {
  const status = getIntegrationStatus();
  res.status(200).json({
    status: 'ok',
    database: getDatabaseStatus(),
    storageProvider: status.storageProvider,
    integrations: status.integrations,
  });
}
