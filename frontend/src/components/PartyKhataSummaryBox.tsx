import React from 'react';
import { formatCurrency, formatFineWeight } from '../utils/precision';

export interface PartyKhataSummaryBoxProps {
  partyType: 'CUSTOMER' | 'SUPPLIER';
  billDate?: string | null;
  previousBalance?: number;
  closingBalance?: number;
  cashPaid?: number;
  isCashRefundFlow?: boolean;

  previousGoldBalance?: number;
  closingGoldBalance?: number;
  goldPaidOrExch?: number;

  previousSilverBalance?: number;
  closingSilverBalance?: number;
  silverPaidOrExch?: number;
}

function formatDisplayDate(raw?: string | null): string {
  if (!raw) return '';
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return raw.trim();
}

export const PartyKhataSummaryBox: React.FC<PartyKhataSummaryBoxProps> = ({
  partyType,
  billDate,
  previousBalance = 0,
  closingBalance,
  cashPaid = 0,
  isCashRefundFlow = false,
  previousGoldBalance = 0,
  closingGoldBalance,
  goldPaidOrExch = 0,
  previousSilverBalance = 0,
  closingSilverBalance,
  silverPaidOrExch = 0,
}) => {
  const dateLabel = formatDisplayDate(billDate);
  const isSupplier = partyType === 'SUPPLIER';

  const fmtCashVal = (v: number, upper = false) => {
    if (Math.abs(v) <= 0.005) return `₹0.00 (${upper ? 'NIL' : 'Nil'})`;
    const posTag = isSupplier
      ? upper
        ? 'PAYABLE / Cr'
        : 'Payable / Cr'
      : upper
        ? 'BAAKI'
        : 'Baaki';
    const negTag = isSupplier
      ? upper
        ? 'ADVANCE / Dr'
        : 'Advance / Dr'
      : upper
        ? 'JAMA'
        : 'Jama';
    return `${formatCurrency(Math.abs(v))} (${v > 0 ? posTag : negTag})`;
  };

  const fmtMetalVal = (v: number, upper = false) => {
    if (Math.abs(v) <= 0.0005) return `0.000g (${upper ? 'NIL' : 'Nil'})`;
    const posTag = isSupplier ? 'Cr' : upper ? 'BAAKI' : 'Baaki';
    const negTag = isSupplier ? 'Dr' : upper ? 'JAMA' : 'Jama';
    return `${formatFineWeight(Math.abs(v), 3)}g (${v > 0 ? posTag : negTag})`;
  };

  // --- Cash / Currency Running Breakdown ---
  // Guaranteed invariant: prevCash + newCashBill - effectiveCashPaid === closeCash
  const prevCash = Number(previousBalance || 0);
  const closeCash = Number(closingBalance ?? prevCash);
  const effectiveCashPaid = isCashRefundFlow ? -Number(cashPaid || 0) : Number(cashPaid || 0);
  const newCashBill = Number((closeCash - prevCash + effectiveCashPaid).toFixed(2));
  const totalCashBeforePay = Number((prevCash + newCashBill).toFixed(2));
  const hasCashActivity =
    Math.abs(newCashBill) > 0.005 || Math.abs(effectiveCashPaid) > 0.005;

  // --- Gold Running Breakdown ---
  // Guaranteed invariant: prevGold + newGoldBill - paidGold === closeGold
  const prevGold = Number(previousGoldBalance || 0);
  const closeGold = Number(closingGoldBalance ?? prevGold);
  const paidGold = Number(goldPaidOrExch || 0);
  const newGoldBill = Number((closeGold - prevGold + paidGold).toFixed(4));
  const totalGoldBeforePay = Number((prevGold + newGoldBill).toFixed(4));
  const showGoldSection =
    Math.abs(prevGold) > 0.0005 ||
    Math.abs(closeGold) > 0.0005 ||
    Math.abs(newGoldBill) > 0.0005 ||
    Math.abs(paidGold) > 0.0005;
  const hasGoldActivity =
    Math.abs(newGoldBill) > 0.0005 || Math.abs(paidGold) > 0.0005;

  // --- Silver Running Breakdown ---
  const prevSilver = Number(previousSilverBalance || 0);
  const closeSilver = Number(closingSilverBalance ?? prevSilver);
  const paidSilver = Number(silverPaidOrExch || 0);
  const newSilverBill = Number((closeSilver - prevSilver + paidSilver).toFixed(4));
  const totalSilverBeforePay = Number((prevSilver + newSilverBill).toFixed(4));
  const showSilverSection =
    Math.abs(prevSilver) > 0.0005 ||
    Math.abs(closeSilver) > 0.0005 ||
    Math.abs(newSilverBill) > 0.0005 ||
    Math.abs(paidSilver) > 0.0005;
  const hasSilverActivity =
    Math.abs(newSilverBill) > 0.0005 || Math.abs(paidSilver) > 0.0005;

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '6px',
    padding: '1px 0',
    lineHeight: 1.3,
  };

  return (
    <div
      className="party-khata-summary-box"
      style={{
        marginTop: '8px',
        marginBottom: '6px',
        padding: '6px 8px',
        border: '1px solid #cbd5e1',
        borderRadius: '5px',
        background: '#f8fafc',
        color: '#0f172a',
        fontSize: '10.5px',
        lineHeight: 1.3,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '6px',
          fontSize: '9.5px',
          fontWeight: 700,
          letterSpacing: '0.03em',
          color: '#334155',
          paddingBottom: '3px',
          marginBottom: '4px',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <span>
          {isSupplier
            ? 'Supplier Khata Summary (पिछला और कुल बाकी)'
            : 'Party Khata Summary (पिछला और कुल बाकी)'}
        </span>
        {dateLabel && (
          <span className="font-mono" style={{ whiteSpace: 'nowrap', color: '#475569', fontSize: '9.5px' }}>
            {dateLabel}
          </span>
        )}
      </div>

      {/* CASH / CURRENCY KHATA */}
      <div style={{ fontSize: '10.5px', color: '#334155' }}>
        <div style={rowStyle}>
          <span style={{ whiteSpace: 'nowrap' }}>Old Due (Pichla Baaki):</span>
          <strong
            className="font-mono"
            style={{
              color: prevCash > 0.005 ? (isSupplier ? '#b45309' : '#b91c1c') : prevCash < -0.005 ? '#047857' : '#334155',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {fmtCashVal(prevCash)}
          </strong>
        </div>

        {hasCashActivity && Math.abs(newCashBill) > 0.005 && (
          <div style={rowStyle}>
            <span style={{ whiteSpace: 'nowrap' }}>
              {newCashBill >= 0 ? '+ New Bill' : '− Bill Credit'}
              {dateLabel ? ` (${dateLabel})` : ''}:
            </span>
            <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0, color: '#0f172a' }}>
              {newCashBill >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(newCashBill))}
            </strong>
          </div>
        )}

        {hasCashActivity && Math.abs(newCashBill) > 0.005 && Math.abs(effectiveCashPaid) > 0.005 && (
          <div
            style={{
              ...rowStyle,
              borderTop: '1px dotted #cbd5e1',
              marginTop: '2px',
              paddingTop: '2px',
            }}
          >
            <span style={{ whiteSpace: 'nowrap' }}>= Total Balance:</span>
            <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0, color: '#0f172a' }}>
              {fmtCashVal(totalCashBeforePay)}
            </strong>
          </div>
        )}

        {hasCashActivity && Math.abs(effectiveCashPaid) > 0.005 && (
          <div style={{ ...rowStyle, color: '#047857' }}>
            <span style={{ whiteSpace: 'nowrap' }}>
              {effectiveCashPaid > 0 ? '− Paid' : '+ Refund'}
              {dateLabel ? ` (${dateLabel})` : ''}:
            </span>
            <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              {effectiveCashPaid > 0 ? '−' : '+'}
              {formatCurrency(Math.abs(effectiveCashPaid))}
            </strong>
          </div>
        )}

        <div
          style={{
            ...rowStyle,
            fontSize: '11px',
            fontWeight: 800,
            paddingTop: '3px',
            marginTop: '2px',
            borderTop: '1px dashed #cbd5e1',
          }}
        >
          <span style={{ whiteSpace: 'nowrap' }}>
            = New Balance{dateLabel ? ` (${dateLabel})` : ''}:
          </span>
          <strong
            className="font-mono"
            style={{
              color: closeCash > 0.005 ? '#b91c1c' : '#047857',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {fmtCashVal(closeCash, true)}
          </strong>
        </div>
      </div>

      {/* GOLD FINE KHATA (g) */}
      {showGoldSection && (
        <div
          style={{
            fontSize: '10px',
            paddingTop: '4px',
            marginTop: '4px',
            borderTop: '1px solid #e2e8f0',
            color: '#92400e',
          }}
        >
          {!hasGoldActivity ? (
            <div style={rowStyle}>
              <span style={{ whiteSpace: 'nowrap' }}>🟡 Gold Khata (Old Due):</span>
              <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                {fmtMetalVal(closeGold, true)}
              </strong>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '9.5px', fontWeight: 700, marginBottom: '1px' }}>
                🟡 Gold Fine Khata (g)
              </div>
              <div style={rowStyle}>
                <span style={{ whiteSpace: 'nowrap' }}>Old Due:</span>
                <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {fmtMetalVal(prevGold)}
                </strong>
              </div>
              {Math.abs(newGoldBill) > 0.0005 && (
                <div style={rowStyle}>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {newGoldBill >= 0 ? '+ New Bill' : '− Bill Adj'}
                    {dateLabel ? ` (${dateLabel})` : ''}:
                  </span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {newGoldBill >= 0 ? '+' : '−'}
                    {formatFineWeight(Math.abs(newGoldBill), 3)}g
                  </strong>
                </div>
              )}
              {Math.abs(newGoldBill) > 0.0005 && Math.abs(paidGold) > 0.0005 && (
                <div
                  style={{
                    ...rowStyle,
                    borderTop: '1px dotted #fcd34d',
                    marginTop: '1px',
                    paddingTop: '2px',
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap' }}>= Total Balance:</span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {fmtMetalVal(totalGoldBeforePay)}
                  </strong>
                </div>
              )}
              {Math.abs(paidGold) > 0.0005 && (
                <div style={{ ...rowStyle, color: '#047857' }}>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {paidGold > 0 ? '− Paid / Received' : '+ Returned'}
                    {dateLabel ? ` (${dateLabel})` : ''}:
                  </span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {paidGold > 0 ? '−' : '+'}
                    {formatFineWeight(Math.abs(paidGold), 3)}g
                  </strong>
                </div>
              )}
              <div
                style={{
                  ...rowStyle,
                  fontSize: '10.5px',
                  fontWeight: 800,
                  paddingTop: '2px',
                  marginTop: '2px',
                  borderTop: '1px dashed #fcd34d',
                }}
              >
                <span style={{ whiteSpace: 'nowrap' }}>
                  = New Balance{dateLabel ? ` (${dateLabel})` : ''}:
                </span>
                <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {fmtMetalVal(closeGold, true)}
                </strong>
              </div>
            </>
          )}
        </div>
      )}

      {/* SILVER FINE KHATA (g) */}
      {showSilverSection && (
        <div
          style={{
            fontSize: '10px',
            paddingTop: '4px',
            marginTop: '4px',
            borderTop: '1px solid #e2e8f0',
            color: '#334155',
          }}
        >
          {!hasSilverActivity ? (
            <div style={rowStyle}>
              <span style={{ whiteSpace: 'nowrap' }}>⚪ Silver Khata (Old Due):</span>
              <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                {fmtMetalVal(closeSilver, true)}
              </strong>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '9.5px', fontWeight: 700, marginBottom: '1px' }}>
                ⚪ Silver Fine Khata (g)
              </div>
              <div style={rowStyle}>
                <span style={{ whiteSpace: 'nowrap' }}>Old Due:</span>
                <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {fmtMetalVal(prevSilver)}
                </strong>
              </div>
              {Math.abs(newSilverBill) > 0.0005 && (
                <div style={rowStyle}>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {newSilverBill >= 0 ? '+ New Bill' : '− Bill Adj'}
                    {dateLabel ? ` (${dateLabel})` : ''}:
                  </span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {newSilverBill >= 0 ? '+' : '−'}
                    {formatFineWeight(Math.abs(newSilverBill), 3)}g
                  </strong>
                </div>
              )}
              {Math.abs(newSilverBill) > 0.0005 && Math.abs(paidSilver) > 0.0005 && (
                <div
                  style={{
                    ...rowStyle,
                    borderTop: '1px dotted #cbd5e1',
                    marginTop: '1px',
                    paddingTop: '2px',
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap' }}>= Total Balance:</span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {fmtMetalVal(totalSilverBeforePay)}
                  </strong>
                </div>
              )}
              {Math.abs(paidSilver) > 0.0005 && (
                <div style={{ ...rowStyle, color: '#047857' }}>
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {paidSilver > 0 ? '− Paid / Received' : '+ Returned'}
                    {dateLabel ? ` (${dateLabel})` : ''}:
                  </span>
                  <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {paidSilver > 0 ? '−' : '+'}
                    {formatFineWeight(Math.abs(paidSilver), 3)}g
                  </strong>
                </div>
              )}
              <div
                style={{
                  ...rowStyle,
                  fontSize: '10.5px',
                  fontWeight: 800,
                  paddingTop: '2px',
                  marginTop: '2px',
                  borderTop: '1px dashed #cbd5e1',
                }}
              >
                <span style={{ whiteSpace: 'nowrap' }}>
                  = New Balance{dateLabel ? ` (${dateLabel})` : ''}:
                </span>
                <strong className="font-mono" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {fmtMetalVal(closeSilver, true)}
                </strong>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
