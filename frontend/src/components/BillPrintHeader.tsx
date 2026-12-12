import React from 'react';
import { PrintSettings, ShopProfile, settingsApi } from '../services/settings';
import {
  getActiveBillPrintProfile,
  normalizePrintSettings,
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
