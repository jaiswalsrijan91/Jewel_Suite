import { Router, Request, Response } from 'express';
import { LicenseService } from '../services/license.service.js';

export const licenseRoutes = Router();

/**
 * GET /api/license/status
 * Returns current licensing status and hardware fingerprint.
 */
licenseRoutes.get('/status', (_req: Request, res: Response) => {
  try {
    const status = LicenseService.getStatus();
    res.json({
      success: true,
      data: status,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: {
        code: 'LICENSE_ERROR',
        message: err.message || 'Failed to determine license status',
      },
    });
  }
});

/**
 * GET /api/license/device-request
 * Generates Device Request (.jsreq) JSON.
 */
licenseRoutes.get('/device-request', (_req: Request, res: Response) => {
  try {
    const deviceRequest = LicenseService.generateDeviceRequest();
    res.json({
      success: true,
      data: deviceRequest,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: {
        code: 'DEVICE_REQUEST_ERROR',
        message: err.message || 'Failed to generate device request',
      },
    });
  }
});

/**
 * POST /api/license/activate
 * Accepts .jslic JSON payload and activates the license.
 */
licenseRoutes.post('/activate', (req: Request, res: Response) => {
  try {
    const licenseData = req.body;
    if (!licenseData || !licenseData.format || !licenseData.hardware_fingerprint) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_LICENSE_PAYLOAD',
          message: 'Invalid license format. Expected JEWEL_SUITE_CUSTOMER_LICENSE.',
        },
      });
      return;
    }

    const result = LicenseService.activateLicense(licenseData);
    res.json({
      success: true,
      data: result,
      message: result.message,
    });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: {
        code: 'ACTIVATION_FAILED',
        message: err.message || 'License activation failed',
      },
    });
  }
});

/**
 * POST /api/license/deactivate
 * Deactivates current license.
 */
licenseRoutes.post('/deactivate', (_req: Request, res: Response) => {
  try {
    LicenseService.deactivate();
    res.json({
      success: true,
      message: 'License removed. System returned to unactivated state.',
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: {
        code: 'DEACTIVATION_ERROR',
        message: err.message || 'Failed to deactivate license',
      },
    });
  }
});

