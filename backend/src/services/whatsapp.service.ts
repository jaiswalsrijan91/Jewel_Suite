import fs from 'fs';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  WASocket,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { config } from '../config/env.js';
import { BadRequestError } from '../utils/errors.js';

export type WhatsAppConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'QR_READY' | 'CONNECTED';

export interface WhatsAppStatusPayload {
  status: WhatsAppConnectionStatus;
  qrDataUrl: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  lastError: string | null;
}

class WhatsAppService {
  private sock: WASocket | null = null;
  private status: WhatsAppConnectionStatus = 'DISCONNECTED';
  private qrDataUrl: string | null = null;
  private connectedPhone: string | null = null;
  private connectedName: string | null = null;
  private lastError: string | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private isConnecting = false;
  private intentionalDisconnect = false;

  private getAuthDir(): string {
    const dir = path.join(config.dataDir, 'whatsapp-auth');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  private hasSavedCredentials(): boolean {
    try {
      return fs.existsSync(path.join(this.getAuthDir(), 'creds.json'));
    } catch {
      return false;
    }
  }

  getStatus(): WhatsAppStatusPayload {
    return {
      status: this.status,
      qrDataUrl: this.qrDataUrl,
      connectedPhone: this.connectedPhone,
      connectedName: this.connectedName,
      lastError: this.lastError,
    };
  }

  /**
   * Called once on server boot: if the shop already linked WhatsApp previously,
   * silently resume the session in the background without blocking startup.
   */
  autoResumeIfLinked(): void {
    if (this.hasSavedCredentials()) {
      this.connect().catch((err) => {
        console.warn('[WhatsApp] Background auto-resume skipped:', err?.message || err);
      });
    }
  }

  async connect(): Promise<WhatsAppStatusPayload> {
    if (this.status === 'CONNECTED' && this.sock) {
      return this.getStatus();
    }
    if (this.isConnecting || (this.status === 'QR_READY' && this.sock)) {
      return this.getStatus();
    }

    this.intentionalDisconnect = false;
    this.isConnecting = true;
    this.lastError = null;
    this.status = 'CONNECTING';

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      const authDir = this.getAuthDir();
      const { state, saveCreds } = await useMultiFileAuthState(authDir);

      let waVersion: [number, number, number] | undefined;
      try {
        const fetched = await fetchLatestBaileysVersion();
        waVersion = fetched.version;
      } catch {
        // Offline / fallback to bundled default version
      }

      const silentLogger = pino({ level: 'silent' });
      const sock = makeWASocket({
        ...(waVersion ? { version: waVersion } : {}),
        auth: state,
        logger: silentLogger,
        browser: Browsers.windows('Jewel Suite ERP'),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        connectTimeoutMs: 30000,
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        try {
          await saveCreds();
        } catch {
          // Ignore transient disk errors
        }
      });

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 220,
              margin: 1,
              color: { dark: '#111827', light: '#ffffff' },
            });
            this.status = 'QR_READY';
            this.lastError = null;
          } catch (err: any) {
            this.lastError = err?.message || 'Failed to render QR code';
          }
        }

        if (connection === 'open') {
          this.status = 'CONNECTED';
          this.qrDataUrl = null;
          this.lastError = null;
          this.reconnectAttempts = 0;
          const rawId = sock.user?.id || '';
          this.connectedPhone = rawId.split(':')[0].split('@')[0] || null;
          this.connectedName = sock.user?.name || 'WhatsApp Linked';
          console.log(`[WhatsApp] Connected as +${this.connectedPhone || 'unknown'} (${this.connectedName})`);
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          const errMessage = (lastDisconnect?.error as any)?.message || '';
          this.sock = null;
          this.qrDataUrl = null;

          if (this.intentionalDisconnect) {
            this.status = 'DISCONNECTED';
            return;
          }

          if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
            // Device was unlinked from phone — wipe saved auth so fresh QR can be scanned
            this.clearAuthDir();
            this.status = 'DISCONNECTED';
            this.connectedPhone = null;
            this.connectedName = null;
            this.lastError = 'WhatsApp unlinked from phone. Please scan QR again.';
            return;
          }

          // Stream restart required (515) right after scanning QR, or brief network drop -> auto reconnect
          const isRestartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
          if (isRestartRequired || this.reconnectAttempts < 4) {
            this.reconnectAttempts += 1;
            this.status = 'CONNECTING';
            this.reconnectTimer = setTimeout(() => {
              this.connect().catch(() => {});
            }, isRestartRequired ? 800 : 2500);
          } else {
            this.status = 'DISCONNECTED';
            this.lastError = errMessage || 'WhatsApp connection closed. Check internet & click Connect.';
          }
        }
      });

      return this.getStatus();
    } catch (err: any) {
      this.status = 'DISCONNECTED';
      this.lastError = err?.message || 'Failed to initialize WhatsApp connection';
      throw err;
    } finally {
      this.isConnecting = false;
    }
  }

  private clearAuthDir(): void {
    try {
      const authDir = path.join(config.dataDir, 'whatsapp-auth');
      if (fs.existsSync(authDir)) {
        fs.rmSync(authDir, { recursive: true, force: true });
      }
    } catch {
      // Non-fatal
    }
  }

  async disconnect(): Promise<WhatsAppStatusPayload> {
    this.intentionalDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {
        try {
          this.sock.end(undefined);
        } catch {}
      }
      this.sock = null;
    }

    this.clearAuthDir();
    this.status = 'DISCONNECTED';
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.connectedName = null;
    this.lastError = null;
    this.reconnectAttempts = 0;

    return this.getStatus();
  }

  private normalizePhoneDigits(rawPhone: string): string {
    let digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (digits.length === 10) {
      digits = `91${digits}`;
    }
    if (digits.length < 10 || digits.length > 15) {
      throw new BadRequestError('Please enter a valid 10-digit mobile number (e.g. 9876543210).', 'INVALID_PHONE');
    }
    return digits;
  }

  private async resolveTargetJid(rawPhone: string): Promise<{ jid: string; digits: string }> {
    if (this.status !== 'CONNECTED' || !this.sock) {
      throw new BadRequestError(
        'WhatsApp is not linked yet. Scan the QR code once to enable 1-click PDF auto-send.',
        'WHATSAPP_NOT_CONNECTED'
      );
    }

    const digits = this.normalizePhoneDigits(rawPhone);
    let jid = `${digits}@s.whatsapp.net`;

    try {
      const results = await this.sock.onWhatsApp(digits);
      const match = Array.isArray(results) ? results[0] : undefined;
      if (match && match.exists === false) {
        throw new BadRequestError(`+${digits} is not registered on WhatsApp.`, 'NUMBER_NOT_ON_WHATSAPP');
      }
      if (match?.jid) {
        jid = match.jid;
      }
    } catch (err: any) {
      if (err instanceof BadRequestError) throw err;
      // Fallback to standard JID if lookup transiently fails
    }

    return { jid, digits };
  }

  async sendPdfDocument(params: {
    phone: string;
    pdfBase64: string;
    filename?: string;
    caption?: string;
  }): Promise<{ sent: boolean; phone: string; filename: string; messageId?: string | null }> {
    const { jid, digits } = await this.resolveTargetJid(params.phone);

    if (!params.pdfBase64 || typeof params.pdfBase64 !== 'string') {
      throw new BadRequestError('PDF content is required.', 'MISSING_PDF');
    }

    const cleanBase64 = params.pdfBase64.replace(/^data:[^,]*,/i, '').replace(/\s+/g, '');
    const pdfBuffer = Buffer.from(cleanBase64, 'base64');
    if (pdfBuffer.length < 100) {
      throw new BadRequestError('Generated PDF is invalid or empty.', 'INVALID_PDF');
    }

    const safeStem =
      String(params.filename || 'Jewel_Bill')
        .replace(/\.pdf$/i, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80) || 'Jewel_Bill';
    const finalName = `${safeStem}.pdf`;

    const result = await this.sock!.sendMessage(jid, {
      document: pdfBuffer,
      mimetype: 'application/pdf',
      fileName: finalName,
      caption: params.caption?.trim() || undefined,
    });

    return {
      sent: true,
      phone: digits,
      filename: finalName,
      messageId: result?.key?.id || null,
    };
  }

  async sendTextMessage(params: {
    phone: string;
    message: string;
  }): Promise<{ sent: boolean; phone: string; messageId?: string | null }> {
    const { jid, digits } = await this.resolveTargetJid(params.phone);
    const text = String(params.message || '').trim();
    if (!text) {
      throw new BadRequestError('Message text is required.', 'MISSING_MESSAGE');
    }

    const result = await this.sock!.sendMessage(jid, { text });
    return {
      sent: true,
      phone: digits,
      messageId: result?.key?.id || null,
    };
  }
}

export const whatsappService = new WhatsAppService();
