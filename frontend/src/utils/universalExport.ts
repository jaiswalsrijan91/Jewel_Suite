// frontend/src/utils/universalExport.ts
// 100% Offline Universal Excel (.csv with UTF-8 BOM) & Print / Save-as-PDF (hidden iframe)
// Export Engine for Jewel Suite ERP Lists, Finalized Bills, and Dashboard.
import { PageSize } from '../services/settings';
import { triggerConfiguredPrint } from './printLayout';

export interface ExportColumn {
  header: string;
  align?: 'left' | 'right' | 'center';
}

export interface ExportSummaryItem {
  label: string;
  value: string | number;
}

export interface ExportSection {
  title: string;
  columns: ExportColumn[];
  rows: (string | number | null | undefined)[][];
  totalsRow?: (string | number | null | undefined)[];
}

export interface UniversalExportOptions {
  title: string;
  subtitle?: string;
  fileName: string;
  shopName?: string;
  shopSubline?: string;
  showShopHeader?: boolean;
  landscape?: boolean;
  summary?: ExportSummaryItem[];
  columns?: ExportColumn[];
  rows?: (string | number | null | undefined)[][];
  totalsRow?: (string | number | null | undefined)[];
  sections?: ExportSection[];
}

const escapeHtml = (val: string | number | null | undefined): string => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const csvCell = (val: string | number | null | undefined): string => {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

const sanitizeFileName = (name: string): string =>
  name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Export';

const todayIso = (): string => new Date().toISOString().split('T')[0];

const fmtInrPlain = (val: number | string | null | undefined): string => {
  const num = Number(val || 0);
  if (isNaN(num)) return '0.00';
  return num.toFixed(2);
};

/**
 * Exports single-table or multi-section data to an Excel-ready UTF-8 BOM .csv file.
 */
export function exportToExcelCsv(opts: UniversalExportOptions): void {
  const csvRows: (string | number)[][] = [];
  const generatedDate = todayIso();

  if (opts.showShopHeader !== false && opts.shopName) {
    csvRows.push([opts.shopName, opts.shopSubline || '']);
  }
  csvRows.push([opts.title, opts.subtitle || `Generated on ${generatedDate}`]);

  if (opts.summary && opts.summary.length > 0) {
    csvRows.push([]);
    csvRows.push(opts.summary.map((s) => s.label));
    csvRows.push(opts.summary.map((s) => s.value));
  }

  const allSections: ExportSection[] =
    opts.sections && opts.sections.length > 0
      ? opts.sections
      : opts.columns
      ? [
          {
            title: '',
            columns: opts.columns,
            rows: opts.rows || [],
            totalsRow: opts.totalsRow,
          },
        ]
      : [];

  for (const sec of allSections) {
    csvRows.push([]);
    if (sec.title) {
      csvRows.push([sec.title]);
    }
    csvRows.push(sec.columns.map((c) => c.header));
    for (const r of sec.rows) {
      csvRows.push(r.map((cell) => (cell === null || cell === undefined ? '' : cell)));
    }
    if (sec.totalsRow && sec.totalsRow.length > 0) {
      csvRows.push(sec.totalsRow.map((cell) => (cell === null || cell === undefined ? '' : cell)));
    }
  }

  const csvContent = '\uFEFF' + csvRows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileName(opts.fileName)}_${generatedDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders a crisp A4 PDF / Print layout via hidden iframe (triggers native OS Print / Save as PDF).
 * Works seamlessly offline inside Electron desktop app & Chrome without popups.
 */
export function exportToPdf(opts: UniversalExportOptions): void {
  const generatedLabel = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const allSections: ExportSection[] =
    opts.sections && opts.sections.length > 0
      ? opts.sections
      : opts.columns
      ? [
          {
            title: '',
            columns: opts.columns,
            rows: opts.rows || [],
            totalsRow: opts.totalsRow,
          },
        ]
      : [];

  const summaryHtml =
    opts.summary && opts.summary.length > 0
      ? `<div class="summary-grid">${opts.summary
          .map(
            (s) =>
              `<div class="summary-card"><div class="summary-lbl">${escapeHtml(s.label)}</div><div class="summary-val">${escapeHtml(s.value)}</div></div>`
          )
          .join('')}</div>`
      : '';

  const sectionsHtml = allSections
    .map((sec) => {
      const thead = sec.columns
        .map((c) => `<th class="align-${c.align || 'left'}">${escapeHtml(c.header)}</th>`)
        .join('');
      const tbody =
        sec.rows.length === 0
          ? `<tr><td colspan="${sec.columns.length}" class="empty-cell">No records found.</td></tr>`
          : sec.rows
              .map(
                (r) =>
                  `<tr>${r
                    .map(
                      (cell, idx) =>
                        `<td class="align-${sec.columns[idx]?.align || 'left'}">${escapeHtml(cell)}</td>`
                    )
                    .join('')}</tr>`
              )
              .join('');
      const tfoot =
        sec.totalsRow && sec.totalsRow.length > 0
          ? `<tfoot><tr>${sec.totalsRow
              .map(
                (cell, idx) =>
                  `<td class="align-${sec.columns[idx]?.align || 'left'}">${escapeHtml(cell)}</td>`
              )
              .join('')}</tr></tfoot>`
          : '';
      return `
        <div class="section-block">
          ${sec.title ? `<div class="section-title">${escapeHtml(sec.title)}</div>` : ''}
          <table>
            <thead><tr>${thead}</tr></thead>
            <tbody>${tbody}</tbody>
            ${tfoot}
          </table>
        </div>
      `;
    })
    .join('');

  const pageSize = opts.landscape ? 'A4 landscape' : 'A4 portrait';
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(opts.fileName || opts.title)}</title>
  <style>
    @page { size: ${pageSize}; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      color: #000000;
      margin: 0;
      padding: 0;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.35;
    }
    .doc-header {
      border-bottom: 2px solid #b8860b;
      padding-bottom: 8px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .shop-name {
      font-size: 16px;
      font-weight: 800;
      color: #111827;
      letter-spacing: 0.02em;
    }
    .shop-sub {
      font-size: 9.5px;
      color: #4b5563;
      margin-top: 2px;
    }
    .doc-title {
      font-size: 14px;
      font-weight: 700;
      color: #926800;
      margin-top: 3px;
    }
    .doc-meta {
      text-align: right;
      font-size: 9.5px;
      color: #4b5563;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .summary-card {
      border: 1px solid #e5e7eb;
      background: #fafafa;
      border-radius: 5px;
      padding: 6px 8px;
    }
    .summary-lbl {
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #6b7280;
      font-weight: 600;
    }
    .summary-val {
      font-size: 12px;
      font-weight: 700;
      color: #111827;
      margin-top: 2px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .section-block {
      margin-bottom: 14px;
    }
    .section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #1f2937;
      background: #fefce8;
      border-left: 3px solid #b8860b;
      padding: 4px 8px;
      margin-bottom: 6px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
    }
    th {
      background: #f3f4f6;
      color: #000000;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 9px;
      letter-spacing: 0.03em;
      border: 1px solid #9ca3af;
      padding: 5px 6px;
      white-space: nowrap;
    }
    td {
      border: 1px solid #d1d5db;
      padding: 4px 6px;
      vertical-align: top;
      font-weight: 700;
      color: #000000;
    }
    tbody tr:nth-child(even) {
      background: #fcfcfd;
    }
    tfoot td {
      background: #fef9c3;
      font-weight: 700;
      border-top: 1.5px solid #b8860b;
    }
    .align-left { text-align: left; }
    .align-right { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .align-center { text-align: center; }
    .empty-cell { text-align: center; color: #6b7280; padding: 14px; font-style: italic; }
    .doc-footer {
      margin-top: 14px;
      padding-top: 6px;
      border-top: 1px dashed #d1d5db;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #6b7280;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div>
      ${opts.showShopHeader !== false && opts.shopName ? `<div class="shop-name">${escapeHtml(opts.shopName)}</div>` : ''}
      ${opts.showShopHeader !== false && opts.shopSubline ? `<div class="shop-sub">${escapeHtml(opts.shopSubline)}</div>` : ''}
      <div class="doc-title">${escapeHtml(opts.title)}</div>
      ${opts.subtitle ? `<div class="shop-sub">${escapeHtml(opts.subtitle)}</div>` : ''}
    </div>
    <div class="doc-meta">
      <div><strong>Generated:</strong> ${escapeHtml(generatedLabel)}</div>
      <div>Jewel Suite ERP</div>
    </div>
  </div>
  ${summaryHtml}
  ${sectionsHtml}
  <div class="doc-footer">
    <span>Jewel Suite ERP • Offline Export</span>
    <span>Printed / Exported on ${escapeHtml(generatedLabel)}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 220);
}

/**
 * Triggers native Print / Save-as-PDF for the currently open Finalized Bill Preview modal
 * with a clean PDF default filename (e.g., INV-2026-000001 or BILL-2026-000001).
 */
export function printCurrentBillAsPdf(docTitle: string, pageSize: PageSize = 'A4'): void {
  const prevTitle = document.title;
  document.title = sanitizeFileName(docTitle || 'Bill');
  try {
    triggerConfiguredPrint(pageSize);
  } finally {
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  }
}

/**
 * Exports a single finalized/draft Sales Invoice (Items + Exchange + Payments + Totals) to Excel CSV.
 */
export function exportSalesInvoiceToExcel(invoice: any, shopProfile?: any): void {
  const hasGst = Number(invoice.gst_rate || 0) > 0 || Number(invoice.gst_amount || 0) > 0;
  const sections: ExportSection[] = [];

  sections.push({
    title: 'SALE ITEMS',
    columns: [
      { header: '#' },
      { header: 'Item Description' },
      { header: 'Metal' },
      { header: 'Gross (g)', align: 'right' },
      { header: 'Less (g)', align: 'right' },
      { header: 'Net (g)', align: 'right' },
      { header: 'Tunch %', align: 'right' },
      { header: 'Badla %', align: 'right' },
      { header: 'Waste %', align: 'right' },
      { header: 'Fine Wt (g)', align: 'right' },
      { header: 'Rate/g (₹)', align: 'right' },
      { header: 'Making (₹)', align: 'right' },
      { header: 'Total (₹)', align: 'right' },
    ],
    rows: (invoice.items || []).map((it: any, idx: number) => [
      idx + 1,
      it.item_name || 'Item',
      it.metal_name || '',
      Number(it.gross_weight || 0).toFixed(3),
      Number(it.less_weight || 0).toFixed(3),
      Number(it.net_weight || 0).toFixed(3),
      Number(it.tunch_percent || 0).toFixed(2),
      Number(it.badla_percent || 0).toFixed(2),
      Number(it.wastage_percent || 0).toFixed(2),
      Number(it.billable_weight ?? it.fine_weight ?? 0).toFixed(3),
      fmtInrPlain(it.rate_per_gram ?? it.metal_rate),
      fmtInrPlain(it.making_charge ?? it.making_charges),
      fmtInrPlain(it.item_amount ?? it.item_total),
    ]),
  });

  if (invoice.exchange?.items && invoice.exchange.items.length > 0) {
    sections.push({
      title: `OLD METAL EXCHANGE (${invoice.exchange.exchange_number || ''})`,
      columns: [
        { header: '#' },
        { header: 'Old Scrap Item' },
        { header: 'Metal' },
        { header: 'Gross (g)', align: 'right' },
        { header: 'Less (g)', align: 'right' },
        { header: 'Net (g)', align: 'right' },
        { header: 'Tunch %', align: 'right' },
        { header: 'Fine Wt (g)', align: 'right' },
        { header: 'Ex. Rate (₹/g)', align: 'right' },
        { header: 'Credit Value (₹)', align: 'right' },
      ],
      rows: invoice.exchange.items.map((ex: any, idx: number) => [
        idx + 1,
        ex.item_name || 'Scrap',
        ex.metal_name || '',
        Number(ex.gross_weight || 0).toFixed(3),
        Number(ex.less_weight || 0).toFixed(3),
        Number(ex.net_weight || 0).toFixed(3),
        Number(ex.tunch_percent || 0).toFixed(2),
        Number(ex.fine_weight || 0).toFixed(3),
        fmtInrPlain(ex.exchange_rate),
        fmtInrPlain(ex.exchange_value),
      ]),
    });
  }

  if (invoice.payments && invoice.payments.length > 0) {
    sections.push({
      title: 'PAYMENTS TENDERED',
      columns: [
        { header: 'Mode' },
        { header: 'Metal Wt (g)', align: 'right' },
        { header: 'Rate (₹/g)', align: 'right' },
        { header: 'Reference / Account' },
        { header: 'Amount (₹)', align: 'right' },
      ],
      rows: invoice.payments.map((p: any) => {
        const isMetalPay = p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER';
        const rawRate = Number(p.metal_rate || 0);
        const noteRate =
          isMetalPay && rawRate <= 0 && p.notes
            ? Number((p.notes.match(/@\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)\s*\/g/i)?.[1] || '0').replace(/,/g, ''))
            : 0;
        const effRate = rawRate > 0 ? rawRate : noteRate;
        const effAmt =
          isMetalPay && Number(p.amount || 0) === 0 && Number(p.metal_weight || 0) > 0 && effRate > 0
            ? Math.round(Number(p.metal_weight) * effRate * 100) / 100
            : Number(p.amount || 0);
        return [
          p.payment_mode || '',
          p.metal_weight ? Number(p.metal_weight).toFixed(3) : '-',
          effRate > 0 ? fmtInrPlain(effRate) : '-',
          p.received_in || p.reference_number || '-',
          fmtInrPlain(effAmt),
        ];
      }),
    });
  }

  exportToExcelCsv({
    title: `${hasGst ? 'Tax Invoice' : 'Bill'} ${invoice.invoice_number || ''}`,
    subtitle: `Customer: ${invoice.customer_name || 'Walk-in'} | Date: ${invoice.invoice_date || ''} | Status: ${invoice.status || ''}`,
    fileName: invoice.invoice_number || 'Sales_Invoice',
    showShopHeader: hasGst,
    shopName: hasGst ? shopProfile?.name || 'Jewel Suite Store' : undefined,
    shopSubline: hasGst && shopProfile?.gstin ? `GSTIN: ${shopProfile.gstin}` : undefined,
    summary: [
      { label: 'Taxable (₹)', value: fmtInrPlain(invoice.taxable_amount) },
      { label: 'GST (₹)', value: fmtInrPlain(invoice.gst_amount) },
      { label: 'Exchange (₹)', value: fmtInrPlain(invoice.exchange_amount) },
      { label: 'Rate-Cut Adj (₹)', value: fmtInrPlain(invoice.rate_cut_adjustment) },
      { label: 'Net Payable (₹)', value: fmtInrPlain(invoice.net_payable ?? invoice.grand_total) },
      { label: 'Paid (₹)', value: fmtInrPlain(invoice.amount_paid) },
      { label: 'Balance (₹)', value: fmtInrPlain(invoice.balance_amount) },
      ...(invoice.previous_balance !== undefined
        ? [{ label: 'Pichla Baaki (₹)', value: fmtInrPlain(invoice.previous_balance) }]
        : []),
      ...(invoice.closing_balance !== undefined
        ? [{ label: 'Kul Baaki (₹)', value: fmtInrPlain(invoice.closing_balance) }]
        : []),
    ],
    sections,
  });
}

/**
 * Exports a single Purchase Bill Voucher (Items + Payments + Totals) to Excel CSV.
 */
export function exportPurchaseBillToExcel(bill: any, shopProfile?: any): void {
  const hasGst = Number(bill.gst_rate || 0) > 0 || Number(bill.gst_amount || 0) > 0;
  const isFineToFine = (bill.purchase_mode || 'RATE') === 'FINE_TO_FINE';
  const sections: ExportSection[] = [
    {
      title: isFineToFine ? 'PURCHASE ITEMS (FINE-TO-FINE METAL KHATA)' : 'PURCHASE ITEMS',
      columns: isFineToFine
        ? [
            { header: '#' },
            { header: 'Product / Description' },
            { header: 'Metal' },
            { header: 'Gross (g)', align: 'right' },
            { header: 'Less (g)', align: 'right' },
            { header: 'Net (g)', align: 'right' },
            { header: 'Tunch %', align: 'right' },
            { header: 'Billable Fine (g)', align: 'right' },
            { header: 'Making / Labour (₹)', align: 'right' },
          ]
        : [
            { header: '#' },
            { header: 'Product / Description' },
            { header: 'Metal' },
            { header: 'Gross (g)', align: 'right' },
            { header: 'Less (g)', align: 'right' },
            { header: 'Net (g)', align: 'right' },
            { header: 'Tunch %', align: 'right' },
            { header: 'Fine Wt (g)', align: 'right' },
            { header: 'Rate/g (₹)', align: 'right' },
            { header: 'Making (₹)', align: 'right' },
            { header: 'Amount (₹)', align: 'right' },
          ],
      rows: (bill.items || []).map((it: any, idx: number) =>
        isFineToFine
          ? [
              idx + 1,
              it.item_name || it.product_name || 'Item',
              it.metal_name || '',
              Number(it.gross_weight || 0).toFixed(3),
              Number(it.less_weight || 0).toFixed(3),
              Number(it.net_weight || 0).toFixed(3),
              Number(it.tunch_percent || 0).toFixed(2),
              Number(it.billable_weight ?? it.fine_weight ?? 0).toFixed(3),
              fmtInrPlain(it.making_charge),
            ]
          : [
              idx + 1,
              it.item_name || it.product_name || 'Item',
              it.metal_name || '',
              Number(it.gross_weight || 0).toFixed(3),
              Number(it.less_weight || 0).toFixed(3),
              Number(it.net_weight || 0).toFixed(3),
              Number(it.tunch_percent || 0).toFixed(2),
              Number(it.fine_weight || 0).toFixed(3),
              fmtInrPlain(it.rate_per_gram),
              fmtInrPlain(it.making_charge),
              fmtInrPlain(it.item_amount),
            ]
      ),
    },
  ];

  if (bill.payments && bill.payments.length > 0) {
    sections.push({
      title: 'PAYMENTS RECORDED',
      columns: [
        { header: 'Mode' },
        { header: 'Metal Wt (g)', align: 'right' },
        { header: 'Reference' },
        { header: 'Amount (₹)', align: 'right' },
      ],
      rows: bill.payments.map((p: any) => [
        p.payment_mode || '',
        p.metal_weight ? Number(p.metal_weight).toFixed(3) : '-',
        p.reference_number || '-',
        fmtInrPlain(p.amount),
      ]),
    });
  }

  const totalGoldFine = (bill.items || [])
    .filter((it: any) => !(it.metal_name || '').toUpperCase().includes('SILVER'))
    .reduce((sum: number, it: any) => sum + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
  const totalSilverFine = (bill.items || [])
    .filter((it: any) => (it.metal_name || '').toUpperCase().includes('SILVER'))
    .reduce((sum: number, it: any) => sum + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);

  exportToExcelCsv({
    title: `Purchase Bill ${bill.purchase_number || ''} ${isFineToFine ? '(Fine-to-Fine Metal Khata)' : ''}`.trim(),
    subtitle: `Supplier: ${bill.supplier_name || ''} | Date: ${bill.purchase_date || ''} | Mode: ${isFineToFine ? 'FINE-TO-FINE' : 'RATE'} | Status: ${bill.status || ''}`,
    fileName: bill.purchase_number || 'Purchase_Bill',
    showShopHeader: hasGst,
    shopName: hasGst ? shopProfile?.name || 'Jewel Suite Store' : undefined,
    shopSubline: hasGst && shopProfile?.gstin ? `GSTIN: ${shopProfile.gstin}` : undefined,
    summary: isFineToFine
      ? [
          { label: 'Mode', value: 'FINE-TO-FINE (METAL KHATA)' },
          ...(totalGoldFine > 0 ? [{ label: 'Gold Fine Inward (g)', value: `${totalGoldFine.toFixed(3)} g` }] : []),
          ...(totalSilverFine > 0 ? [{ label: 'Silver Fine Inward (g)', value: `${totalSilverFine.toFixed(3)} g` }] : []),
          ...(Number(bill.exchange_gold_fine || 0) > 0
            ? [{ label: 'Gold Exchange Returned (g)', value: `${Number(bill.exchange_gold_fine).toFixed(3)} g` }]
            : []),
          ...(Number(bill.exchange_silver_fine || 0) > 0
            ? [{ label: 'Silver Exchange Returned (g)', value: `${Number(bill.exchange_silver_fine).toFixed(3)} g` }]
            : []),
          { label: 'Labour / Making Payable (₹)', value: fmtInrPlain(bill.net_payable ?? bill.grand_total) },
          { label: 'Labour Paid (₹)', value: fmtInrPlain(bill.amount_paid) },
          { label: 'Labour Balance (₹)', value: fmtInrPlain(bill.balance_amount) },
          ...(bill.previous_balance !== undefined
            ? [{ label: 'Pichla Baaki (₹)', value: fmtInrPlain(bill.previous_balance) }]
            : []),
          ...(bill.closing_balance !== undefined
            ? [{ label: 'Kul Baaki (₹)', value: fmtInrPlain(bill.closing_balance) }]
            : []),
        ]
      : [
          { label: 'Taxable (₹)', value: fmtInrPlain(bill.taxable_amount) },
          { label: 'GST (₹)', value: fmtInrPlain(bill.gst_amount) },
          { label: 'Exchange (₹)', value: fmtInrPlain(bill.exchange_amount) },
          { label: 'Rate-Cut Adj (₹)', value: fmtInrPlain(bill.rate_cut_adjustment) },
          { label: 'Net Payable (₹)', value: fmtInrPlain(bill.net_payable ?? bill.grand_total) },
          { label: 'Paid (₹)', value: fmtInrPlain(bill.amount_paid) },
          { label: 'Balance (₹)', value: fmtInrPlain(bill.balance_amount) },
          ...(bill.previous_balance !== undefined
            ? [{ label: 'Pichla Baaki (₹)', value: fmtInrPlain(bill.previous_balance) }]
            : []),
          ...(bill.closing_balance !== undefined
            ? [{ label: 'Kul Baaki (₹)', value: fmtInrPlain(bill.closing_balance) }]
            : []),
        ],
    sections,
  });
}
