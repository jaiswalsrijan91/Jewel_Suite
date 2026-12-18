import React from 'react';
import { PrintSettings, ShopProfile, settingsApi } from '../services/settings';
import {
  getActiveBillPrintProfile,
  shouldShowCustomerSection,
  shouldShowShopHeader,
} from '../utils/printLayout';
import {
  formatCurrency,
  formatFineWeight,
  formatMetalRate,
  formatWeight,
} from '../utils/precision';
import { BillPrintFooter } from './BillPrintHeader';

export interface KhataVoucherPaymentItem {
  id?: string;
  payment_mode: string;
  amount: number;
  metal_weight?: number | null;
  metal_rate?: number | null;
  reference_number?: string | null;
  notes?: string | null;
  payer_name?: string | null;
  payer_bank?: string | null;
  received_in?: string | null;
}

export interface KhataVoucherTopSectionProps {
  shopProfile: ShopProfile | null;
  printSettings?: PrintSettings | null;
  isGstBill: boolean;
  copyLabel?: string;
  documentBadge?: string;

  partyName: string;
  partyCode?: string | null;
  partyPhone?: string | null;
  partyAddress?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;

  billNumberLabel?: string;
  billNumber: string;
  billDateLabel?: string;
  billDate: string;
  billStatus?: string;
  paymentStatusNode?: React.ReactNode;
  extraMetaLabel?: string;
  extraMetaValue?: string | null;
}

export interface KhataVoucherBottomSectionProps {
  partyType: 'CUSTOMER' | 'SUPPLIER';
  partyName: string;
  shopProfile: ShopProfile | null;
  printSettings?: PrintSettings | null;
  isGstBill: boolean;
  isFineToFineMode?: boolean;

  billDate: string;
  createdAt?: string | null;

  // Section 2: Bhav Cut Details
  goldRateCutWeight?: number;
  goldRateCutRate?: number;
  goldRateCutAmount?: number;
  silverRateCutWeight?: number;
  silverRateCutRate?: number;
  silverRateCutAmount?: number;

  // Optional non-bhav-cut bill totals summary (Taxable / GST / Making / Round Off / Net Payable)
  taxableAmount?: number;
  gstRate?: number;
  gstAmount?: number;
  discountAmount?: number;
  exchangeAmount?: number;
  saleFineTotal?: number;
  returnFineTotal?: number;
  exchangeGoldFine?: number;
  exchangeSilverFine?: number;
  roundOff?: number;
  netPayable?: number;
  amountPaid?: number;
  isCashRefundFlow?: boolean;

  // Section 3: Payment Modes & Old / New / Final Khata Matrix (Gold | Silver | Cash with J/B)
  payments?: KhataVoucherPaymentItem[];
  previousBalance?: number;
  closingBalance?: number;
  previousGoldBalance?: number;
  closingGoldBalance?: number;
  previousSilverBalance?: number;
  closingSilverBalance?: number;

  notes?: string | null;
  leftSignatureLabel?: string;
}

function formatIndianDate(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return String(raw).trim();
}

function formatBillDateWithTime(billDate?: string | null, createdAt?: string | null): string {
  const datePart = formatIndianDate(billDate);
  if (!createdAt) return datePart;

  const trimmed = String(createdAt).trim();
  // SQLite datetime('now') stores UTC as "YYYY-MM-DD HH:MM:SS" without timezone suffix
  let normalized = trimmed;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    normalized = `${trimmed.replace(' ', 'T')}Z`;
  }
  const dt = new Date(normalized);
  if (isNaN(dt.getTime())) {
    return datePart;
  }
  const timeStr = dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return datePart ? `${datePart}, ${timeStr.toUpperCase()}` : timeStr.toUpperCase();
}

export const KhataVoucherTopSection: React.FC<KhataVoucherTopSectionProps> = ({
  shopProfile,
  printSettings,
  isGstBill,
  copyLabel,
  documentBadge,
  partyName,
  partyCode,
  partyPhone,
  partyAddress,
  partyGstin,
  placeOfSupply,
  billNumberLabel = 'Invoice No',
  billNumber,
  billDateLabel = 'Invoice Dt',
  billDate,
  billStatus,
  paymentStatusNode,
  extraMetaLabel,
  extraMetaValue,
}) => {
  const profile = getActiveBillPrintProfile(printSettings, isGstBill);
  const showShop = shouldShowShopHeader(printSettings, isGstBill);
  const showParty = shouldShowCustomerSection(printSettings, isGstBill);
  const dateDisplay = formatIndianDate(billDate);

  const shopAddressParts = [
    shopProfile?.address,
    shopProfile?.city,
    shopProfile?.state
      ? `${shopProfile.state}${shopProfile?.pincode ? ` - ${shopProfile.pincode}` : ''}`
      : shopProfile?.pincode,
  ].filter(Boolean);

  const shopTaxParts: string[] = [];
  if (profile.show_phone && shopProfile?.phone) shopTaxParts.push(`Ph: ${shopProfile.phone}`);
  if (profile.show_gstin && shopProfile?.gstin) shopTaxParts.push(`GSTIN: ${shopProfile.gstin}`);
  if (profile.show_pan && shopProfile?.pan) shopTaxParts.push(`PAN: ${shopProfile.pan}`);

  return (
    <>
      {(copyLabel || documentBadge || showShop) && (
        <div className="ks-shop-top-block">
          {(copyLabel || documentBadge) && (
            <div className="ks-badge-strip">
              <span className="ks-doc-badge">
                {documentBadge || (isGstBill ? 'TAX INVOICE (GST)' : 'ESTIMATE / KHATA SLIP')}
              </span>
              {copyLabel && <span className="ks-copy-badge">{copyLabel}</span>}
            </div>
          )}

          {showShop && (
            <div className="ks-shop-banner">
              {profile.show_logo && shopProfile?.logo_path && (
                <img
                  src={settingsApi.getLogoUrl()}
                  alt={shopProfile?.name || 'Shop Logo'}
                  className="ks-shop-logo"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <div className="ks-shop-text">
                {profile.show_shop_name && (
                  <div className="ks-shop-title">
                    {shopProfile?.name || 'JEWEL SUITE STORE'}
                    {shopProfile?.legal_name &&
                      shopProfile.legal_name.trim().toLowerCase() !==
                        (shopProfile?.name || '').trim().toLowerCase() && (
                        <span className="ks-shop-legal"> ({shopProfile.legal_name})</span>
                      )}
                  </div>
                )}
                {(profile.show_address && shopAddressParts.length > 0) || shopTaxParts.length > 0 ? (
                  <div className="ks-shop-sub">
                    {profile.show_address && shopAddressParts.length > 0 ? shopAddressParts.join(', ') : ''}
                    {profile.show_address && shopAddressParts.length > 0 && shopTaxParts.length > 0 ? '  •  ' : ''}
                    {shopTaxParts.length > 0 ? <span className="font-mono">{shopTaxParts.join(' | ')}</span> : null}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 1: Party Name / Contact No / Add (Left)  |  Invoice No / Invoice Dt / Pay Status (Right) */}
      <div className="ks-section-1-grid">
        <div className="ks-party-left">
          {showParty ? (
            <>
              {profile.show_customer_name && (
                <div className="ks-meta-line">
                  <span className="ks-meta-lbl">Party Name:</span>
                  <strong className="ks-party-name">
                    {partyName}
                    {partyCode ? <span className="font-mono text-xs"> ({partyCode})</span> : null}
                  </strong>
                </div>
              )}
              {profile.show_customer_phone && (
                <div className="ks-meta-line">
                  <span className="ks-meta-lbl">Contact No.:</span>
                  <strong className="font-mono">{partyPhone || 'Counter Sale'}</strong>
                </div>
              )}
              {profile.show_customer_address && (
                <div className="ks-meta-line">
                  <span className="ks-meta-lbl">Add.:</span>
                  <span>{partyAddress || 'Counter Sale / In-Store'}</span>
                </div>
              )}
              {profile.show_gstin && partyGstin && (
                <div className="ks-meta-line">
                  <span className="ks-meta-lbl">GSTIN:</span>
                  <strong className="font-mono">{partyGstin}</strong>
                </div>
              )}
              {profile.show_place_of_supply && placeOfSupply && (
                <div className="ks-meta-line">
                  <span className="ks-meta-lbl">Place of Supply:</span>
                  <span>{placeOfSupply}</span>
                </div>
              )}
            </>
          ) : (
            <div className="ks-meta-line">
              <span className="ks-meta-lbl">Party:</span>
              <strong className="ks-party-name">{partyName}</strong>
            </div>
          )}
        </div>

        <div className="ks-invoice-right">
          <div className="ks-meta-line ks-right-line">
            <span className="ks-meta-lbl">{billNumberLabel}:</span>
            <strong className="ks-invoice-no font-mono">
              {billNumber}
              {billStatus ? (
                <span className="compact-status-pill" style={{ marginLeft: '6px', verticalAlign: 'middle' }}>
                  {billStatus}
                </span>
              ) : null}
            </strong>
          </div>
          <div className="ks-meta-line ks-right-line">
            <span className="ks-meta-lbl">{billDateLabel}:</span>
            <strong className="font-mono">{dateDisplay}</strong>
          </div>
          {extraMetaLabel && extraMetaValue && (
            <div className="ks-meta-line ks-right-line">
              <span className="ks-meta-lbl">{extraMetaLabel}:</span>
              <strong className="font-mono">{extraMetaValue}</strong>
            </div>
          )}
          {paymentStatusNode && (
            <div className="ks-meta-line ks-right-line">
              <span className="ks-meta-lbl">Pay Status:</span>
              <strong className="ks-pay-status">{paymentStatusNode}</strong>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export const KhataVoucherBottomSection: React.FC<KhataVoucherBottomSectionProps> = ({
  partyType,
  partyName,
  shopProfile,
  printSettings,
  isGstBill,
  isFineToFineMode = false,
  billDate,
  createdAt,
  goldRateCutWeight = 0,
  goldRateCutRate = 0,
  goldRateCutAmount = 0,
  silverRateCutWeight = 0,
  silverRateCutRate = 0,
  silverRateCutAmount = 0,
  taxableAmount = 0,
  gstRate = 0,
  gstAmount = 0,
  discountAmount = 0,
  exchangeAmount = 0,
  saleFineTotal = 0,
  returnFineTotal = 0,
  exchangeGoldFine = 0,
  exchangeSilverFine = 0,
  roundOff = 0,
  netPayable = 0,
  amountPaid = 0,
  isCashRefundFlow = false,
  payments = [],
  previousBalance = 0,
  closingBalance,
  previousGoldBalance = 0,
  closingGoldBalance,
  previousSilverBalance = 0,
  closingSilverBalance,
  notes,
  leftSignatureLabel = 'Customer Signature',
}) => {
  const profile = getActiveBillPrintProfile(printSettings, isGstBill);
  const isSupplier = partyType === 'SUPPLIER';
  const dateDisplay = formatIndianDate(billDate);
  const dateTimeDisplay = formatBillDateWithTime(billDate, createdAt);

  const hasGoldCut = Number(goldRateCutRate || 0) > 0 && Math.abs(Number(goldRateCutWeight || 0)) > 0.0005;
  const hasSilverCut = Number(silverRateCutRate || 0) > 0 && Math.abs(Number(silverRateCutWeight || 0)) > 0.0005;
  const hasAnyBhavCut = hasGoldCut || hasSilverCut;

  // J / B (Jama / Baaki) formatter for Metal & Cash
  // Customer: > 0 = Baaki (B), < 0 = Jama (J)
  // Supplier: > 0 = Jama (J / Payable Cr), < 0 = Baaki (B / Advance Dr)
  const formatMetalJB = (val: number, isFinal = false) => {
    if (Math.abs(val) <= 0.0005) {
      return (
        <span className="ks-val-nil font-mono">
          0.000g <span className="ks-jb-tag is-nil">{isFinal ? 'NIL' : '—'}</span>
        </span>
      );
    }
    const isBaaki = isSupplier ? val < 0 : val > 0;
    const tagText = isBaaki ? (isFinal ? 'BAAKI (B)' : 'Baaki (B)') : isFinal ? 'JAMA (J)' : 'Jama (J)';
    return (
      <span className={`font-mono ${isBaaki ? 'ks-val-baaki' : 'ks-val-jama'}`}>
        {formatFineWeight(Math.abs(val), 3)}g{' '}
        <span className={`ks-jb-tag ${isBaaki ? 'is-baaki' : 'is-jama'}`}>{tagText}</span>
      </span>
    );
  };

  const formatCashJB = (val: number, isFinal = false) => {
    if (Math.abs(val) <= 0.005) {
      return (
        <span className="ks-val-nil font-mono">
          ₹0.00 <span className="ks-jb-tag is-nil">{isFinal ? 'NIL' : '—'}</span>
        </span>
      );
    }
    const isBaaki = isSupplier ? val < 0 : val > 0;
    const tagText = isBaaki ? (isFinal ? 'BAAKI (B)' : 'Baaki (B)') : isFinal ? 'JAMA (J)' : 'Jama (J)';
    return (
      <span className={`font-mono ${isBaaki ? 'ks-val-baaki' : 'ks-val-jama'}`}>
        {formatCurrency(Math.abs(val))}{' '}
        <span className={`ks-jb-tag ${isBaaki ? 'is-baaki' : 'is-jama'}`}>{tagText}</span>
      </span>
    );
  };

  // Running Old + New = Final invariants
  const prevGold = Number(previousGoldBalance || 0);
  const closeGold = Number(closingGoldBalance ?? prevGold);
  const newGoldDelta = Number((closeGold - prevGold).toFixed(4));

  const prevSilver = Number(previousSilverBalance || 0);
  const closeSilver = Number(closingSilverBalance ?? prevSilver);
  const newSilverDelta = Number((closeSilver - prevSilver).toFixed(4));

  const prevCash = Number(previousBalance || 0);
  const closeCash = Number(closingBalance ?? prevCash);
  const newCashDelta = Number((closeCash - prevCash).toFixed(2));
  const effectiveCashPaid = isCashRefundFlow ? -Number(amountPaid || 0) : Number(amountPaid || 0);
  const newCashBill = Number((closeCash - prevCash + effectiveCashPaid).toFixed(2));

  const totalBhavCutValue =
    (hasGoldCut ? Number(goldRateCutAmount || 0) : 0) +
    (hasSilverCut ? Number(silverRateCutAmount || 0) : 0);
  const showNonBhavBillStrip =
    Math.abs(Number(netPayable || 0) - totalBhavCutValue) > 0.5 ||
    Number(taxableAmount || 0) > 0.005 ||
    Number(gstAmount || 0) > 0.005 ||
    Number(discountAmount || 0) > 0.005 ||
    Number(exchangeAmount || 0) > 0.005;
  const hasSupplierExchangeFine =
    Number(exchangeGoldFine || 0) > 0.0005 || Number(exchangeSilverFine || 0) > 0.0005;
  const hasNetFineAfterReturn =
    Number(returnFineTotal || 0) > 0.0005 && Number(saleFineTotal || 0) > 0.0005;
  const netBillableFineAfterReturn = Number(saleFineTotal || 0) - Number(returnFineTotal || 0);
  const halfGstRate = Number((Number(gstRate || 0) / 2).toFixed(2));
  const halfGstAmt = Number((Number(gstAmount || 0) / 2).toFixed(2));

  return (
    <>
      {hasNetFineAfterReturn && (
        <div className="ks-bill-totals-strip">
          <span>
            Sale Fine: <strong className="font-mono">{formatFineWeight(saleFineTotal, 3)}g</strong>
          </span>
          <span>
            Less Return / Exchange: <strong className="font-mono">−{formatFineWeight(returnFineTotal, 3)}g</strong>
          </span>
          <span>
            {netBillableFineAfterReturn >= -0.0005 ? 'Total Billable Fine (Net):' : 'Excess Return Fine (Jama):'}{' '}
            <strong className="font-mono">{formatFineWeight(Math.abs(netBillableFineAfterReturn), 3)}g</strong>
          </span>
        </div>
      )}

      {hasSupplierExchangeFine && (
        <div className="ks-bill-totals-strip">
          <span>
            <strong>Old Metal Exchange Returned:</strong>
          </span>
          {Number(exchangeGoldFine || 0) > 0.0005 && (
            <span>
              Gold Fine: <strong className="font-mono">−{formatFineWeight(exchangeGoldFine, 3)}g</strong>
            </span>
          )}
          {Number(exchangeSilverFine || 0) > 0.0005 && (
            <span>
              Silver Fine: <strong className="font-mono">−{formatFineWeight(exchangeSilverFine, 3)}g</strong>
            </span>
          )}
        </div>
      )}

      {showNonBhavBillStrip && (
        <div className="ks-bill-totals-strip">
          {Number(taxableAmount || 0) > 0.005 && (
            <span>
              Taxable: <strong className="font-mono">{formatCurrency(taxableAmount)}</strong>
            </span>
          )}
          {Number(discountAmount || 0) > 0.005 && (
            <span>
              Discount: <strong className="font-mono">−{formatCurrency(discountAmount)}</strong>
            </span>
          )}
          {Number(gstAmount || 0) > 0.005 && (
            <span>
              CGST ({halfGstRate}%): <strong className="font-mono">{formatCurrency(halfGstAmt)}</strong> + SGST ({halfGstRate}%):{' '}
              <strong className="font-mono">{formatCurrency(Number(gstAmount) - halfGstAmt)}</strong>
            </span>
          )}
          {Number(exchangeAmount || 0) > 0.005 && (
            <span>
              Old Metal Deducted: <strong className="font-mono">−{formatCurrency(exchangeAmount)}</strong>
            </span>
          )}
          {Math.abs(Number(roundOff || 0)) > 0.005 && (
            <span>
              Round Off: <strong className="font-mono">{formatCurrency(roundOff)}</strong>
            </span>
          )}
          <span>
            Net Bill Payable: <strong className="font-mono">{formatCurrency(netPayable)}</strong>
          </span>
        </div>
      )}

      {/* SECTION 2: Bhav Cut (Dt with Time) — Metal | Rate | Fine | Tunch | Amount */}
      {hasAnyBhavCut && (
        <div className="ks-section-box">
          <div className="ks-section-header">
            <span className="ks-section-title">BHAV CUT (भाव कटौती)</span>
            <span className="ks-section-dt font-mono">Dt &amp; Time: {dateTimeDisplay}</span>
          </div>
          <table className="ks-bhav-table">
            <thead>
              <tr>
                <th className="text-left">Metal</th>
                <th className="text-right">Rate (₹/g)</th>
                <th className="text-right">Fine (g)</th>
                <th className="text-right">Tunch %</th>
                <th className="text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {hasGoldCut && (
                <tr>
                  <td className="font-bold">GOLD (G)</td>
                  <td className="text-right font-mono">₹{formatMetalRate(goldRateCutRate)}</td>
                  <td className="text-right font-mono">
                    {formatFineWeight(Math.abs(Number(goldRateCutWeight || 0)), 3)}g
                  </td>
                  <td className="text-right font-mono">100.00%</td>
                  <td className="text-right font-mono font-bold">
                    {formatCurrency(Math.abs(Number(goldRateCutAmount || 0)))}
                  </td>
                </tr>
              )}
              {hasSilverCut && (
                <tr>
                  <td className="font-bold">SILVER (S)</td>
                  <td className="text-right font-mono">₹{formatMetalRate(silverRateCutRate)}</td>
                  <td className="text-right font-mono">
                    {formatFineWeight(Math.abs(Number(silverRateCutWeight || 0)), 3)}g
                  </td>
                  <td className="text-right font-mono">100.00%</td>
                  <td className="text-right font-mono font-bold">
                    {formatCurrency(Math.abs(Number(silverRateCutAmount || 0)))}
                  </td>
                </tr>
              )}
            </tbody>
            {hasGoldCut && hasSilverCut && (
              <tfoot>
                <tr style={{ background: '#f8fafc', borderTop: '1px solid #0f172a' }}>
                  <td colSpan={4} className="text-right font-bold">
                    Total Bhav Cut Amount:
                  </td>
                  <td className="text-right font-mono font-bold">
                    {formatCurrency(
                      Math.abs(Number(goldRateCutAmount || 0)) + Math.abs(Number(silverRateCutAmount || 0))
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {/* SECTION 3: Payment Mode + 3-Row (Dt Old / Dt New / [BOLD] Dt Final) Gold | Silver | Cash (J/B) Matrix */}
      <div className="ks-section-box">
        <div className="ks-payment-mode-bar">
          <span className="ks-section-title">PAYMENT MODE:</span>
          <div className="ks-payment-pills">
            {payments && payments.length > 0 ? (
              payments.map((p, idx) => {
                const isMetalPay = p.payment_mode === 'GOLD' || p.payment_mode === 'SILVER';
                const rawRate = Number(p.metal_rate || 0);
                const parsedNoteRate =
                  isMetalPay && rawRate <= 0 && p.notes
                    ? Number((p.notes.match(/@\s*₹?\s*([0-9,]+(?:\.[0-9]+)?)\s*\/g/i)?.[1] || '0').replace(/,/g, ''))
                    : 0;
                const effRate = rawRate > 0 ? rawRate : parsedNoteRate;
                const dispAmt =
                  isMetalPay && !isFineToFineMode && Number(p.amount || 0) === 0 && Number(p.metal_weight || 0) > 0 && effRate > 0
                    ? Math.round(Number(p.metal_weight) * effRate * 100) / 100
                    : Number(p.amount || 0);

                const extras: string[] = [];
                if (p.metal_weight) {
                  extras.push(
                    effRate > 0 && !isFineToFineMode
                      ? `${formatWeight(p.metal_weight, 3)}g @ ₹${formatMetalRate(effRate)}/g`
                      : `${formatWeight(p.metal_weight, 3)}g Fine`
                  );
                }
                if (p.received_in) extras.push(p.received_in);
                if (p.reference_number) extras.push(`Ref: ${p.reference_number}`);
                if (p.payer_name && p.payer_name !== partyName) extras.push(`By: ${p.payer_name}`);

                return (
                  <span key={p.id || idx} className="ks-pay-chip">
                    <strong>{p.payment_mode}</strong>
                    {extras.length > 0 ? ` (${extras.join(' • ')})` : ''}:{' '}
                    <strong className="font-mono">
                      {isMetalPay && (isFineToFineMode || dispAmt <= 0) && p.metal_weight
                        ? `${formatWeight(p.metal_weight, 3)}g`
                        : formatCurrency(dispAmt)}
                    </strong>
                  </span>
                );
              })
            ) : (
              <span className="ks-no-pay">No Upfront Payment (Balance on Khata Account)</span>
            )}
          </div>
        </div>

        {/* 3-Row Old / New / [BOLD] Final Khata Matrix: Gold (J/B) | Silver (J/B) | Cash (J/B) */}
        {profile.show_party_khata_summary && (
          <table className="ks-khata-matrix-table">
            <thead>
              <tr>
                <th className="text-left">Date / Khata</th>
                <th className="text-right">Gold (J / B)</th>
                <th className="text-right">Silver (J / B)</th>
                <th className="text-right">Cash (J / B)</th>
              </tr>
            </thead>
            <tbody>
              {/* Row 1: Dt Old */}
              <tr className="ks-matrix-row ks-row-old">
                <td className="ks-row-label font-mono">
                  <strong>{dateDisplay}</strong> Old
                </td>
                <td className="text-right">{formatMetalJB(prevGold, false)}</td>
                <td className="text-right">{formatMetalJB(prevSilver, false)}</td>
                <td className="text-right">{formatCashJB(prevCash, false)}</td>
              </tr>

              {/* Row 2: Dt New */}
              <tr className="ks-matrix-row ks-row-new">
                <td className="ks-row-label font-mono">
                  <strong>{dateDisplay}</strong> New
                </td>
                <td className="text-right">{formatMetalJB(newGoldDelta, false)}</td>
                <td className="text-right">{formatMetalJB(newSilverDelta, false)}</td>
                <td className="text-right">
                  <div>{formatCashJB(newCashDelta, false)}</div>
                  {Math.abs(newCashBill) > 0.005 && Math.abs(effectiveCashPaid) > 0.005 && (
                    <div className="ks-cash-subbreakdown font-mono">
                      (Bill {formatCurrency(Math.abs(newCashBill))} − Paid {formatCurrency(Math.abs(effectiveCashPaid))})
                    </div>
                  )}
                </td>
              </tr>

              {/* Row 3: [with Bold] Dt Final — Highlighted Boxed Row */}
              <tr className="ks-matrix-row ks-row-final-bold">
                <td className="ks-row-label font-mono">
                  <strong>{dateDisplay} FINAL</strong>
                </td>
                <td className="text-right">{formatMetalJB(closeGold, true)}</td>
                <td className="text-right">{formatMetalJB(closeSilver, true)}</td>
                <td className="text-right">{formatCashJB(closeCash, true)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {notes && (
        <div className="ks-notes-line">
          <strong>Notes:</strong> {notes}
        </div>
      )}

      {/* Signatures & Footer */}
      <div className="ks-signatures-grid">
        <div className="ks-sign-box">
          <span>{leftSignatureLabel}</span>
        </div>
        <div className="ks-sign-box">
          <span>
            {profile.show_shop_name
              ? `For ${shopProfile?.name || 'JEWEL SUITE STORE'} (Auth. Signatory)`
              : 'Authorized Signatory'}
          </span>
        </div>
      </div>

      <BillPrintFooter printSettings={printSettings} isGstBill={isGstBill} />
    </>
  );
};
