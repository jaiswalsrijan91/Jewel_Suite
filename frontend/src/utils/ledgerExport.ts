// frontend/src/utils/ledgerExport.ts
// Clean offline A4 Print Statement (via hidden iframe -> Electron native Print / Save as PDF)
// and Excel-ready UTF-8 BOM CSV export for Customer & Supplier Khata Ledgers.

import { ShopProfile } from '../services/settings';
import { LedgerEntry, PartyStatementSummary, PartyMetalBalanceSummary, PartyMetalLedgerRecord } from '../types';

export interface PrintLedgerOptions {
  partyKind: 'CUSTOMER' | 'SUPPLIER';
  partyName: string;
  partyCode?: string;
  partyPhone?: string | null;
  partyAddress?: string | null;
  fromDate?: string;
  toDate?: string;
  shopProfile?: ShopProfile | null;
  statement?: PartyStatementSummary | null;
  currencyEntries: LedgerEntry[];
  metalBalances?: PartyMetalBalanceSummary[];
  metalEntries?: PartyMetalLedgerRecord[];
  activeTab?: 'CURRENCY' | 'METAL';
}

const escapeHtml = (val: string | number | null | undefined): string => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const fmtInr = (val: number | undefined | null): string => {
  const num = Number(val || 0);
  const abs = Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return num < 0 ? `-₹${abs}` : `₹${abs}`;
};

const csvCell = (val: string | number | null | undefined): string => {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

/**
 * Exports Customer / Supplier Khata Statement to an Excel-compatible UTF-8 BOM CSV file.
 */
export function exportLedgerCsv(opts: PrintLedgerOptions): void {
  const rows: (string | number)[][] = [];
  const isCustomer = opts.partyKind === 'CUSTOMER';
  const todayStr = new Date().toISOString().split('T')[0];

  rows.push([opts.shopProfile?.name || 'JEWEL SUITE', `${isCustomer ? 'Customer' : 'Supplier'} Khata Statement`]);
  rows.push(['Party Name', opts.partyName, 'Code', opts.partyCode || '-', 'Phone', opts.partyPhone || '-']);
  rows.push(['Period', opts.fromDate || 'Beginning', 'To', opts.toDate || todayStr, 'Generated On', todayStr]);

  if (opts.statement) {
    rows.push([
      isCustomer ? 'Total Baaki / Debited (₹)' : 'Total Purchases / Credited (₹)',
      isCustomer ? opts.statement.total_debit.toFixed(2) : opts.statement.total_credit.toFixed(2),
      isCustomer ? 'Total Jama / Credited (₹)' : 'Total Paid / Debited (₹)',
      isCustomer ? opts.statement.total_credit.toFixed(2) : opts.statement.total_debit.toFixed(2),
      'Net Outstanding (₹)',
      opts.statement.current_balance.toFixed(2),
    ]);
  }

  const goldBal = opts.metalBalances?.find((m) => m.metal_code?.toUpperCase() === 'GOLD')?.balance_grams;
  const silverBal = opts.metalBalances?.find((m) => m.metal_code?.toUpperCase() === 'SILVER')?.balance_grams;
  if (goldBal !== undefined || silverBal !== undefined) {
    rows.push(['Gold Metal Balance (g)', (goldBal ?? 0).toFixed(3), 'Silver Metal Balance (g)', (silverBal ?? 0).toFixed(3)]);
  }

  rows.push([]);

  if (opts.activeTab === 'METAL' && opts.metalEntries) {
    rows.push(['METAL KHATA LEDGER (GOLD & SILVER)']);
    rows.push(['Date & Time', 'Reference', 'Metal', 'Purity', 'Description', 'Entry Type', 'Debit / Baaki (g)', 'Credit / Jama (g)', 'Balance (g)', 'Fine Wt (g)']);
    for (const r of opts.metalEntries) {
      rows.push([
        r.created_at || '',
        r.reference_number || '-',
        r.metal_name || r.metal_code || '',
        r.purity_name || 'Standard',
        r.description || '',
        r.entry_type || '',
        r.debit_credit === 'DEBIT' ? Number(r.weight || 0).toFixed(3) : '',
        r.debit_credit === 'CREDIT' ? Number(r.weight || 0).toFixed(3) : '',
        Number(r.balance_after || 0).toFixed(3),
        Number(r.fine_weight || 0).toFixed(3),
      ]);
    }
  } else {
    rows.push(['CURRENCY KHATA LEDGER (₹)']);
    rows.push(['Date & Time', 'Reference', 'Description', 'Entry Type', 'Payment Mode', 'Debit / Baaki (₹)', 'Credit / Jama (₹)', 'Running Balance (₹)']);
    for (const r of opts.currencyEntries) {
      rows.push([
        r.created_at || '',
        r.reference_number || '-',
        r.description || '',
        r.entry_type || '',
        r.payment_method || '-',
        r.debit_credit === 'DEBIT' ? Number(r.amount || 0).toFixed(2) : '',
        r.debit_credit === 'CREDIT' ? Number(r.amount || 0).toFixed(2) : '',
        Number(r.balance_after || 0).toFixed(2),
      ]);
    }
  }

  const csvContent = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName = (opts.partyName || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const suffix = opts.activeTab === 'METAL' ? 'Metal_Khata' : 'Khata';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${suffix}_${safeName}_${todayStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Prints a clean A4 Khata Statement (with both Money ₹ & Metal g sections) using a hidden iframe
 * so it triggers the native OS Print / Save-as-PDF dialog seamlessly inside Electron desktop app.
 */
export function printLedgerStatement(opts: PrintLedgerOptions): void {
  const isCustomer = opts.partyKind === 'CUSTOMER';
  const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const periodLabel = opts.fromDate || opts.toDate
    ? `${opts.fromDate || 'Beginning'} to ${opts.toDate || 'Today'}`
    : 'All Transactions (Up to Date)';

  const shopName = opts.shopProfile?.name || 'JEWEL SUITE JEWELLERS';
  const shopAddress = [
    opts.shopProfile?.address,
    opts.shopProfile?.city,
    opts.shopProfile?.state ? `${opts.shopProfile.state}${opts.shopProfile.pincode ? ` - ${opts.shopProfile.pincode}` : ''}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const netBal = Number(opts.statement?.current_balance || 0);
  const balLabel = isCustomer
    ? netBal > 0
      ? 'BAAKI / DR (Customer Owes Shop)'
      : netBal < 0
      ? 'JAMA / CR (Advance in Shop)'
      : 'SETTLED'
    : netBal > 0
    ? 'JAMA / CR (Shop Owes Supplier)'
    : netBal < 0
    ? 'BAAKI / DR (Supplier Owes Shop)'
    : 'SETTLED';

  const goldBal = opts.metalBalances?.find((m) => m.metal_code?.toUpperCase() === 'GOLD')?.balance_grams ?? 0;
  const silverBal = opts.metalBalances?.find((m) => m.metal_code?.toUpperCase() === 'SILVER')?.balance_grams ?? 0;
  const hasMetalSection =
    (opts.metalBalances && opts.metalBalances.length > 0 && (Math.abs(goldBal) > 0.0001 || Math.abs(silverBal) > 0.0001)) ||
    (opts.metalEntries && opts.metalEntries.length > 0);

  const currencyRowsHtml =
    opts.currencyEntries.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:14px;">No currency transactions in selected period.</td></tr>`
      : opts.currencyEntries
          .map(
            (r) => `
          <tr>
            <td class="mono">${escapeHtml(r.created_at)}</td>
            <td class="mono bold">${escapeHtml(r.reference_number || '-')}</td>
            <td>${escapeHtml(r.description)}<div class="sub">${escapeHtml(r.entry_type)}</div></td>
            <td class="mono center">${escapeHtml(r.payment_method || '-')}</td>
            <td class="mono right dr">${r.debit_credit === 'DEBIT' ? fmtInr(r.amount) : '-'}</td>
            <td class="mono right cr">${r.debit_credit === 'CREDIT' ? fmtInr(r.amount) : '-'}</td>
            <td class="mono right bold">${fmtInr(r.balance_after)}</td>
          </tr>`
          )
          .join('');

  const metalRowsHtml =
    !opts.metalEntries || opts.metalEntries.length === 0
      ? ''
      : `
      <div class="section-heading">Metal Khata Statement (Gold &amp; Silver Weight Ledger)</div>
      <table>
        <thead>
          <tr>
            <th>Date &amp; Time</th>
            <th>Reference</th>
            <th>Metal &amp; Purity</th>
            <th>Description</th>
            <th class="right">Debit / Baaki (g)</th>
            <th class="right">Credit / Jama (g)</th>
            <th class="right">Running Bal (g)</th>
          </tr>
        </thead>
        <tbody>
          ${opts.metalEntries
            .map(
              (m) => `
            <tr>
              <td class="mono">${escapeHtml(m.created_at)}</td>
              <td class="mono bold">${escapeHtml(m.reference_number || 'OPENING')}</td>
              <td>${escapeHtml(m.metal_name || m.metal_code)} <span class="sub">${escapeHtml(m.purity_name || '')}</span></td>
              <td>${escapeHtml(m.description)}<div class="sub">Fine: ${Number(m.fine_weight || 0).toFixed(3)}g</div></td>
              <td class="mono right dr">${m.debit_credit === 'DEBIT' ? `${Number(m.weight || 0).toFixed(3)} g` : '-'}</td>
              <td class="mono right cr">${m.debit_credit === 'CREDIT' ? `${Number(m.weight || 0).toFixed(3)} g` : '-'}</td>
              <td class="mono right bold">${m.balance_after > 0 ? '+' : ''}${Number(m.balance_after || 0).toFixed(3)} g</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(opts.partyName)} - Khata Statement</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; line-height: 1.4; }
    .header { text-align: center; border-bottom: 2px solid #b8860b; padding-bottom: 8px; margin-bottom: 12px; }
    .shop-name { font-size: 20px; font-weight: 800; color: #1e293b; letter-spacing: 0.5px; margin: 0; }
    .shop-meta { font-size: 10.5px; color: #475569; margin-top: 3px; }
    .doc-title { display: inline-block; margin-top: 6px; padding: 3px 12px; background: #fef3c7; border: 1px solid #d97706; color: #92400e; font-weight: 700; font-size: 11px; border-radius: 4px; text-transform: uppercase; letter-spacing: 0.6px; }
    .meta-grid { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; }
    .meta-col { flex: 1; }
    .meta-row { margin-bottom: 2px; }
    .meta-label { color: #64748b; font-size: 10px; text-transform: uppercase; font-weight: 600; }
    .meta-val { font-weight: 700; color: #0f172a; }
    .kpi-grid { display: flex; gap: 8px; margin-bottom: 14px; }
    .kpi { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px 9px; background: #fff; }
    .kpi-accent { border-left: 3px solid #b8860b; background: #fffbeb; }
    .kpi-title { font-size: 9.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 14px; font-weight: 800; font-family: Consolas, monospace; margin-top: 2px; }
    .kpi-sub { font-size: 9px; color: #475569; margin-top: 2px; }
    .section-heading { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #1e293b; border-left: 3px solid #b8860b; padding-left: 7px; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th { background: #1e293b; color: #fff; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.3px; padding: 6px 6px; text-align: left; border: 1px solid #1e293b; }
    td { padding: 5px 6px; border: 1px solid #cbd5e1; vertical-align: top; font-size: 10px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .mono { font-family: Consolas, 'Courier New', monospace; }
    .right { text-align: right; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .dr { color: #b91c1c; font-weight: 600; }
    .cr { color: #047857; font-weight: 600; }
    .sub { font-size: 8.5px; color: #64748b; }
    .sign-row { display: flex; justify-content: space-between; margin-top: 32px; padding-top: 10px; }
    .sign-box { width: 180px; text-align: center; border-top: 1px solid #64748b; padding-top: 4px; font-size: 10px; color: #334155; font-weight: 600; }
    .footer-note { text-align: center; margin-top: 16px; font-size: 9px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 6px; }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="shop-name">${escapeHtml(shopName)}</h1>
    <div class="shop-meta">
      ${shopAddress ? `${escapeHtml(shopAddress)}<br/>` : ''}
      ${opts.shopProfile?.phone ? `Phone: <strong>${escapeHtml(opts.shopProfile.phone)}</strong>` : ''}
      ${opts.shopProfile?.gstin ? ` &nbsp;|&nbsp; GSTIN: <strong>${escapeHtml(opts.shopProfile.gstin)}</strong>` : ''}
    </div>
    <div class="doc-title">${isCustomer ? 'Customer Account Statement (ग्राहक खाता बही)' : 'Supplier Account Statement (व्यापारी खाता बही)'}</div>
  </div>

  <div class="meta-grid">
    <div class="meta-col">
      <div class="meta-row"><span class="meta-label">Party Name:</span> <span class="meta-val">${escapeHtml(opts.partyName)}</span></div>
      <div class="meta-row"><span class="meta-label">Party Code:</span> <span class="mono">${escapeHtml(opts.partyCode || '-')}</span></div>
      <div class="meta-row"><span class="meta-label">Phone:</span> <span class="mono">${escapeHtml(opts.partyPhone || 'N/A')}</span></div>
      ${opts.partyAddress ? `<div class="meta-row"><span class="meta-label">Address:</span> ${escapeHtml(opts.partyAddress)}</div>` : ''}
    </div>
    <div class="meta-col" style="text-align:right;">
      <div class="meta-row"><span class="meta-label">Statement Period:</span> <span class="meta-val">${escapeHtml(periodLabel)}</span></div>
      <div class="meta-row"><span class="meta-label">Print Date:</span> <span class="mono">${escapeHtml(todayStr)}</span></div>
      <div class="meta-row"><span class="meta-label">Entries:</span> <span class="mono">${opts.currencyEntries.length} Money${opts.metalEntries ? ` • ${opts.metalEntries.length} Metal` : ''}</span></div>
    </div>
  </div>

  ${
    opts.statement
      ? `<div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-title">${isCustomer ? 'Total Baaki / Debited' : 'Total Purchases / Credited'}</div>
            <div class="kpi-val dr">${fmtInr(isCustomer ? opts.statement.total_debit : opts.statement.total_credit)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-title">${isCustomer ? 'Total Jama / Credited' : 'Total Paid / Debited'}</div>
            <div class="kpi-val cr">${fmtInr(isCustomer ? opts.statement.total_credit : opts.statement.total_debit)}</div>
          </div>
          <div class="kpi kpi-accent">
            <div class="kpi-title">Net Currency Balance</div>
            <div class="kpi-val">${fmtInr(netBal)}</div>
            <div class="kpi-sub">${balLabel}</div>
          </div>
          ${
            hasMetalSection
              ? `<div class="kpi">
                  <div class="kpi-title">Metal Khata Balance</div>
                  <div class="kpi-val" style="font-size:12px;">Gold: ${goldBal > 0 ? '+' : ''}${goldBal.toFixed(3)} g</div>
                  <div class="kpi-sub">Silver: ${silverBal > 0 ? '+' : ''}${silverBal.toFixed(3)} g</div>
                </div>`
              : ''
          }
        </div>`
      : ''
  }

  <div class="section-heading">Currency Ledger Statement (₹)</div>
  <table>
    <thead>
      <tr>
        <th>Date &amp; Time</th>
        <th>Reference</th>
        <th>Description</th>
        <th class="center">Mode</th>
        <th class="right">Debit / Baaki (₹)</th>
        <th class="right">Credit / Jama (₹)</th>
        <th class="right">Balance (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${currencyRowsHtml}
    </tbody>
  </table>

  ${metalRowsHtml}

  <div class="sign-row">
    <div class="sign-box">Party Signature (${escapeHtml(opts.partyName)})</div>
    <div class="sign-box">For ${escapeHtml(shopName)}<br/><span class="sub">Authorized Signatory</span></div>
  </div>

  <div class="footer-note">
    This is a computer-generated Khata Statement from Jewel Suite ERP. E. &amp; O. E.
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
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
      }, 1500);
    }
  }, 200);
}

