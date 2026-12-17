import React from 'react';
import { BillFormat, PrintSettings, ShopProfile, settingsApi } from '../services/settings';
import {
  getActiveBillPrintProfile,
  normalizePrintSettings,
  shouldShowCustomerSection,
  shouldShowShopHeader,
} from '../utils/printLayout';

interface BillPrintHeaderProps {
  shopProfile: ShopProfile | null;
  printSettings?: PrintSettings | null;
  isGstBill: boolean;
  copyLabel?: string;
  documentBadge?: string;
}

export const BillPrintHeader: React.FC<BillPrintHeaderProps> = ({
  shopProfile,
  printSettings,
  isGstBill,
  copyLabel,
  documentBadge,
}) => {
  const profile = getActiveBillPrintProfile(printSettings, isGstBill);
  const showHeader = shouldShowShopHeader(printSettings, isGstBill);

  const addressParts = [
    shopProfile?.address,
    shopProfile?.city,
    shopProfile?.state
      ? `${shopProfile.state}${shopProfile?.pincode ? ` - ${shopProfile.pincode}` : ''}`
      : shopProfile?.pincode,
  ].filter(Boolean);

  const showTaxBar =
    (profile.show_phone && Boolean(shopProfile?.phone)) ||
    (profile.show_gstin && Boolean(shopProfile?.gstin)) ||
    (profile.show_pan && Boolean(shopProfile?.pan));

  if (!showHeader && !copyLabel && !documentBadge) {
    return null;
  }

  return (
    <div className="tax-invoice-shop-header" style={{ position: 'relative' }}>
      {(copyLabel || documentBadge) && (
        <div
          className="bill-copy-strip"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginBottom: showHeader ? '6px' : '0',
            fontSize: '10px',
            fontWeight: 800,
            letterSpacing: '0.06em',
          }}
        >
          <span
            style={{
              padding: '2px 7px',
              border: '1px solid #0f172a',
              borderRadius: '3px',
              background: '#f8fafc',
              color: '#0f172a',
            }}
          >
            {documentBadge || (isGstBill ? 'TAX INVOICE (GST)' : 'ESTIMATE / BILL')}
          </span>
          {copyLabel && (
            <span
              style={{
                padding: '2px 7px',
                border: '1px solid #0f172a',
                borderRadius: '3px',
                background: '#fef3c7',
                color: '#0f172a',
              }}
            >
              {copyLabel}
            </span>
          )}
        </div>
      )}

      {showHeader && (
        <>
          {profile.show_logo && shopProfile?.logo_path && (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
              <img
                src={settingsApi.getLogoUrl()}
                alt={shopProfile?.name || 'Shop Logo'}
                style={{ maxHeight: '46px', maxWidth: '160px', objectFit: 'contain' }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
          )}

          {profile.show_shop_name && (
            <>
              <h1 className="tax-invoice-shop-title">
                {shopProfile?.name || 'JEWEL SUITE STORE'}
              </h1>
              {shopProfile?.legal_name &&
                shopProfile.legal_name.trim().toLowerCase() !==
                  (shopProfile?.name || '').trim().toLowerCase() && (
                  <p className="tax-invoice-shop-subtitle">{shopProfile.legal_name}</p>
                )}
            </>
          )}

          {profile.show_address && addressParts.length > 0 && (
            <p className="tax-invoice-shop-address">{addressParts.join(', ')}</p>
          )}

          {showTaxBar && (
            <div className="tax-invoice-shop-tax-bar">
              {profile.show_phone && shopProfile?.phone && (
                <span>
                  Phone: <strong>{shopProfile.phone}</strong>
                </span>
              )}
              {profile.show_gstin && shopProfile?.gstin && (
                <span>
                  GSTIN: <strong>{shopProfile.gstin}</strong>
                </span>
              )}
              {profile.show_pan && shopProfile?.pan && (
                <span>
                  PAN: <strong>{shopProfile.pan}</strong>
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export interface BillCompactSideBySideHeaderProps {
  shopProfile: ShopProfile | null;
  printSettings?: PrintSettings | null;
  isGstBill: boolean;
  copyLabel?: string;
  documentBadge?: string;
  partyHeading?: string;
  partyName?: string | null;
  partyCode?: string | null;
  partyPhone?: string | null;
  partyAddress?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  billHeading?: string;
  billNumber: string;
  billDate: string;
  billStatus?: string;
  extraMetaLabel?: string;
  extraMetaValue?: string | null;
  paymentStatusNode?: React.ReactNode;
}

/**
 * Compact Side-by-Side Header for the NEW 'COMPACT' bill format.
 * Places Shop Details (Hamara) and Customer/Supplier Details side-by-side in a single tight row,
 * with Invoice Number, Date, Status, and Payment Status integrated cleanly without vertical bloat.
 */
export const BillCompactSideBySideHeader: React.FC<BillCompactSideBySideHeaderProps> = ({
  shopProfile,
  printSettings,
  isGstBill,
  copyLabel,
  documentBadge,
  partyHeading = 'BILLED TO (CUSTOMER)',
  partyName,
  partyCode,
  partyPhone,
  partyAddress,
  partyGstin,
  placeOfSupply,
  billHeading = 'BILL DETAILS',
  billNumber,
  billDate,
  billStatus,
  extraMetaLabel,
  extraMetaValue,
  paymentStatusNode,
}) => {
  const profile = getActiveBillPrintProfile(printSettings, isGstBill);
  const showShop = shouldShowShopHeader(printSettings, isGstBill);
  const showParty = shouldShowCustomerSection(printSettings, isGstBill);

  const addressParts = [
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

  const resolvedPlaceOfSupply =
    placeOfSupply || `${shopProfile?.state || 'Maharashtra'} (State Code: 27)`;

  const renderBillMetaInline = (inCard = false) => (
    <div className={inCard ? 'compact-bill-meta-card' : 'compact-bill-meta-inline'}>
      {inCard && <div className="compact-box-kicker">{billHeading}</div>}
      <div className="compact-meta-kv-wrap">
        <span>
          No: <strong className="compact-bill-no font-mono">{billNumber}</strong>
        </span>
        <span>
          Date: <strong className="font-mono">{billDate}</strong>
        </span>
        {extraMetaLabel && extraMetaValue && (
          <span>
            {extraMetaLabel}: <strong className="font-mono">{extraMetaValue}</strong>
          </span>
        )}
        {billStatus && (
          <span className="compact-status-pill">{billStatus}</span>
        )}
        {paymentStatusNode && (
          <span className="compact-pay-status">{paymentStatusNode}</span>
        )}
      </div>
    </div>
  );

  const renderShopCol = () => (
    <div className="compact-party-col compact-shop-col">
      <div className="compact-shop-head-row">
        {profile.show_logo && shopProfile?.logo_path && (
          <img
            src={settingsApi.getLogoUrl()}
            alt={shopProfile?.name || 'Shop Logo'}
            className="compact-shop-logo"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          {profile.show_shop_name && (
            <div className="compact-shop-name">
              {shopProfile?.name || 'JEWEL SUITE STORE'}
              {shopProfile?.legal_name &&
                shopProfile.legal_name.trim().toLowerCase() !==
                  (shopProfile?.name || '').trim().toLowerCase() && (
                  <span className="compact-shop-legal"> ({shopProfile.legal_name})</span>
                )}
            </div>
          )}
          {profile.show_address && addressParts.length > 0 && (
            <div className="compact-subline">{addressParts.join(', ')}</div>
          )}
          {shopTaxParts.length > 0 && (
            <div className="compact-subline font-mono">{shopTaxParts.join('  |  ')}</div>
          )}
        </div>
      </div>
      {showParty && (
        <div className="compact-shop-bill-strip">
          {renderBillMetaInline(false)}
        </div>
      )}
    </div>
  );

  const renderPartyCol = () => (
    <div className="compact-party-col compact-customer-col">
      <div className="compact-box-kicker">{partyHeading}</div>
      {profile.show_customer_name && (
        <div className="compact-customer-name">
          {partyName || 'CASH CUSTOMER'}
          {partyCode ? <span className="compact-party-code font-mono"> ({partyCode})</span> : null}
        </div>
      )}
      <div className="compact-subline">
        {profile.show_customer_phone && (
          <span>
            Ph: <strong className="font-mono">{partyPhone || 'Counter Sale'}</strong>
          </span>
        )}
        {profile.show_customer_phone && profile.show_customer_address && partyAddress ? '  •  ' : ''}
        {profile.show_customer_address && (
          <span>
            Addr: <strong>{partyAddress || 'Counter Sale / In-Store'}</strong>
          </span>
        )}
      </div>
      {(profile.show_place_of_supply || (profile.show_gstin && partyGstin)) && (
        <div className="compact-subline">
          {profile.show_gstin && partyGstin && (
            <span className="font-mono">
              GSTIN: <strong>{partyGstin}</strong>
            </span>
          )}
          {profile.show_gstin && partyGstin && profile.show_place_of_supply ? '  •  ' : ''}
          {profile.show_place_of_supply && (
            <span>
              POS: <strong>{resolvedPlaceOfSupply}</strong>
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="compact-bill-header-block">
      <div className="compact-bill-top-strip">
        <span className="compact-doc-badge">
          {documentBadge || (isGstBill ? 'TAX INVOICE (GST)' : 'ESTIMATE / BILL')}
        </span>
        {!showShop && !showParty && renderBillMetaInline(false)}
        {copyLabel && <span className="compact-copy-badge">{copyLabel}</span>}
      </div>

      {(showShop || showParty) && (
        <div className="compact-bill-parties-grid">
          {showShop && showParty ? (
            <>
              {renderShopCol()}
              {renderPartyCol()}
            </>
          ) : showShop && !showParty ? (
            <>
              {renderShopCol()}
              <div className="compact-party-col">{renderBillMetaInline(true)}</div>
            </>
          ) : (
            <>
              {renderPartyCol()}
              <div className="compact-party-col">{renderBillMetaInline(true)}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

interface BillFormatQuickSwitchProps {
  value?: BillFormat;
  onChange: (nextFormat: BillFormat) => void;
}

export const BillFormatQuickSwitch: React.FC<BillFormatQuickSwitchProps> = ({
  value = 'STANDARD',
  onChange,
}) => {
  const current: BillFormat =
    value === 'COMPACT' ? 'COMPACT' : value === 'KHATA_SLIP' ? 'KHATA_SLIP' : 'STANDARD';
  return (
    <div
      className="bill-format-quick-switch no-print"
      title="Switch between Classic, Compact, and Khata Slip Bill Formats"
    >
      <button
        type="button"
        className={`bf-switch-btn ${current === 'STANDARD' ? 'active' : ''}`}
        onClick={() => current !== 'STANDARD' && onChange('STANDARD')}
      >
        Classic
      </button>
      <button
        type="button"
        className={`bf-switch-btn ${current === 'COMPACT' ? 'active' : ''}`}
        onClick={() => current !== 'COMPACT' && onChange('COMPACT')}
      >
        Compact
      </button>
      <button
        type="button"
        className={`bf-switch-btn ${current === 'KHATA_SLIP' ? 'active' : ''}`}
        onClick={() => current !== 'KHATA_SLIP' && onChange('KHATA_SLIP')}
      >
        Khata Slip
      </button>
    </div>
  );
};

interface BillPrintFooterProps {
  printSettings?: PrintSettings | null;
  isGstBill?: boolean;
}

export const BillPrintFooter: React.FC<BillPrintFooterProps> = ({
  printSettings,
  isGstBill = true,
}) => {
  const s = normalizePrintSettings(printSettings);
  const profile = getActiveBillPrintProfile(s, isGstBill);
  if (!profile.show_footer_terms) {
    return null;
  }

  const footerText = (s.invoice_footer || '').trim();
  const termsLines = (s.terms_and_conditions || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (!footerText && termsLines.length === 0) {
    return null;
  }

  if (s.bill_format === 'COMPACT' || s.bill_format === 'KHATA_SLIP') {
    return (
      <div className="tax-invoice-terms is-compact-terms">
        {footerText && <div className="font-bold">{footerText}</div>}
        {termsLines.length > 0 && (
          <div>{termsLines.join('  •  ')}</div>
        )}
      </div>
    );
  }

  return (
    <div className="tax-invoice-terms">
      {footerText && <p className="font-bold">{footerText}</p>}
      {termsLines.length > 0 && (
        <div style={{ marginTop: footerText ? '3px' : '0' }}>
          {termsLines.map((line, idx) => (
            <p key={idx} style={{ margin: '1px 0' }}>
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
