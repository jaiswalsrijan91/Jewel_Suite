import { Request, Response, NextFunction } from 'express';
import { LicenseService } from '../services/license.service.js';

/**
 * Middleware ensuring:
 * 1. Safe Read-Only Mode: Historical data can ALWAYS be retrieved (GET requests are never blocked).
 * 2. Unlicensed / Hardware Mismatch: Blocks write operations (POST, PUT, DELETE, PATCH) if unactivated.
 * 3. License Expiry: Blocks new transactions after expiry while preserving all customer data.
 */
export function licenseGuard(req: Request, res: Response, next: NextFunction): void {
  // Always permit safe read operations
  if (req.method === 'GET' || req.method === 'OPTIONS' || req.method === 'HEAD') {
    return next();
  }

  // Always permit licensing endpoints and authentication
  const path = req.path.toLowerCase();
  if (
    path.startsWith('/license') ||
    path.startsWith('/auth') ||
    path.startsWith('/system')
  ) {
    return next();
  }

  // Check current license status
  const status = LicenseService.getStatus();

  if (status.is_expired) {
    res.status(403).json({
      success: false,
      error: {
        code: 'LICENSE_EXPIRED',
        message: 'Your Jewel Suite license has expired. The application is operating in safe read-only mode to preserve your business records. Please import a renewed license to record new transactions.',
        status,
      },
    });
    return;
  }

  if (!status.is_activated) {
    res.status(403).json({
      success: false,
      error: {
        code: 'UNLICENSED',
        message: status.message || 'Jewel Suite is not licensed on this computer.',
        status,
      },
    });
    return;
  }

  next();
}

