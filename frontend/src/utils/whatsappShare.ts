import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { request } from '../services/api';
import { SalesInvoiceDetails } from '../services/sales';
import { PageSize, ShopProfile } from '../services/settings';
import { PurchaseBillDetails } from '../types';
import {
  formatCurrency,
  formatFineWeight,
  formatMakingRateLabel,
  formatMetalRate,
  formatWeight,
} from './precision';

declare global {
  interface Window {
    jewelDesktop?: {
      isElectron?: boolean;
      openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>;
      exportWhatsAppPdf?: (payload: {
        filename?: string;
        pageSize?: PageSize;
      }) => Promise<{
        success: boolean;
        filePath?: string;
        filename?: string;
        folderPath?: string;
        clipboardCopied?: boolean;
        pdfBase64?: string;
        error?: string;
      }>;
      revealFile?: (filePath: string) => Promise<{ success: boolean; error?: string }>;
    };
  }
}

export type WhatsAppEngineStatus = 'DISCONNECTED' | 'CONNECTING' | 'QR_READY' | 'CONNECTED';

export interface WhatsAppConnectionState {
  status: WhatsAppEngineStatus;
  qrDataUrl: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  lastError: string | null;
}

export interface StagedBillPdfResult {
  filename: string;
  filePath?: string;
  folderPath?: string;
  clipboardCopied: boolean;
  pdfBase64?: string;
  pdfBlob?: Blob;
  pdfFile?: File;
}

/**
 * Formats an ISO date (YYYY-MM-DD...) to Indian DD-MM-YYYY format.
 */
function formatIndianDate(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return String(raw).trim();
}

/**
 * Normalizes a phone number into digits suitable for wa.me links.
 * Defaults 10-digit Indian mobile numbers to country code 91.
 */
export function normalizeWhatsAppPhone(raw?: string | null): string {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  // Strip leading 0 for Indian STD / mobile numbers like 09628180970
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  // Ignore dummy/placeholder numbers shorter than 7 digits
  if (digits.length < 7) return '';
  // Auto-prepend India +91 for standard 10-digit mobile numbers
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

/**
 * Opens WhatsApp Web directly to the party's chat with pre-filled message
 * (skipping the wa.me redirect screen), or WhatsApp Desktop app when mode === 'APP'.
 * Uses Electron shell.openExternal when running inside the Windows desktop app.
 */
export async function openWhatsAppChat(
  rawPhone: string,
  message: string,
  mode: 'WEB' | 'APP' = 'WEB'
): Promise<void> {
  const normalizedPhone = normalizeWhatsAppPhone(rawPhone);
  const encodedText = encodeURIComponent(message);

  let url: string;
  if (mode === 'APP') {
    url = normalizedPhone
      ? `whatsapp://send?phone=${normalizedPhone}&text=${encodedText}`
      : `whatsapp://send?text=${encodedText}`;
  } else {
    url = normalizedPhone
      ? `https://web.whatsapp.com/send?phone=${normalizedPhone}&text=${encodedText}`
      : `https://web.whatsapp.com/`;
  }

  if (window.jewelDesktop?.openExternal) {
    try {
      const res = await window.jewelDesktop.openExternal(url);
      if (res?.success) return;
    } catch {
      // Fallback to window.open below
    }
  }
  window.open(url, 'jewel_whatsapp_web', 'noopener,noreferrer');
}

/**
 * Generates a real PDF of the currently previewed bill (Customer Copy only),
 * saves it to Downloads/JewelSuite-Bills/<BILL>.pdf, and copies the actual PDF file
 * onto the Windows Clipboard so Ctrl+V in WhatsApp attaches the PDF directly!
 */
export async function generateAndStageBillPdf(
  documentNumber: string,
  pageSize: PageSize = 'A4'
): Promise<StagedBillPdfResult> {
  const safeStem =
    String(documentNumber || 'Jewel_Bill')
      .replace(/\.pdf$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'Jewel_Bill';
  const filename = `${safeStem}.pdf`;

  const targetNode = document.querySelector<HTMLElement>(
    '.print-modal-backdrop .printable-tax-invoice:not(.print-only-extra-copy), ' +
      '.print-modal-backdrop .printable-quotation-slip:not(.print-only-extra-copy), ' +
      '.modal-backdrop .printable-quotation-slip:not(.print-only-extra-copy), ' +
      '.modal-backdrop .invoice-print-container:not(.print-only-extra-copy)'
  );

  if (!targetNode) {
    throw new Error('Could not find the rendered bill preview on screen.');
  }

  // PATH A: Native Electron Desktop App — 100% crisp vector Chromium printToPDF()
  if (window.jewelDesktop?.exportWhatsAppPdf) {
    const styleId = 'jewel-dynamic-print-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const pageRule =
      pageSize === 'A5'
        ? '@page { size: A5 portrait; margin: 4mm 4mm; }'
        : pageSize === 'THERMAL'
          ? '@page { size: 80mm auto; margin: 2mm 2mm; }'
          : '@page { size: A4 portrait; margin: 6mm 6mm; }';
    styleEl.textContent = `@media print { ${pageRule} }`;
    document.body.dataset.printSize = pageSize;

    const existingRoot = document.getElementById('jewel-print-root');
    if (existingRoot) existingRoot.remove();

    const printRoot = document.createElement('div');
    printRoot.id = 'jewel-print-root';
    printRoot.appendChild(targetNode.cloneNode(true));
    document.body.appendChild(printRoot);
    document.body.classList.add('jewel-clean-print-mode');

    try {
      const res = await window.jewelDesktop.exportWhatsAppPdf({ filename, pageSize });
      if (!res?.success) {
        throw new Error(res?.error || 'Electron PDF generation failed');
      }
      return {
        filename: res.filename || filename,
        filePath: res.filePath,
        folderPath: res.folderPath,
        clipboardCopied: Boolean(res.clipboardCopied),
        pdfBase64: res.pdfBase64,
      };
    } finally {
      document.body.classList.remove('jewel-clean-print-mode');
      const root = document.getElementById('jewel-print-root');
      if (root) root.remove();
    }
  }

  // PATH B: Chrome / Edge Browser — clone into an unclipped offscreen print container matching @media print
  // (exact A4 720px print width, 16px print root font-size, crisp #000000 bold text & black table borders)
  // so WhatsApp Bill PDFs look 100% identical to Print PDFs!
  const renderWidthPx = pageSize === 'THERMAL' ? 290 : pageSize === 'A5' ? 530 : 720;

  const offscreenHost = document.createElement('div');
  offscreenHost.className = 'jewel-pdf-print-clone';
  offscreenHost.style.position = 'fixed';
  offscreenHost.style.left = '-10000px';
  offscreenHost.style.top = '0';
  offscreenHost.style.width = `${renderWidthPx}px`;
  offscreenHost.style.height = 'auto';
  offscreenHost.style.maxHeight = 'none';
  offscreenHost.style.overflow = 'visible';
  offscreenHost.style.background = '#ffffff';
  offscreenHost.style.padding = '0';
  offscreenHost.style.margin = '0';
  offscreenHost.style.zIndex = '-1';
  offscreenHost.style.pointerEvents = 'none';

  const clone = targetNode.cloneNode(true) as HTMLElement;
  clone.style.display = 'block';
  clone.style.width = '100%';
  clone.style.maxWidth = '100%';
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.overflow = 'visible';
  const isCompactClone =
    clone.classList.contains('is-compact-bill-format') ||
    clone.classList.contains('is-khata-slip-format');
  clone.style.padding =
    pageSize === 'THERMAL' ? '6px 4px' : isCompactClone ? '6px 10px' : '12px 14px';
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.background = '#ffffff';

  offscreenHost.appendChild(clone);
  document.body.appendChild(offscreenHost);

  // Temporarily lock root font-size to 16px (matching @media print) during offscreen capture
  const prevRootFontSize = document.documentElement.style.fontSize;
  document.documentElement.style.fontSize = '16px';

  // Ensure no inner wrapper (like .print-table-wrapper or summary grids) clips or scrolls in capture
  clone.querySelectorAll<HTMLElement>('*').forEach((child) => {
    const cs = window.getComputedStyle(child);
    if (cs.overflow === 'auto' || cs.overflow === 'scroll' || cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
      child.style.overflow = 'visible';
      child.style.overflowY = 'visible';
      child.style.overflowX = 'visible';
      child.style.maxHeight = 'none';
      child.style.height = 'auto';
    }
  });

  let canvas: HTMLCanvasElement;
  try {
    // Allow layout & fonts to settle for 2 frames before measuring full scrollHeight
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const fullWidth = Math.ceil(offscreenHost.scrollWidth);
    const fullHeight = Math.ceil(offscreenHost.scrollHeight);

    canvas = await html2canvas(offscreenHost, {
      scale: 2.5,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: fullWidth,
      height: fullHeight,
      windowWidth: fullWidth,
      windowHeight: fullHeight,
      scrollX: 0,
      scrollY: 0,
    });
  } finally {
    document.documentElement.style.fontSize = prevRootFontSize;
    offscreenHost.remove();
  }

  const imgData = canvas.toDataURL('image/png');

  const pageWidthMm = pageSize === 'A5' ? 148 : pageSize === 'THERMAL' ? 80 : 210;
  const standardMaxHeightMm = pageSize === 'A5' ? 210 : pageSize === 'THERMAL' ? 297 : 297;
  const marginMm = pageSize === 'THERMAL' ? 2 : 5;
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const contentHeightMm = (canvas.height * usableWidthMm) / canvas.width;

  // Dynamically size PDF height to match the bill's exact data height (no clipping & no empty half-page!).
  // If a very long bill exceeds 1 standard page, paginate cleanly across standard A4/A5 sheets.
  const fitsSingleSheet =
    pageSize === 'THERMAL' || contentHeightMm <= standardMaxHeightMm - marginMm * 2;
  const targetPageHeightMm = fitsSingleSheet
    ? Math.max(95, Math.ceil(contentHeightMm + marginMm * 2 + 2))
    : standardMaxHeightMm;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageWidthMm, targetPageHeightMm],
    compress: true,
  });

  const usableHeightMm = targetPageHeightMm - marginMm * 2;

  if (fitsSingleSheet) {
    pdf.addImage(imgData, 'PNG', marginMm, marginMm, usableWidthMm, contentHeightMm);
  } else {
    let remainingHeight = contentHeightMm;
    let positionY = marginMm;
    pdf.addImage(imgData, 'PNG', marginMm, positionY, usableWidthMm, contentHeightMm);
    remainingHeight -= usableHeightMm;
    while (remainingHeight > 1) {
      positionY -= usableHeightMm;
      pdf.addPage([pageWidthMm, targetPageHeightMm], 'portrait');
      pdf.addImage(imgData, 'PNG', marginMm, positionY, usableWidthMm, contentHeightMm);
      remainingHeight -= usableHeightMm;
    }
  }

  const pdfBlob = pdf.output('blob');
  const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
  const rawDataUri = pdf.output('datauristring');
  const pdfBase64 = rawDataUri.includes(',')
    ? rawDataUri.slice(rawDataUri.indexOf(',') + 1)
    : rawDataUri;

  // Stage onto local Windows Downloads\JewelSuite-Bills & copy the PDF file onto Windows Clipboard!
  try {
    const staged = await request<{
      filePath: string;
      filename: string;
      folderPath: string;
      clipboardCopied: boolean;
    }>('/api/settings/whatsapp-pdf', {
      method: 'POST',
      body: JSON.stringify({
        filename,
        pdfBase64,
      }),
    });

    return {
      filename: staged.filename || filename,
      filePath: staged.filePath,
      folderPath: staged.folderPath,
      clipboardCopied: Boolean(staged.clipboardCopied),
      pdfBase64,
      pdfBlob,
      pdfFile,
    };
  } catch {
    // Fallback: return base64 directly without blocking
    return {
      filename,
      clipboardCopied: false,
      pdfBase64,
      pdfBlob,
      pdfFile,
    };
  }
}

/**
 * Direct WhatsApp Linked-Device Engine API (zero Ctrl+V, real PDF auto-attach & send)
 */
export async function getWhatsAppEngineStatus(): Promise<WhatsAppConnectionState> {
  return request<WhatsAppConnectionState>('/api/whatsapp/status');
}

export async function connectWhatsAppEngine(): Promise<WhatsAppConnectionState> {
  return request<WhatsAppConnectionState>('/api/whatsapp/connect', { method: 'POST' });
}

export async function disconnectWhatsAppEngine(): Promise<WhatsAppConnectionState> {
  return request<WhatsAppConnectionState>('/api/whatsapp/disconnect', { method: 'POST' });
}

export async function sendBillPdfDirectlyViaWhatsApp(params: {
  phone: string;
  documentNumber: string;
  pageSize?: PageSize;
  caption?: string;
}): Promise<{
  sent: boolean;
  phone: string;
  filename: string;
  filePath?: string;
  pdfBlob?: Blob;
}> {
  const staged = await generateAndStageBillPdf(params.documentNumber, params.pageSize || 'A4');
  if (!staged.pdfBase64) {
    throw new Error('Could not capture PDF binary for direct WhatsApp send.');
  }
  const res = await request<{
    sent: boolean;
    phone: string;
    filename: string;
    messageId?: string | null;
  }>('/api/whatsapp/send-pdf', {
    method: 'POST',
    body: JSON.stringify({
      phone: params.phone,
      pdfBase64: staged.pdfBase64,
      filename: staged.filename,
      caption: params.caption || '',
    }),
  });
  return {
    ...res,
    filePath: staged.filePath,
    pdfBlob: staged.pdfBlob,
  };
}

export async function sendBillTextDirectlyViaWhatsApp(params: {
  phone: string;
  message: string;
}): Promise<{ sent: boolean; phone: string }> {
  return request<{ sent: boolean; phone: string }>('/api/whatsapp/send-text', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

/**
 * Reveals the staged PDF file in Windows File Explorer.
 */
export async function revealStagedBillPdf(filePath?: string): Promise<void> {
  if (window.jewelDesktop?.revealFile && filePath) {
    await window.jewelDesktop.revealFile(filePath);
    return;
  }
  await request('/api/settings/whatsapp-pdf/reveal', {
    method: 'POST',
    body: JSON.stringify({ filePath: filePath || '' }),
  }).catch(() => {});
}

/**
 * Builds a concise WhatsApp caption to accompany an attached Bill PDF.
 */
export function buildWhatsAppPdfCaption(
  documentNumber?: string,
  partyName?: string | null,
  shopName?: string | null
): string {
  const shop = (shopName || 'JEWEL SUITE').toUpperCase();
  const party = partyName ? `Dear ${partyName}, ` : '';
  return `${party}Please find attached your Bill *${documentNumber || ''}* from *${shop}*. Thank you!`;
}

/**
 * Builds a clean, structured WhatsApp bill summary for Sales & Wholesale Invoices.
 */
export function buildSalesInvoiceWhatsAppText(
  invoice: SalesInvoiceDetails,
  shopProfile?: ShopProfile | null
): string {
  const isWholesale =
    invoice.customer_type === 'WHOLESALE' ||
    ((invoice.items || []).length > 0 &&
      (invoice.items || []).every((it) => Number(it.rate_per_gram ?? it.metal_rate ?? 0) === 0));
  const isGst =
    !isWholesale && (Number(invoice.gst_rate || 0) > 0 || Number(invoice.gst_amount || 0) > 0);

  const shopName = (shopProfile?.name || 'JEWEL SUITE').toUpperCase();
  const docTitle = isWholesale
    ? 'WHOLESALE MEMO (FINE TO FINE)'
    : isGst
      ? 'TAX INVOICE (GST)'
      : 'SALES BILL';

  const billDate = formatIndianDate(invoice.invoice_date);
  const lines: string[] = [];

  lines.push(`*${shopName}*`);
  if (shopProfile?.phone) lines.push(`Phone: ${shopProfile.phone}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*${docTitle}*`);
  lines.push(`Bill No: *${invoice.invoice_number}*${invoice.status === 'DRAFT' ? ' (DRAFT)' : ''}`);
  if (billDate) lines.push(`Date: ${billDate}`);
  lines.push(`Party: *${invoice.customer_name || 'Walk-in Customer'}*`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  // Items
  const items = invoice.items || [];
  if (items.length > 0) {
    lines.push(`*ITEMS (${items.length}):*`);
    items.forEach((it, idx) => {
      const gross = Number(it.gross_weight || 0);
      const less = Number(it.less_weight || 0);
      const net = Number(it.net_weight || Math.max(0, gross - less));
      const tunch = Number(it.tunch_percent || 0);
      const pureFine = Number(it.fine_weight || (net * tunch) / 100);
      const badla = Number(it.badla_percent ?? 0);
      const waste = Number(it.wastage_percent ?? 0);
      const addWt = Number(it.wastage_weight ?? ((pureFine * badla) / 100 + (net * waste) / 100));
      const billableFine = Number(it.billable_weight ?? (addWt !== 0 ? Math.max(0, pureFine + addWt) : pureFine));
      const metalRate = Number(it.rate_per_gram ?? it.metal_rate ?? 0);
      const makingCharge = Number(it.making_charge ?? it.making_charges ?? 0);
      const makingLabel = formatMakingRateLabel({
        making_rate: it.making_rate,
        making_charge_type: it.making_charge_type,
        making_charge: makingCharge,
        pieces: it.pieces,
      });
      const itemTotal = Number(it.item_amount ?? it.item_total ?? 0);

      lines.push(`${idx + 1}. *${it.item_name || (it as any).product_name || 'Jewellery Item'}*`);
      const parts: string[] = [`Net: ${formatWeight(net, 3)}g`];
      if (tunch > 0) parts.push(`Tunch: ${tunch.toFixed(2)}%`);
      if (billableFine > 0) parts.push(`Fine: ${formatFineWeight(billableFine, 3)}g`);
      if (!isWholesale && metalRate > 0) parts.push(`Rate: ₹${formatMetalRate(metalRate)}/g`);
      if (makingLabel !== '-') parts.push(`MC: ${makingLabel}`);
      if (!isWholesale && itemTotal > 0) parts.push(`Amt: *${formatCurrency(itemTotal)}*`);
      lines.push(`   ${parts.join(' | ')}`);
    });
  }

  // Exchange / Old Metal Return
  const exItems = invoice.exchange?.items || [];
  const totalExchFine = Number(invoice.exchange?.total_fine_weight || 0);
  if (exItems.length > 0) {
    lines.push(`--------------------`);
    lines.push(`*OLD METAL RETURN / EXCHANGE (${exItems.length}):*`);
    exItems.forEach((ex: any, exIdx: number) => {
      const exNet = Number(ex.net_weight || Math.max(0, Number(ex.gross_weight || 0) - Number(ex.less_weight || 0)));
      const exTunch = Number(ex.tunch_percent || 0);
      const exFine = Number(ex.fine_weight || (exNet * exTunch) / 100);
      const exParts: string[] = [`Net: ${formatWeight(exNet, 3)}g`];
      if (exTunch > 0) exParts.push(`Tunch: ${exTunch.toFixed(2)}%`);
      exParts.push(`Fine: ${formatFineWeight(exFine, 3)}g`);
      lines.push(
        `${exIdx + 1}. *${ex.item_name || 'Old Metal Scrap'}* — ${exParts.join(' | ')}`
      );
    });
    lines.push(
      `Total Return Deducted: *−${formatFineWeight(totalExchFine, 3)}g Fine*` +
        (!isWholesale && Number(invoice.exchange?.total_exchange_value || 0) > 0
          ? ` (− ${formatCurrency(invoice.exchange.total_exchange_value)})`
          : '')
    );
  }

  // Totals & Settlement
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  const netPayable = Number(invoice.net_payable ?? invoice.grand_total ?? 0);
  const amtPaid = Number(invoice.amount_paid || 0);
  const balDue = Number(invoice.balance_amount || 0);

  if (isWholesale && (items.length > 0 || totalExchFine > 0)) {
    const isSilverName = (n?: string) => (n || '').toUpperCase().includes('SILVER');
    const calcItemFine = (it: any) => {
      const g = Number(it.gross_weight || 0);
      const l = Number(it.less_weight || 0);
      const n = Number(it.net_weight || Math.max(0, g - l));
      const t = Number(it.tunch_percent || 0);
      const pf = Number(it.fine_weight || (n * t) / 100);
      const b = Number(it.badla_percent ?? 0);
      const w = Number(it.wastage_percent ?? 0);
      const add = Number(it.wastage_weight ?? ((pf * b) / 100 + (n * w) / 100));
      return Number(it.billable_weight ?? (add !== 0 ? Math.max(0, pf + add) : pf));
    };

    const goldSaleFine = items.filter((it) => !isSilverName(it.metal_name)).reduce((s, it) => s + calcItemFine(it), 0);
    const silverSaleFine = items.filter((it) => isSilverName(it.metal_name)).reduce((s, it) => s + calcItemFine(it), 0);
    const goldExchFine = exItems.filter((ex: any) => !isSilverName(ex.metal_name)).reduce((s: number, ex: any) => s + Number(ex.fine_weight || 0), 0);
    const silverExchFine = exItems.filter((ex: any) => isSilverName(ex.metal_name)).reduce((s: number, ex: any) => s + Number(ex.fine_weight || 0), 0);

    const hasBothMetals = (goldSaleFine > 0.0005 || goldExchFine > 0.0005) && (silverSaleFine > 0.0005 || silverExchFine > 0.0005);

    if (hasBothMetals) {
      const netGoldBillFine = goldSaleFine - goldExchFine;
      const netSilverBillFine = silverSaleFine - silverExchFine;
      if (goldExchFine > 0.0005) {
        lines.push(`Gold Sale Fine: ${formatFineWeight(goldSaleFine, 3)}g − Return: ${formatFineWeight(goldExchFine, 3)}g`);
      }
      lines.push(
        `${netGoldBillFine >= 0 ? 'Gold Billable Fine' : 'Gold Excess Return (Jama)'}: *${formatFineWeight(Math.abs(netGoldBillFine), 3)}g*`
      );
      if (silverExchFine > 0.0005) {
        lines.push(`Silver Sale Fine: ${formatFineWeight(silverSaleFine, 3)}g − Return: ${formatFineWeight(silverExchFine, 3)}g`);
      }
      lines.push(
        `${netSilverBillFine >= 0 ? 'Silver Billable Fine' : 'Silver Excess Return (Jama)'}: *${formatFineWeight(Math.abs(netSilverBillFine), 3)}g*`
      );
    } else {
      const totalSaleFine = goldSaleFine + silverSaleFine;
      const netBillFine = totalSaleFine - totalExchFine;
      if (totalExchFine > 0.0005) {
        if (totalSaleFine > 0.0005) {
          lines.push(`Sale Fine Wt: ${formatFineWeight(totalSaleFine, 3)}g`);
        }
        lines.push(`Less Return / Exchange: −${formatFineWeight(totalExchFine, 3)}g`);
      }
      lines.push(
        `${netBillFine >= -0.0005 ? 'Total Billable Fine' : 'Excess Return Fine (Jama)'}: *${formatFineWeight(Math.abs(netBillFine), 3)}g*`
      );
    }
  }

  const goldCutActive =
    Number(invoice.gold_rate_cut_rate || 0) > 0 && Math.abs(Number(invoice.gold_rate_cut_weight || 0)) > 0.0005;
  const silverCutActive =
    Number(invoice.silver_rate_cut_rate || 0) > 0 && Math.abs(Number(invoice.silver_rate_cut_weight || 0)) > 0.0005;

  if (goldCutActive) {
    lines.push(
      `Gold Bhav Cut: *−${formatFineWeight(Math.abs(Number(invoice.gold_rate_cut_weight || 0)), 3)}g @ ₹${formatMetalRate(invoice.gold_rate_cut_rate || 0)}/g = ${formatCurrency(invoice.gold_rate_cut_amount || 0)}*`
    );
  }
  if (silverCutActive) {
    lines.push(
      `Silver Bhav Cut: *−${formatFineWeight(Math.abs(Number(invoice.silver_rate_cut_weight || 0)), 3)}g @ ₹${formatMetalRate(invoice.silver_rate_cut_rate || 0)}/g = ${formatCurrency(invoice.silver_rate_cut_amount || 0)}*`
    );
  }

  if (isWholesale && (items.length > 0 || totalExchFine > 0 || goldCutActive || silverCutActive)) {
    const paidMetalFine = (invoice.payments || [])
      .filter((p) => p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER')
      .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
    if (paidMetalFine > 0.0005) {
      lines.push(`Less Fine Metal Paid: −${formatFineWeight(paidMetalFine, 3)}g`);
    }
    const saleFineSum = items.reduce((s, it) => {
      const g = Number(it.gross_weight || 0);
      const l = Number(it.less_weight || 0);
      const n = Number(it.net_weight || Math.max(0, g - l));
      const t = Number(it.tunch_percent || 0);
      const pf = Number(it.fine_weight || (n * t) / 100);
      const b = Number(it.badla_percent ?? 0);
      const w = Number(it.wastage_percent ?? 0);
      const add = Number(it.wastage_weight ?? ((pf * b) / 100 + (n * w) / 100));
      return s + Number(it.billable_weight ?? (add !== 0 ? Math.max(0, pf + add) : pf));
    }, 0);
    const cutFineSum =
      (goldCutActive ? Number(invoice.gold_rate_cut_weight || 0) : 0) +
      (silverCutActive ? Number(invoice.silver_rate_cut_weight || 0) : 0);
    const priorFineSum =
      Number(invoice.previous_gold_balance || 0) + Number(invoice.previous_silver_balance || 0);
    const remFine = priorFineSum + saleFineSum - totalExchFine - paidMetalFine - cutFineSum;
    if (goldCutActive || silverCutActive || paidMetalFine > 0.0005) {
      lines.push(
        `Remaining Fine Balance: *${Math.abs(remFine) <= 0.0005 ? '0.000g (SETTLED)' : `${formatFineWeight(Math.abs(remFine), 3)}g (${remFine > 0 ? 'BAAKI' : 'JAMA'})`}*`
      );
    }
  }

  if (isGst && Number(invoice.gst_amount || 0) > 0) {
    lines.push(`GST (${invoice.gst_rate}%): ${formatCurrency(invoice.gst_amount)}`);
  }
  lines.push(`Net Payable: *${formatCurrency(netPayable)}*`);
  if (amtPaid > 0) {
    lines.push(`Paid: *${formatCurrency(amtPaid)}*`);
  }
  if (balDue > 0.01) {
    lines.push(`Bill Balance Due: *${formatCurrency(balDue)}*`);
  } else if (netPayable >= 0) {
    lines.push(`Payment Status: *SETTLED / PAID*`);
  }

  // Party Khata Summary (if available)
  const hasCashKhata =
    invoice.previous_balance !== undefined &&
    invoice.closing_balance !== undefined &&
    (Math.abs(Number(invoice.previous_balance || 0)) > 0.01 || Math.abs(Number(invoice.closing_balance || 0)) > 0.01);
  const hasGoldKhata =
    invoice.previous_gold_balance !== undefined &&
    invoice.closing_gold_balance !== undefined &&
    (Math.abs(Number(invoice.previous_gold_balance || 0)) > 0.0005 || Math.abs(Number(invoice.closing_gold_balance || 0)) > 0.0005);
  const hasSilverKhata =
    invoice.previous_silver_balance !== undefined &&
    invoice.closing_silver_balance !== undefined &&
    (Math.abs(Number(invoice.previous_silver_balance || 0)) > 0.0005 || Math.abs(Number(invoice.closing_silver_balance || 0)) > 0.0005);

  if (hasCashKhata || hasGoldKhata || hasSilverKhata) {
    lines.push(`--------------------`);
    lines.push(`*PARTY KHATA SUMMARY (${billDate}):*`);
    if (hasCashKhata) {
      const prev = Number(invoice.previous_balance || 0);
      const close = Number(invoice.closing_balance || 0);
      lines.push(
        `Cash: Old ${formatCurrency(Math.abs(prev))} (${prev > 0 ? 'Baaki' : prev < 0 ? 'Jama' : 'Nil'}) → Closing *${formatCurrency(Math.abs(close))} (${close > 0 ? 'BAAKI' : close < 0 ? 'JAMA' : 'NIL'})*`
      );
    }
    if (hasGoldKhata) {
      const prevG = Number(invoice.previous_gold_balance || 0);
      const closeG = Number(invoice.closing_gold_balance || 0);
      lines.push(
        `Gold Fine: Old ${formatFineWeight(Math.abs(prevG), 3)}g → Closing *${formatFineWeight(Math.abs(closeG), 3)}g (${closeG > 0 ? 'BAAKI' : closeG < 0 ? 'JAMA' : 'NIL'})*`
      );
    }
    if (hasSilverKhata) {
      const prevS = Number(invoice.previous_silver_balance || 0);
      const closeS = Number(invoice.closing_silver_balance || 0);
      lines.push(
        `Silver Fine: Old ${formatFineWeight(Math.abs(prevS), 3)}g → Closing *${formatFineWeight(Math.abs(closeS), 3)}g (${closeS > 0 ? 'BAAKI' : closeS < 0 ? 'JAMA' : 'NIL'})*`
      );
    }
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`Thank you for your business — *${shopName}*`);
  return lines.join('\n');
}

/**
 * Builds a clean WhatsApp voucher summary for Purchase Bills.
 */
export function buildPurchaseBillWhatsAppText(
  bill: PurchaseBillDetails,
  shopProfile?: ShopProfile | null
): string {
  const isFine = bill.purchase_mode === 'FINE_TO_FINE';
  const shopName = (shopProfile?.name || 'JEWEL SUITE').toUpperCase();
  const billDate = formatIndianDate(bill.purchase_date);
  const lines: string[] = [];

  lines.push(`*${shopName}*`);
  if (shopProfile?.phone) lines.push(`Phone: ${shopProfile.phone}`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`*${isFine ? 'PURCHASE VOUCHER (FINE TO FINE)' : 'PURCHASE INWARD VOUCHER'}*`);
  lines.push(`Voucher No: *${bill.purchase_number}*${bill.status === 'DRAFT' ? ' (DRAFT)' : ''}`);
  if (billDate) lines.push(`Date: ${billDate}`);
  lines.push(`Supplier: *${bill.supplier_name || 'Supplier'}*`);
  lines.push(`━━━━━━━━━━━━━━━━━━━━`);

  const items = bill.items || [];
  if (items.length > 0) {
    lines.push(`*ITEMS (${items.length}):*`);
    items.forEach((it, idx) => {
      const dispFine = Number((it as any).billable_weight ?? it.fine_weight ?? 0);
      const mcLabel = formatMakingRateLabel({
        making_rate: (it as any).making_rate,
        making_charge_type: (it as any).making_charge_type,
        making_charge: it.making_charge,
        pieces: (it as any).pieces,
      });
      lines.push(`${idx + 1}. *${it.item_name || it.product_name}* (${it.metal_name})`);
      const parts: string[] = [
        `Net: ${formatWeight(it.net_weight, 3)}g`,
        `Tunch: ${it.tunch_percent}%`,
        `Fine: ${formatFineWeight(dispFine, 3)}g`,
      ];
      if (!isFine && it.rate_per_gram > 0) parts.push(`Rate: ₹${formatMetalRate(it.rate_per_gram)}/g`);
      if (mcLabel !== '-') parts.push(`MC: ${mcLabel}`);
      parts.push(`Amt: *${formatCurrency(it.item_amount)}*`);
      lines.push(`   ${parts.join(' | ')}`);
    });
  }

  const purExchFine = Number(bill.exchange_gold_fine || 0) + Number(bill.exchange_silver_fine || 0);
  if (purExchFine > 0.0005) {
    lines.push(`--------------------`);
    lines.push(
      `Old Metal Return / Exchange: *−${formatFineWeight(purExchFine, 3)}g Fine*` +
        (!isFine && Number(bill.exchange_amount || 0) > 0 ? ` (− ${formatCurrency(bill.exchange_amount)})` : '')
    );
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  if (isFine && (items.length > 0 || purExchFine > 0.0005)) {
    const totalInwardFine = items.reduce(
      (s, it) => s + Number((it as any).billable_weight ?? it.fine_weight ?? 0),
      0
    );
    const netPurFine = totalInwardFine - purExchFine;
    if (purExchFine > 0.0005) {
      if (totalInwardFine > 0.0005) {
        lines.push(`Inward Fine Wt: ${formatFineWeight(totalInwardFine, 3)}g`);
      }
      lines.push(`Less Return / Exchange: −${formatFineWeight(purExchFine, 3)}g`);
    }
    lines.push(`Total Billable Fine: *${formatFineWeight(Math.abs(netPurFine), 3)}g*`);
  }
  if (Number(bill.gold_rate_cut_rate || 0) > 0 && Math.abs(Number(bill.gold_rate_cut_weight || 0)) > 0.0005) {
    lines.push(
      `Gold Bhav Cut: *−${formatFineWeight(Math.abs(Number(bill.gold_rate_cut_weight || 0)), 3)}g @ ₹${formatMetalRate(bill.gold_rate_cut_rate || 0)}/g = ${formatCurrency(bill.gold_rate_cut_amount || 0)}*`
    );
  }
  if (Number(bill.silver_rate_cut_rate || 0) > 0 && Math.abs(Number(bill.silver_rate_cut_weight || 0)) > 0.0005) {
    lines.push(
      `Silver Bhav Cut: *−${formatFineWeight(Math.abs(Number(bill.silver_rate_cut_weight || 0)), 3)}g @ ₹${formatMetalRate(bill.silver_rate_cut_rate || 0)}/g = ${formatCurrency(bill.silver_rate_cut_amount || 0)}*`
    );
  }
  lines.push(`Net Payable: *${formatCurrency(bill.net_payable ?? bill.grand_total)}*`);
  if (Number(bill.amount_paid || 0) > 0) {
    lines.push(`Paid: *${formatCurrency(bill.amount_paid)}*`);
  }
  lines.push(`Balance: *${formatCurrency(bill.balance_amount)}*`);

  if (bill.closing_balance !== undefined || bill.closing_gold_balance !== undefined || bill.closing_silver_balance !== undefined) {
    lines.push(`--------------------`);
    lines.push(`*SUPPLIER KHATA CLOSING (${billDate}):*`);
    if (bill.closing_balance !== undefined && Math.abs(Number(bill.closing_balance || 0)) > 0.01) {
      const c = Number(bill.closing_balance || 0);
      lines.push(`Cash: *${formatCurrency(Math.abs(c))} (${c > 0 ? 'JAMA' : 'BAAKI'})*`);
    }
    if (bill.closing_gold_balance !== undefined && Math.abs(Number(bill.closing_gold_balance || 0)) > 0.0005) {
      const g = Number(bill.closing_gold_balance || 0);
      lines.push(`Gold Fine: *${formatFineWeight(Math.abs(g), 3)}g (${g > 0 ? 'JAMA' : 'BAAKI'})*`);
    }
    if (bill.closing_silver_balance !== undefined && Math.abs(Number(bill.closing_silver_balance || 0)) > 0.0005) {
      const s = Number(bill.closing_silver_balance || 0);
      lines.push(`Silver Fine: *${formatFineWeight(Math.abs(s), 3)}g (${s > 0 ? 'JAMA' : 'BAAKI'})*`);
    }
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`Issued by *${shopName}*`);
  return lines.join('\n');
}

/**
 * Builds a clean WhatsApp quotation message for Estimates.
 */
export function buildEstimateWhatsAppText(
  estimate: {
    estimate_number: string;
    estimate_date: string;
    valid_until?: string;
    customer_name?: string;
    item_name: string;
    purity_name?: string;
    gross_weight: number;
    net_weight: number;
    metal_rate: number;
    making_rate: number;
    making_charge_type: string;
    taxable_amount: number;
    gst_amount: number;
    grand_total: number;
  },
  shopProfile?: ShopProfile | null
): string {
  const shopName = (shopProfile?.name || 'JEWEL SUITE').toUpperCase();
  const lines: string[] = [
    `*${shopName}*`,
    ...(shopProfile?.phone ? [`Phone: ${shopProfile.phone}`] : []),
    `━━━━━━━━━━━━━━━━━━━━`,
    `*PRICE QUOTATION / ESTIMATE*`,
    `Quote No: *${estimate.estimate_number}*`,
    `Date: ${formatIndianDate(estimate.estimate_date)}${estimate.valid_until ? ` | Valid Till: ${formatIndianDate(estimate.valid_until)}` : ''}`,
    `Customer: *${estimate.customer_name || 'Walk-in Customer'}*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `Item: *${estimate.item_name}*${estimate.purity_name ? ` (${estimate.purity_name})` : ''}`,
    `Gross: ${formatWeight(estimate.gross_weight, 3)}g | Net: ${formatWeight(estimate.net_weight, 3)}g`,
    `Rate: ₹${formatMetalRate(estimate.metal_rate)}/g | Making: ${formatMakingRateLabel({
      making_rate: estimate.making_rate,
      making_charge_type: estimate.making_charge_type,
    })}`,
    `Taxable: ${formatCurrency(estimate.taxable_amount)}`,
    ...(estimate.gst_amount > 0 ? [`GST: ${formatCurrency(estimate.gst_amount)}`] : []),
    `Estimated Total: *${formatCurrency(estimate.grand_total)}*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `Thank you — *${shopName}*`,
  ];
  return lines.join('\n');
}
