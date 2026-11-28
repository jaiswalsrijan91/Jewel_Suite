// frontend/src/components/ExportButtons.tsx
// Compact reusable PDF & Excel export action buttons for all registers, lists, finalized previews & Dashboard.

import React from 'react';
import { FileText, FileSpreadsheet } from 'lucide-react';

interface ExportButtonsProps {
  onExportPdf: () => void;
  onExportExcel: () => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  pdfLabel?: string;
  excelLabel?: string;
}

export const ExportButtons: React.FC<ExportButtonsProps> = ({
  onExportPdf,
  onExportExcel,
  disabled = false,
  size = 'sm',
  pdfLabel = 'PDF',
  excelLabel = 'Excel',
}) => {
  const pad = size === 'sm' ? '0.35rem 0.65rem' : '0.45rem 0.85rem';
  const fontSize = size === 'sm' ? '0.76rem' : '0.82rem';
  const iconSize = size === 'sm' ? 14 : 15;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
      <button
        type="button"
        onClick={onExportPdf}
        disabled={disabled}
        title="Export / Print as PDF"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.32rem',
          padding: pad,
          fontSize,
          fontWeight: 600,
          borderRadius: '6px',
          border: '1px solid rgba(184, 134, 11, 0.45)',
          background: 'rgba(184, 134, 11, 0.1)',
          color: '#b45309',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          whiteSpace: 'nowrap',
        }}
      >
        <FileText size={iconSize} />
        <span>{pdfLabel}</span>
      </button>
      <button
        type="button"
        onClick={onExportExcel}
        disabled={disabled}
        title="Export to Excel (.csv)"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.32rem',
          padding: pad,
          fontSize,
          fontWeight: 600,
          borderRadius: '6px',
          border: '1px solid rgba(5, 150, 105, 0.45)',
          background: 'rgba(5, 150, 105, 0.1)',
          color: '#047857',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          whiteSpace: 'nowrap',
        }}
      >
        <FileSpreadsheet size={iconSize} />
        <span>{excelLabel}</span>
      </button>
    </div>
  );
};
