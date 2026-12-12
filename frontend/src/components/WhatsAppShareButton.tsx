import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageCircle,
  Send,
  Copy,
  Check,
  X,
  Loader2,
  Phone,
  QrCode,
  Unlink,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { customerApi, supplierApi } from '../services/masters';
import { PageSize } from '../services/settings';
import {
  WhatsAppConnectionState,
  buildWhatsAppPdfCaption,
  connectWhatsAppEngine,
  disconnectWhatsAppEngine,
  generateAndStageBillPdf,
  getWhatsAppEngineStatus,
  normalizeWhatsAppPhone,
  openWhatsAppChat,
  sendBillPdfDirectlyViaWhatsApp,
  sendBillTextDirectlyViaWhatsApp,
} from '../utils/whatsappShare';

export interface WhatsAppShareButtonProps {
  /** Pre-filled customer / supplier phone number */
  defaultPhone?: string | null;
  /** Optional party ID to auto-fetch latest phone / save newly typed phone */
  partyId?: string | null;
  /** Party type for auto-fetching phone */
  partyType?: 'CUSTOMER' | 'SUPPLIER';
  /** Customer / supplier display name */
  partyName?: string | null;
  /** Shop name for short PDF caption */
  shopName?: string | null;
  /** Document identifier (e.g. BILL-2026-000012) */
  documentNumber?: string;
  /** Active configured print page size */
  pageSize?: PageSize;
  /** Builds the pre-formatted WhatsApp text summary */
  buildMessage: () => string;
  /** Button label (defaults to "WhatsApp") */
  label?: string;
}

const DEFAULT_WA_STATE: WhatsAppConnectionState = {
  status: 'DISCONNECTED',
  qrDataUrl: null,
  connectedPhone: null,
  connectedName: null,
  lastError: null,
};

export const WhatsAppShareButton: React.FC<WhatsAppShareButtonProps> = ({
  defaultPhone,
  partyId,
  partyType = 'CUSTOMER',
  partyName,
  shopName,
  documentNumber,
  pageSize = 'A4',
  buildMessage,
  label = 'WhatsApp',
}) => {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [hadSavedPhone, setHadSavedPhone] = useState(false);
  const [fetchingPhone, setFetchingPhone] = useState(false);
  const [saveToParty, setSaveToParty] = useState(true);
  const [message, setMessage] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  const [waState, setWaState] = useState<WhatsAppConnectionState>(DEFAULT_WA_STATE);
  const [connectingWa, setConnectingWa] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Poll live QR / connection status while modal is open and connecting or displaying QR
  useEffect(() => {
    if (!open) return;
    if (waState.status !== 'CONNECTING' && waState.status !== 'QR_READY') return;

    const timer = setInterval(async () => {
      try {
        const next = await getWhatsAppEngineStatus();
        setWaState(next);
      } catch {
        // Ignore transient poll errors
      }
    }, 1800);

    return () => clearInterval(timer);
  }, [open, waState.status]);

  const handleOpen = async () => {
    const cleanedInitial = (defaultPhone || '').replace(/[^\d+]/g, '');
    setPhone(cleanedInitial);
    setHadSavedPhone(Boolean(normalizeWhatsAppPhone(cleanedInitial)));
    setSaveToParty(true);
    setMessage(buildMessage());
    setCopiedText(false);
    setSentNotice(null);
    setErrorMsg(null);
    setOpen(true);

    // Fetch live WhatsApp linked-device status in parallel with party phone lookup
    getWhatsAppEngineStatus()
      .then(setWaState)
      .catch(() => setWaState(DEFAULT_WA_STATE));

    if (!normalizeWhatsAppPhone(cleanedInitial) && partyId) {
      setFetchingPhone(true);
      try {
        if (partyType === 'SUPPLIER') {
          const sup = await supplierApi.getById(partyId);
          const fetched = (sup?.phone || sup?.alternate_phone || '').replace(/[^\d+]/g, '');
          if (normalizeWhatsAppPhone(fetched)) {
            setPhone(fetched);
            setHadSavedPhone(true);
          }
        } else {
          const cust = await customerApi.getById(partyId);
          const fetched = (cust?.phone || cust?.alternate_phone || '').replace(/[^\d+]/g, '');
          if (normalizeWhatsAppPhone(fetched)) {
            setPhone(fetched);
            setHadSavedPhone(true);
          }
        }
      } catch {
        // Ignore fetch errors
      } finally {
        setFetchingPhone(false);
      }
    }
  };

  const maybePersistPartyPhone = async () => {
    if (hadSavedPhone || !saveToParty || !partyId) return;
    const cleanDigits = phone.replace(/\D/g, '');
    if (cleanDigits.length < 10) return;
    const isWalkIn = (partyName || '').toLowerCase().includes('walk-in');
    if (isWalkIn) return;
    try {
      if (partyType === 'SUPPLIER') {
        await supplierApi.update(partyId, { phone: cleanDigits.slice(-10) });
      } else {
        await customerApi.update(partyId, { phone: cleanDigits.slice(-10) });
      }
      setHadSavedPhone(true);
    } catch {
      // Non-blocking
    }
  };

  const handleConnectWhatsApp = async () => {
    setConnectingWa(true);
    setErrorMsg(null);
    try {
      const next = await connectWhatsAppEngine();
      setWaState(next);
    } catch (err: any) {
      setErrorMsg(err?.message || 'WhatsApp connect nahi ho paya. Internet check karein.');
    } finally {
      setConnectingWa(false);
    }
  };

  const handleDisconnectWhatsApp = async () => {
    try {
      const next = await disconnectWhatsAppEngine();
      setWaState(next);
      setSentNotice(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Disconnect failed');
    }
  };

  /**
   * 1-CLICK AUTOMATIC PDF ATTACH & SEND!
   * When WhatsApp is linked, sends the REAL PDF directly to the party's WhatsApp — zero Ctrl+V, zero manual click!
   */
  const handleDirectSendPdf = async () => {
    const normalized = normalizeWhatsAppPhone(phone);
    if (!normalized) {
      setErrorMsg('Please enter a valid 10-digit WhatsApp mobile number.');
      return;
    }

    setIsSending(true);
    setErrorMsg(null);
    setSentNotice(null);
    try {
      await maybePersistPartyPhone();
      const caption = buildWhatsAppPdfCaption(documentNumber, partyName, shopName);
      const res = await sendBillPdfDirectlyViaWhatsApp({
        phone: normalized,
        documentNumber: documentNumber || 'Jewel_Bill',
        pageSize,
        caption,
      });
      setSentNotice(`✅ ${res.filename} direct WhatsApp par send ho gaya (+${res.phone})!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'PDF send fail hua. Connection check karein.');
      getWhatsAppEngineStatus().then(setWaState).catch(() => {});
    } finally {
      setIsSending(false);
    }
  };

  const handleDirectSendText = async () => {
    const normalized = normalizeWhatsAppPhone(phone);
    if (!normalized) {
      setErrorMsg('Please enter a valid 10-digit WhatsApp mobile number.');
      return;
    }

    if (waState.status === 'CONNECTED') {
      setIsSending(true);
      setErrorMsg(null);
      setSentNotice(null);
      try {
        await maybePersistPartyPhone();
        const res = await sendBillTextDirectlyViaWhatsApp({ phone: normalized, message });
        setSentNotice(`✅ Bill message direct WhatsApp par send ho gaya (+${res.phone})!`);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Message send fail hua.');
      } finally {
        setIsSending(false);
      }
      return;
    }

    await maybePersistPartyPhone();
    await openWhatsAppChat(phone, message, 'WEB');
  };

  const handleFallbackWhatsAppWeb = async () => {
    setIsSending(true);
    setErrorMsg(null);
    try {
      await maybePersistPartyPhone();
      await generateAndStageBillPdf(documentNumber || 'Jewel_Bill', pageSize);
      const caption = buildWhatsAppPdfCaption(documentNumber, partyName, shopName);
      await openWhatsAppChat(phone, caption, 'WEB');
      setSentNotice('WhatsApp Web khul gaya hai — PDF clipboard mein hai (Ctrl+V → Enter).');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not open WhatsApp Web.');
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = message;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    }
  };

  const normalizedPreview = normalizeWhatsAppPhone(phone);
  const isLinked = waState.status === 'CONNECTED';

  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={handleOpen}
        title="Send Bill PDF directly on WhatsApp"
        style={{
          background: '#ecfdf5',
          border: '1px solid #10b981',
          color: '#047857',
          fontWeight: 700,
          gap: '0.35rem',
        }}
      >
        <MessageCircle size={15} />
        <span>{label}</span>
      </button>

      {open &&
        createPortal(
          <div
            className="modal-backdrop no-print"
            style={{ zIndex: 10050 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              className="modal-dialog"
              role="dialog"
              aria-modal="true"
              style={{
                width: '360px',
                maxWidth: 'calc(100vw - 1.5rem)',
                background: 'var(--bg-surface)',
                borderRadius: '12px',
                border: '1.5px solid #10b981',
                boxShadow: '0 18px 42px rgba(0,0,0,0.28)',
                overflow: 'hidden',
                textTransform: 'none',
              }}
            >
              {/* Compact Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.62rem 0.9rem',
                  background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                  color: '#ffffff',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                  <MessageCircle size={17} style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', lineHeight: 1.2 }}>
                      WhatsApp Auto-Send PDF
                    </div>
                    <div
                      style={{
                        fontSize: '0.68rem',
                        opacity: 0.92,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {documentNumber || 'BILL'}.pdf
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="close-btn"
                  onClick={() => setOpen(false)}
                  style={{
                    background: 'rgba(255,255,255,0.18)',
                    border: 'none',
                    color: '#ffffff',
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <X size={14} />
                </button>
              </div>

              {/* Compact Square Body */}
              <div style={{ padding: '0.8rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {/* WhatsApp Link Status Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    padding: '0.35rem 0.55rem',
                    borderRadius: '6px',
                    background: isLinked ? '#ecfdf5' : '#fffbeb',
                    border: isLinked ? '1px solid #a7f3d0' : '1px solid #fde68a',
                    fontSize: '0.69rem',
                    fontWeight: 700,
                    color: isLinked ? '#065f46' : '#92400e',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span>{isLinked ? '🟢' : waState.status === 'QR_READY' ? '📱' : '⚪'}</span>
                    <span>
                      {isLinked
                        ? `Linked (+${waState.connectedPhone || 'Shop'})`
                        : waState.status === 'QR_READY'
                          ? 'Scan QR from Phone WhatsApp'
                          : waState.status === 'CONNECTING'
                            ? 'Connecting WhatsApp...'
                            : 'Not Linked (1-Time QR Setup)'}
                    </span>
                  </span>
                  {isLinked && (
                    <button
                      type="button"
                      onClick={handleDisconnectWhatsApp}
                      title="Unlink shop WhatsApp"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#b91c1c',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '2px',
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        padding: 0,
                      }}
                    >
                      <Unlink size={11} />
                      <span>Unlink</span>
                    </button>
                  )}
                </div>

                {/* If NOT Linked: Compact QR Code Setup Box */}
                {!isLinked && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.65rem',
                      borderRadius: '8px',
                      border: '1px dashed var(--border-default)',
                      background: 'var(--bg-app)',
                      textAlign: 'center',
                    }}
                  >
                    {waState.status === 'QR_READY' && waState.qrDataUrl ? (
                      <>
                        <img
                          src={waState.qrDataUrl}
                          alt="Scan WhatsApp QR"
                          style={{
                            width: '175px',
                            height: '175px',
                            borderRadius: '8px',
                            border: '2px solid #10b981',
                            background: '#ffffff',
                          }}
                        />
                        <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                          Phone WhatsApp → <strong>Linked Devices → Link a Device</strong> → Scan karein (sirf 1 baar)
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                          Apna shop WhatsApp <strong>1 baar QR scan</strong> karke link kar lo — uske baad har bill ka <strong>PDF seedha 1 click mein send</strong> hoga!
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={connectingWa || waState.status === 'CONNECTING'}
                          onClick={handleConnectWhatsApp}
                          style={{
                            width: '100%',
                            background: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)',
                            color: '#ffffff',
                            border: 'none',
                            fontWeight: 700,
                          }}
                        >
                          {connectingWa || waState.status === 'CONNECTING' ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              <span>Generating QR...</span>
                            </>
                          ) : (
                            <>
                              <QrCode size={14} />
                              <span>Link WhatsApp (Scan QR)</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                    {waState.lastError && (
                      <div style={{ fontSize: '0.67rem', color: '#b91c1c', fontWeight: 600 }}>
                        {waState.lastError}
                      </div>
                    )}
                  </div>
                )}

                {/* Party Name + Auto-Fetched Phone */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span
                    style={{
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {partyName || 'Customer'}
                  </span>
                  {fetchingPhone ? (
                    <span style={{ fontSize: '0.66rem', color: '#059669', fontWeight: 600 }}>Fetching...</span>
                  ) : normalizedPreview ? (
                    <span
                      style={{
                        fontSize: '0.64rem',
                        fontWeight: 700,
                        color: '#047857',
                        background: '#ecfdf5',
                        border: '1px solid #a7f3d0',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        flexShrink: 0,
                      }}
                    >
                      ✓ +{normalizedPreview}
                    </span>
                  ) : null}
                </div>

                {/* Compact Phone Input */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.4rem 0.65rem',
                    borderRadius: '7px',
                    border: '1px solid var(--border-default)',
                    background: 'var(--bg-input)',
                  }}
                >
                  <Phone size={14} style={{ color: '#059669', flexShrink: 0 }} />
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>+91</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-Digit Mobile No"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                    }}
                  />
                </div>

                {/* Save number checkbox only when party had no saved phone */}
                {!hadSavedPhone && partyId && phone.replace(/\D/g, '').length >= 10 && !(partyName || '').toLowerCase().includes('walk-in') && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.67rem',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={saveToParty}
                      onChange={(e) => setSaveToParty(e.target.checked)}
                    />
                    <span>Save number to party (auto-fetch next time)</span>
                  </label>
                )}

                {/* Primary 1-Click Direct PDF Auto-Send Button (when linked) */}
                {isLinked && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={isSending}
                    onClick={handleDirectSendPdf}
                    style={{
                      width: '100%',
                      background: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)',
                      color: '#ffffff',
                      border: 'none',
                      fontWeight: 700,
                      padding: '0.62rem 0.85rem',
                      fontSize: '0.82rem',
                      boxShadow: '0 3px 10px rgba(18, 140, 126, 0.35)',
                    }}
                  >
                    {isSending ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Attaching &amp; Sending PDF...</span>
                      </>
                    ) : (
                      <>
                        <Send size={15} />
                        <span>Send Bill PDF Directly</span>
                      </>
                    )}
                  </button>
                )}

                {/* Success Notice */}
                {sentNotice && (
                  <div
                    style={{
                      padding: '0.48rem 0.65rem',
                      borderRadius: '7px',
                      background: '#f0fdf4',
                      border: '1px solid #22c55e',
                      color: '#15803d',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                    <span>{sentNotice}</span>
                  </div>
                )}

                {/* Error Notice */}
                {errorMsg && (
                  <div
                    style={{
                      padding: '0.42rem 0.6rem',
                      borderRadius: '6px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      color: '#b91c1c',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                    }}
                  >
                    ⚠️ {errorMsg}
                  </div>
                )}

                {/* Compact Bottom Actions */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    paddingTop: '0.4rem',
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    style={{ flex: 1, fontSize: '0.68rem' }}
                    disabled={isSending}
                    onClick={handleDirectSendText}
                  >
                    <MessageCircle size={12} />
                    <span>Send Text</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    style={{ flex: 1, fontSize: '0.68rem' }}
                    disabled={isSending}
                    onClick={handleFallbackWhatsAppWeb}
                    title="Open WhatsApp Web manually with PDF on clipboard"
                  >
                    <ExternalLink size={12} />
                    <span>WA Web</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    style={{ fontSize: '0.68rem' }}
                    onClick={handleCopyText}
                  >
                    {copiedText ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
