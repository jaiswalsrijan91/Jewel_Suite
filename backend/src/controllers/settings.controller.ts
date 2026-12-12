// backend/src/controllers/settings.controller.ts
import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile, execFileSync } from 'child_process';
import { settingsService } from '../services/settings.service.js';
import { amcService } from '../services/amc.service.js';
import { sendSuccess } from '../utils/response.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

export class SettingsController {
  // Shop Profile
  async getShopProfile(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const profile = settingsService.getShopProfile();
      sendSuccess(res, profile, 'Shop profile retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateShopProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateShopProfile(req.body, userId);
      sendSuccess(res, updated, 'Shop profile updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Shop Logo
  async uploadLogo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { base64Data, mimeType } = req.body;
      if (!base64Data || !mimeType) {
        throw new BadRequestError('Base64 image data and mimeType are required', 'MISSING_DATA');
      }
      const userId = req.user?.id;
      const result = settingsService.saveShopLogo(base64Data, mimeType, userId);
      sendSuccess(res, result, 'Shop logo uploaded successfully');
    } catch (err) {
      next(err);
    }
  }

  async getLogo(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const logoPath = settingsService.getShopLogoPath();
      if (!logoPath || !fs.existsSync(logoPath)) {
        throw new NotFoundError('Shop logo not found');
      }
      res.sendFile(logoPath);
    } catch (err) {
      next(err);
    }
  }

  // General Settings
  async getGeneralSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const settings = settingsService.getGeneralSettings();
      sendSuccess(res, settings, 'General settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateGeneralSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateGeneralSettings(req.body, userId);
      sendSuccess(res, updated, 'General settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Financial Year Settings
  async getFinancialYear(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const fy = settingsService.getFinancialYearSettings();
      sendSuccess(res, fy, 'Financial year settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateFinancialYear(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateFinancialYearSettings(req.body, userId);
      sendSuccess(res, updated, 'Financial year updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Billing Settings
  async getBillingSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const billing = settingsService.getBillingSettings();
      sendSuccess(res, billing, 'Billing settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateBillingSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateBillingSettings(req.body, userId);
      sendSuccess(res, updated, 'Billing settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // GST Settings
  async getGSTSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const gst = settingsService.getGSTSettings();
      sendSuccess(res, gst, 'GST settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateGSTSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateGSTSettings(req.body, userId);
      sendSuccess(res, updated, 'GST settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Payment Modes
  async getPaymentModes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const modes = settingsService.getPaymentModes(activeOnly);
      sendSuccess(res, modes, 'Payment modes retrieved');
    } catch (err) {
      next(err);
    }
  }

  async togglePaymentMode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code } = req.params;
      const { is_active } = req.body;
      if (typeof is_active !== 'boolean') {
        throw new BadRequestError("'is_active' boolean is required in request body", 'VALIDATION_ERROR');
      }
      const userId = req.user?.id;
      const updated = settingsService.togglePaymentMode(code, is_active, userId);
      sendSuccess(res, updated, `Payment mode '${code}' status updated`);
    } catch (err) {
      next(err);
    }
  }

  // Store Dealing Metals Configuration
  async getMetals(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const metals = settingsService.getStoreMetals(activeOnly);
      sendSuccess(res, metals, 'Store metals retrieved');
    } catch (err) {
      next(err);
    }
  }

  async toggleMetal(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code } = req.params;
      const { is_active } = req.body;
      if (typeof is_active !== 'boolean') {
        throw new BadRequestError("'is_active' boolean is required in request body", 'VALIDATION_ERROR');
      }
      const userId = req.user?.id;
      const updated = settingsService.toggleStoreMetal(code, is_active, userId);
      sendSuccess(res, updated, `Metal '${code}' status updated to ${is_active ? 'active' : 'inactive'}`);
    } catch (err) {
      next(err);
    }
  }

  async updateActiveMetals(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { enabled_metals } = req.body;
      const userId = req.user?.id;
      const updated = settingsService.updateActiveMetals(enabled_metals, userId);
      sendSuccess(res, updated, 'Active metals configuration updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Shop Receiving Accounts
  async getReceivingAccounts(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const accounts = settingsService.getReceivingAccounts();
      sendSuccess(res, accounts, 'Shop receiving accounts retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateReceivingAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateReceivingAccounts(req.body, userId);
      sendSuccess(res, updated, 'Shop receiving accounts updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Print Settings
  async getPrintSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const print = settingsService.getPrintSettings();
      sendSuccess(res, print, 'Print settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updatePrintSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updatePrintSettings(req.body, userId);
      sendSuccess(res, updated, 'Print settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // Invoice Columns & Optional Fields Configuration
  async getInvoiceColumns(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const columns = settingsService.getInvoiceColumnSettings();
      sendSuccess(res, columns, 'Invoice column settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateInvoiceColumns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateInvoiceColumnSettings(req.body, userId);
      sendSuccess(res, updated, 'Invoice column configuration updated successfully');
    } catch (err) {
      next(err);
    }
  }

  // AMC & License Information
  async getAMCStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const license = amcService.getLicenseStatus();
      sendSuccess(res, license, 'AMC license status retrieved');
    } catch (err) {
      next(err);
    }
  }

  // Database Info
  async getDatabaseInfo(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dbInfo = settingsService.getDatabaseInfo();
      sendSuccess(res, dbInfo, 'Database information retrieved');
    } catch (err) {
      next(err);
    }
  }

  // About Software Information
  async getAboutInfo(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const about = settingsService.getAboutInfo();
      sendSuccess(res, about, 'About software info retrieved');
    } catch (err) {
      next(err);
    }
  }

  // Security & Passwords Settings
  async getSecuritySettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const sec = settingsService.getSecuritySettings(userId);
      sendSuccess(res, sec, 'Security settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateSecuritySettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = await settingsService.updateSecuritySettings(req.body, userId);
      sendSuccess(res, updated, 'Security settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  async verifyConfigPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { password } = req.body;
      const isValid = settingsService.verifyConfigPassword(password || '');
      sendSuccess(res, { valid: isValid }, isValid ? 'Password verified successfully' : 'Incorrect store configuration password');
    } catch (err) {
      next(err);
    }
  }

  async verifyDisplayModePin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { pin } = req.body;
      const isValid = settingsService.verifyDisplayModePin(pin || '');
      sendSuccess(res, { valid: isValid }, isValid ? 'Display mode PIN verified successfully' : 'Incorrect display mode PIN');
    } catch (err) {
      next(err);
    }
  }

  // Business Operations & Modules Configuration (Retail, Wholesale, Girvi, Saving Schemes)
  async getModuleSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const modules = settingsService.getModuleSettings();
      sendSuccess(res, modules, 'Module settings retrieved');
    } catch (err) {
      next(err);
    }
  }

  async updateModuleSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.id;
      const updated = settingsService.updateModuleSettings(req.body, userId);
      sendSuccess(res, updated, 'Module settings updated successfully');
    } catch (err) {
      next(err);
    }
  }

  async toggleModule(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { module } = req.params;
      const { is_active } = req.body;
      const userId = req.user?.id;
      const updated = settingsService.toggleModule(module, is_active, userId);
      sendSuccess(res, updated, `Module ${module} status updated successfully`);
    } catch (err) {
      next(err);
    }
  }

  // Save a generated bill PDF to Downloads/JewelSuite-Bills and copy the PDF file to Windows Clipboard
  // so pressing Ctrl+V in WhatsApp Web / Desktop immediately attaches the actual PDF file!
  async stageWhatsAppPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { filename, pdfBase64 } = req.body || {};
      if (!pdfBase64 || typeof pdfBase64 !== 'string') {
        throw new BadRequestError('PDF data is required', 'MISSING_DATA');
      }

      const safeStem = String(filename || 'Jewel_Bill')
        .replace(/\.pdf$/i, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80) || 'Jewel_Bill';
      const finalName = `${safeStem}.pdf`;

      const billsDir = path.join(os.homedir(), 'Downloads', 'JewelSuite-Bills');
      fs.mkdirSync(billsDir, { recursive: true });
      const filePath = path.join(billsDir, finalName);

      const cleanBase64 = pdfBase64.replace(/^data:[^,]*,/i, '').replace(/\s+/g, '');
      const pdfBuffer = Buffer.from(cleanBase64, 'base64');
      if (pdfBuffer.length < 100) {
        throw new BadRequestError('Generated PDF appears empty or invalid', 'INVALID_PDF');
      }

      fs.writeFileSync(filePath, pdfBuffer);

      let clipboardCopied = false;
      if (process.platform === 'win32') {
        try {
          execFileSync(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:JEWEL_PDF_PATH'],
            {
              env: { ...process.env, JEWEL_PDF_PATH: filePath },
              windowsHide: true,
              timeout: 8000,
            }
          );
          clipboardCopied = true;
        } catch {
          clipboardCopied = false;
        }
      }

      sendSuccess(
        res,
        {
          filePath,
          filename: finalName,
          folderPath: billsDir,
          clipboardCopied,
        },
        clipboardCopied
          ? 'PDF saved and copied to clipboard for WhatsApp'
          : 'PDF saved to Downloads/JewelSuite-Bills'
      );
    } catch (err) {
      next(err);
    }
  }

  // Reveal a staged bill PDF inside Windows Explorer (strictly confined to Downloads/JewelSuite-Bills)
  async revealWhatsAppPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { filePath } = req.body || {};
      const billsDir = path.resolve(path.join(os.homedir(), 'Downloads', 'JewelSuite-Bills'));
      const resolved = typeof filePath === 'string' && filePath.trim()
        ? path.resolve(filePath)
        : billsDir;

      if (resolved !== billsDir && !resolved.startsWith(billsDir + path.sep)) {
        throw new BadRequestError('Access denied outside JewelSuite-Bills folder', 'INVALID_PATH');
      }

      if (process.platform === 'win32') {
        if (resolved !== billsDir && fs.existsSync(resolved)) {
          execFile('explorer.exe', [`/select,${resolved}`], { windowsHide: false });
        } else if (fs.existsSync(billsDir)) {
          execFile('explorer.exe', [billsDir], { windowsHide: false });
        }
      }

      sendSuccess(res, { opened: true }, 'Opened JewelSuite-Bills folder');
    } catch (err) {
      next(err);
    }
  }
}

export const settingsController = new SettingsController();
