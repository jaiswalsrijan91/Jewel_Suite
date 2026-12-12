import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { sendSuccess } from '../utils/response.js';

export const whatsappRoutes = Router();

// All WhatsApp bill sharing endpoints require login (both Admin & Billing Staff allowed)
whatsappRoutes.use(requireAuth);

whatsappRoutes.get('/status', (_req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, whatsappService.getStatus(), 'WhatsApp status retrieved');
  } catch (err) {
    next(err);
  }
});

whatsappRoutes.post('/connect', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await whatsappService.connect();
    sendSuccess(res, status, 'WhatsApp connection initiated');
  } catch (err) {
    next(err);
  }
});

whatsappRoutes.post('/disconnect', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await whatsappService.disconnect();
    sendSuccess(res, status, 'WhatsApp disconnected');
  } catch (err) {
    next(err);
  }
});

whatsappRoutes.post('/send-pdf', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, pdfBase64, filename, caption } = req.body || {};
    const result = await whatsappService.sendPdfDocument({
      phone,
      pdfBase64,
      filename,
      caption,
    });
    sendSuccess(res, result, `Bill PDF (${result.filename}) sent to +${result.phone} on WhatsApp`);
  } catch (err) {
    next(err);
  }
});

whatsappRoutes.post('/send-text', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, message } = req.body || {};
    const result = await whatsappService.sendTextMessage({ phone, message });
    sendSuccess(res, result, `Bill message sent to +${result.phone} on WhatsApp`);
  } catch (err) {
    next(err);
  }
});
