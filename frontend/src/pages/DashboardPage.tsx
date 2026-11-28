import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { rateApi } from '../services/masters';
import { inventoryApi } from '../services/inventory';
import { financeApi } from '../services/finance';
import { reportsApi, DashboardMetricsData, MetalTrackerItem } from '../services/reports';
import { CurrentRate, StockValuationResponse, FinanceSummary, Metal, MetalPurity } from '../types';
import { ExportButtons } from '../components/ExportButtons';
import { exportToExcelCsv, exportToPdf, UniversalExportOptions } from '../utils/universalExport';
import {
  Scale,
  Layers,
  Wallet,
  Coins,
  Plus,
  Edit3,
  RefreshCw,
  X,
  CheckCircle2,
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  IndianRupee,
  Activity,
  Package,
  Flame,
  Check,
  Eye,
  EyeOff,
} from 'lucide-react';
import './DashboardPage.css';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [rates, setRates] = useState<CurrentRate[]>([]);
  const [metals, setMetals] = useState<Metal[]>([]);
  const [purities, setPurities] = useState<MetalPurity[]>([]);
  const [isLoadingRates, setIsLoadingRates] = useState(false);
  const [valuation, setValuation] = useState<StockValuationResponse | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [reportMetrics, setReportMetrics] = useState<DashboardMetricsData | null>(null);

  // Simple 1-click Mask / Unmask toggle (no password prompt)
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('jewel_dashboard_masked') === '1';
    } catch {
      return false;
    }
  });

  // Dual Book Dashboard Controls (Money ₹ + Metal g)
  const [dashboardView, setDashboardView] = useState<'both' | 'money' | 'metal'>('both');
  const [metalPeriod, setMetalPeriod] = useState<'today' | 'thisMonth' | 'allTime'>('today');
  const [weightBasis, setWeightBasis] = useState<'fine' | 'net'>('fine');

  // Quick Rate Update Modal State
  const [showRateModal, setShowRateModal] = useState(false);
  const [modalMetalId, setModalMetalId] = useState<string>('');
  const [modalPurityId, setModalPurityId] = useState<string>('');
  const [modalRatePerGram, setModalRatePerGram] = useState<string>('');
  const [modalRate10g, setModalRate10g] = useState<string>('');
  const [autoDeriveGold, setAutoDeriveGold] = useState<boolean>(true);
  const [isSavingRate, setIsSavingRate] = useState(false);
  const [rateToast, setRateToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Inline "Today Metal Rate Change (Option in Bottom Line)" State
  const [inlineGoldGram, setInlineGoldGram] = useState<string>('');
  const [inlineGold10g, setInlineGold10g] = useState<string>('');
  const [inlineSilverGram, setInlineSilverGram] = useState<string>('');
  const [inlineSilver1kg, setInlineSilver1kg] = useState<string>('');
  const [isSavingInlineRate, setIsSavingInlineRate] = useState<boolean>(false);

  const fetchDashboardData = useCallback(() => {
    setIsLoadingRates(true);
    rateApi.getCurrentRates()
      .then(setRates)
      .catch((err) => console.error('Failed to load dashboard rates:', err))
      .finally(() => setIsLoadingRates(false));

    rateApi.getMetals()
      .then(setMetals)
      .catch((err) => console.error('Failed to load metals:', err));

    rateApi.getAllPurities()
      .then(setPurities)
      .catch((err) => console.error('Failed to load purities:', err));

    inventoryApi.getValuation()
      .then(setValuation)
      .catch((err) => console.error('Failed to load dashboard stock valuation:', err));

    financeApi.getSummary()
      .then(setFinance)
      .catch((err) => console.error('Failed to load dashboard finance summary:', err));

    reportsApi.getDashboardMetrics()
      .then(setReportMetrics)
      .catch((err) => console.error('Failed to load reporting dashboard metrics:', err));
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Identify key benchmark rates: 24K Gold (Fine) and Fine Silver (999)
  const gold24 = rates.find((r) => r.metal_code?.toUpperCase() === 'GOLD' && (r.purity_code?.toUpperCase() === '24K' || r.purity_name?.toLowerCase().includes('24k') || r.purity_code === '999'));
  const silver999 = rates.find((r) => r.metal_code?.toUpperCase() === 'SILVER' && (r.purity_code === '999' || r.purity_name?.includes('999') || r.purity_code?.toUpperCase() === '24K'));

  const hasActiveGold = metals.length === 0 || metals.some((m) => m.code?.toUpperCase() === 'GOLD' || m.name?.toLowerCase().includes('gold'));
  const hasActiveSilver = metals.length === 0 || metals.some((m) => m.code?.toUpperCase() === 'SILVER' || m.name?.toLowerCase().includes('silver'));

  // Sync inline rate inputs when rates load from DB
  useEffect(() => {
    if (gold24?.rate && !inlineGoldGram) {
      setInlineGoldGram(String(gold24.rate));
      setInlineGold10g(String(Math.round(gold24.rate * 10 * 100) / 100));
    }
    if (silver999?.rate && !inlineSilverGram) {
      setInlineSilverGram(String(silver999.rate));
      setInlineSilver1kg(String(Math.round(silver999.rate * 1000 * 100) / 100));
    }
  }, [gold24, silver999, inlineGoldGram, inlineSilverGram]);

  // Simple 1-click Mask / Unmask Toggle (no password required)
  const togglePrivacyMode = () => {
    setIsPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('jewel_dashboard_masked', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      setRateToast({
        type: 'success',
        message: next ? 'Figures Masked (Hidden).' : 'Figures Unmasked (Live).',
      });
      return next;
    });
  };

  // Helper to format currency numbers respecting Privacy / Confidential Counter Mode
  const formatAmount = (val?: number | null, fallback = '₹0.00'): string => {
    if (isPrivacyMode) {
      return '••••••••';
    }
    if (val === undefined || val === null || isNaN(val)) {
      return fallback;
    }
    return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Helper to format metal weights (grams) respecting Privacy Mode
  const formatWeight = (val?: number | null, showSign = false): string => {
    if (isPrivacyMode) {
      return '•••• g';
    }
    const num = Number(val || 0);
    if (isNaN(num)) return '0.000 g';
    const prefix = showSign && num > 0 ? '+' : '';
    return `${prefix}${num.toFixed(3)} g`;
  };

  const metalTrackerRows: MetalTrackerItem[] = useMemo(() => {
    if (reportMetrics?.metalTracker && reportMetrics.metalTracker.length > 0) {
      return reportMetrics.metalTracker.filter((m) => {
        const code = (m.metalCode || '').toUpperCase();
        const name = (m.metalName || '').toUpperCase();
        if (code === 'GOLD' || code === 'SILVER' || name.includes('GOLD') || name.includes('SILVER')) {
          return true;
        }
        const all = m.periods.allTime;
        return (
          m.stockFineWeight > 0 ||
          m.stockNetWeight > 0 ||
          m.girviFineWeight > 0 ||
          m.karigarFineWeight > 0 ||
          all.totalBuy.fineWeight > 0 ||
          all.sale.fineWeight > 0
        );
      });
    }
    const emptyP = { grossWeight: 0, netWeight: 0, fineWeight: 0, value: 0, count: 0 };
    const emptyB = {
      purchase: emptyP,
      directInward: emptyP,
      exchangeIn: emptyP,
      metalToMetalIn: emptyP,
      totalBuy: emptyP,
      retailSale: emptyP,
      metalToMetalOut: emptyP,
      sale: emptyP,
      netFlowFine: 0,
      netFlowNet: 0,
      inwardLiveValue: 0,
      retailSaleValue: 0,
      metalToMetalInValue: 0,
      metalToMetalOutValue: 0,
      metalToMetalNetFine: 0,
      metalToMetalNetValue: 0,
    };
    return [
      {
        metalId: 'fallback-gold',
        metalCode: 'GOLD',
        metalName: 'Gold',
        currentRate: gold24?.rate || 0,
        stockGrossWeight: 0,
        stockNetWeight: 0,
        stockFineWeight: 0,
        stockItemsCount: 0,
        stockValue: 0,
        girviFineWeight: 0,
        girviNetWeight: 0,
        karigarFineWeight: 0,
        periods: { today: emptyB, thisMonth: emptyB, allTime: emptyB },
      },
      {
        metalId: 'fallback-silver',
        metalCode: 'SILVER',
        metalName: 'Silver',
        currentRate: silver999?.rate || 0,
        stockGrossWeight: 0,
        stockNetWeight: 0,
        stockFineWeight: 0,
        stockItemsCount: 0,
        stockValue: 0,
        girviFineWeight: 0,
        girviNetWeight: 0,
        karigarFineWeight: 0,
        periods: { today: emptyB, thisMonth: emptyB, allTime: emptyB },
      },
    ];
  }, [reportMetrics, gold24, silver999]);

  const goldTracker = useMemo(
    () =>
      metalTrackerRows.find(
        (m) => m.metalCode?.toUpperCase() === 'GOLD' || m.metalName?.toUpperCase().includes('GOLD')
      ) || metalTrackerRows[0],
    [metalTrackerRows]
  );

  const silverTracker = useMemo(
    () =>
      metalTrackerRows.find(
        (m) => m.metalCode?.toUpperCase() === 'SILVER' || m.metalName?.toUpperCase().includes('SILVER')
      ) || metalTrackerRows[1],
    [metalTrackerRows]
  );

  const metalPeriodLabel =
    metalPeriod === 'today' ? 'Today' : metalPeriod === 'thisMonth' ? 'This Month' : 'All Time';

  const getMetricWt = (stats?: { fineWeight: number; netWeight: number }) => {
    if (!stats) return 0;
    return weightBasis === 'fine' ? stats.fineWeight : stats.netWeight;
  };

  const getNetFlowWt = (row?: MetalTrackerItem) => {
    if (!row) return 0;
    const p = row.periods[metalPeriod];
    return weightBasis === 'fine' ? p.netFlowFine : p.netFlowNet;
  };

  const getStockWt = (row?: MetalTrackerItem) => {
    if (!row) return 0;
    return weightBasis === 'fine' ? row.stockFineWeight : row.stockNetWeight;
  };

  // Live Physical Metal Stock Breakdown (Gold & Silver Fine Wt + Valuation)
  const goldGroups = useMemo(() => {
    return (
      valuation?.groups.filter(
        (g) => g.metal_code?.toUpperCase() === 'GOLD' || g.metal_name?.toUpperCase().includes('GOLD')
      ) || []
    );
  }, [valuation]);

  const silverGroups = useMemo(() => {
    return (
      valuation?.groups.filter(
        (g) => g.metal_code?.toUpperCase() === 'SILVER' || g.metal_name?.toUpperCase().includes('SILVER')
      ) || []
    );
  }, [valuation]);

  const goldFineWeight = useMemo(() => {
    return goldGroups.reduce((acc, g) => acc + (g.fine_weight || 0), 0);
  }, [goldGroups]);

  const goldGrossWeight = useMemo(() => {
    return goldGroups.reduce((acc, g) => acc + (g.gross_weight || 0), 0);
  }, [goldGroups]);

  const goldNetWeight = useMemo(() => {
    return goldGroups.reduce((acc, g) => acc + (g.net_weight || 0), 0);
  }, [goldGroups]);

  const goldItemsCount = useMemo(() => {
    return goldGroups.reduce((acc, g) => acc + (g.item_count || 0), 0);
  }, [goldGroups]);

  const goldValuation = useMemo(() => {
    return goldGroups.reduce((acc, g) => acc + (g.current_valuation || 0), 0);
  }, [goldGroups]);

  const silverFineWeight = useMemo(() => {
    return silverGroups.reduce((acc, g) => acc + (g.fine_weight || 0), 0);
  }, [silverGroups]);

  const silverGrossWeight = useMemo(() => {
    return silverGroups.reduce((acc, g) => acc + (g.gross_weight || 0), 0);
  }, [silverGroups]);

  const silverNetWeight = useMemo(() => {
    return silverGroups.reduce((acc, g) => acc + (g.net_weight || 0), 0);
  }, [silverGroups]);

  const silverItemsCount = useMemo(() => {
    return silverGroups.reduce((acc, g) => acc + (g.item_count || 0), 0);
  }, [silverGroups]);

  const silverValuation = useMemo(() => {
    return silverGroups.reduce((acc, g) => acc + (g.current_valuation || 0), 0);
  }, [silverGroups]);

  const totalMetalValuation = useMemo(() => {
    const sum = goldValuation + silverValuation;
    return sum > 0 ? sum : (valuation?.total_current_valuation ?? 0);
  }, [goldValuation, silverValuation, valuation]);

  // Inline Rate Handlers
  const handleInlineGoldGramChange = (val: string) => {
    setInlineGoldGram(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setInlineGold10g(String(Math.round(num * 10 * 100) / 100));
    } else {
      setInlineGold10g('');
    }
  };

  const handleInlineSilverGramChange = (val: string) => {
    setInlineSilverGram(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setInlineSilver1kg(String(Math.round(num * 1000 * 100) / 100));
    } else {
      setInlineSilver1kg('');
    }
  };

  // Inline "Save Today's Rate" Handler (Directly updates 24K, 999 & auto-derives touch)
  const handleSaveInlineRates = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const goldNum = parseFloat(inlineGoldGram);
    const silverNum = parseFloat(inlineSilverGram);

    if ((!goldNum || goldNum <= 0) && (!silverNum || silverNum <= 0)) {
      setRateToast({ type: 'error', message: 'Please enter a valid Gold or Silver rate greater than 0' });
      return;
    }

    setIsSavingInlineRate(true);
    try {
      // 1. Update Gold 24K and auto-derive 22K (91.67%), 18K (75%), 14K (58.5%)
      if (goldNum > 0) {
        const goldMetal = metals.find((m) => m.code?.toUpperCase() === 'GOLD' || m.name?.toLowerCase().includes('gold')) || metals[0];
        const goldPurities = purities.filter((p) => p.metal_id === goldMetal?.id);
        const targetGold24Purity = goldPurities.find((p) => p.code?.toUpperCase() === '24K' || p.code === '999' || p.name?.toLowerCase().includes('24k') || p.name?.includes('999')) || goldPurities[0];

        if (goldMetal && targetGold24Purity) {
          await rateApi.createRate({
            metal_id: goldMetal.id,
            purity_id: targetGold24Purity.id,
            rate: goldNum,
            unit: 'gram',
            effective_from: new Date().toISOString(),
          });

          // Derive other gold purities
          const otherGoldPurities = goldPurities.filter((p) => p.id !== targetGold24Purity.id);
          for (const p of otherGoldPurities) {
            let tunch = p.tunch_percent;
            if (!tunch) {
              if (p.code?.toUpperCase() === '22K' || p.name?.includes('916')) tunch = 91.67;
              else if (p.code?.toUpperCase() === '18K' || p.name?.includes('750')) tunch = 75.0;
              else if (p.code?.toUpperCase() === '14K' || p.name?.includes('585')) tunch = 58.5;
            }
            if (tunch && tunch > 0) {
              const derived = Math.round(goldNum * (tunch / 100) * 100) / 100;
              await rateApi.createRate({
                metal_id: goldMetal.id,
                purity_id: p.id,
                rate: derived,
                unit: 'gram',
                effective_from: new Date().toISOString(),
              });
            }
          }
        }
      }

      // 2. Update Silver 999 and auto-derive 925, 80 tunch, 70 tunch
      if (silverNum > 0) {
        const silverMetal = metals.find((m) => m.code?.toUpperCase() === 'SILVER' || m.name?.toLowerCase().includes('silver'));
        const silverPurities = purities.filter((p) => p.metal_id === silverMetal?.id);
        const targetSilverPurity = silverPurities.find((p) => p.code === '999' || p.name?.includes('999')) || silverPurities[0];

        if (silverMetal && targetSilverPurity) {
          await rateApi.createRate({
            metal_id: silverMetal.id,
            purity_id: targetSilverPurity.id,
            rate: silverNum,
            unit: 'gram',
            effective_from: new Date().toISOString(),
          });

          // Derive other silver purities
          const otherSilverPurities = silverPurities.filter((p) => p.id !== targetSilverPurity.id);
          for (const p of otherSilverPurities) {
            let tunch = p.tunch_percent;
            if (!tunch) {
              if (p.code === '925' || p.name?.includes('925')) tunch = 92.5;
              else if (p.name?.includes('80')) tunch = 80.0;
              else if (p.name?.includes('70')) tunch = 70.0;
            }
            if (tunch && tunch > 0) {
              const derived = Math.round(silverNum * (tunch / 100) * 100) / 100;
              await rateApi.createRate({
                metal_id: silverMetal.id,
                purity_id: p.id,
                rate: derived,
                unit: 'gram',
                effective_from: new Date().toISOString(),
              });
            }
          }
        }
      }

      setRateToast({
        type: 'success',
        message: "Today's Metal Rates saved & applied successfully across Billing & Inwards!",
      });
      fetchDashboardData();
    } catch (err: any) {
      setRateToast({ type: 'error', message: err.message || 'Failed to update rates' });
    } finally {
      setIsSavingInlineRate(false);
    }
  };

  // Quick Rate Modal Handlers
  const handleOpenRateModal = (metalId?: string, purityId?: string) => {
    const goldMetal = metals.find((m) => m.code?.toUpperCase() === 'GOLD' || m.name?.toLowerCase().includes('gold')) || metals[0];
    const targetMetalId = metalId || goldMetal?.id || '';
    const metalPurities = purities.filter((p) => p.metal_id === targetMetalId);
    const targetPurity = purityId
      ? metalPurities.find((p) => p.id === purityId)
      : metalPurities.find((p) => p.code?.toUpperCase() === '24K' || p.code === '999' || p.name?.toLowerCase().includes('24k') || p.name?.includes('999')) || metalPurities[0];
    const targetPurityId = targetPurity?.id || metalPurities[0]?.id || '';
    const existingRateObj = rates.find((r) => r.purity_id === targetPurityId);
    const existingRate = existingRateObj?.rate ? String(existingRateObj.rate) : '';

    setModalMetalId(targetMetalId);
    setModalPurityId(targetPurityId);
    setModalRatePerGram(existingRate);
    setModalRate10g(existingRate ? String(Math.round(Number(existingRate) * 10 * 100) / 100) : '');
    setAutoDeriveGold(true);
    setShowRateModal(true);
  };

  const handleModalMetalChange = (newMetalId: string) => {
    setModalMetalId(newMetalId);
    const metalPurities = purities.filter((p) => p.metal_id === newMetalId);
    const newPurity = metalPurities.find((p) => p.code?.toUpperCase() === '24K' || p.code === '999' || p.name?.toLowerCase().includes('24k') || p.name?.includes('999')) || metalPurities[0];
    const newPurityId = newPurity?.id || '';
    setModalPurityId(newPurityId);

    const existing = rates.find((r) => r.purity_id === newPurityId);
    const exRate = existing?.rate ? String(existing.rate) : '';
    setModalRatePerGram(exRate);
    setModalRate10g(exRate ? String(Math.round(Number(exRate) * 10 * 100) / 100) : '');
  };

  const handleModalPurityChange = (newPurityId: string) => {
    setModalPurityId(newPurityId);
    const existing = rates.find((r) => r.purity_id === newPurityId);
    const exRate = existing?.rate ? String(existing.rate) : '';
    setModalRatePerGram(exRate);
    setModalRate10g(exRate ? String(Math.round(Number(exRate) * 10 * 100) / 100) : '');
  };

  const handleGramRateChange = (val: string) => {
    setModalRatePerGram(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setModalRate10g(String(Math.round(num * 10 * 100) / 100));
    } else {
      setModalRate10g('');
    }
  };

  const handle10gRateChange = (val: string) => {
    setModalRate10g(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setModalRatePerGram(String(Math.round((num / 10) * 100) / 100));
    } else {
      setModalRatePerGram('');
    }
  };

  // Derive preview for other purities according to touch (tunch %)
  const selectedPurityObj = purities.find((p) => p.id === modalPurityId);
  const selectedMetalObj = metals.find((m) => m.id === modalMetalId);
  const isBenchmark24K = selectedPurityObj && (selectedPurityObj.code?.toUpperCase() === '24K' || selectedPurityObj.code === '999' || selectedPurityObj.name?.includes('24K') || selectedPurityObj.name?.includes('999'));
  const gramVal = parseFloat(modalRatePerGram) || 0;
  const isGold = selectedMetalObj?.code?.toUpperCase() === 'GOLD' || selectedMetalObj?.name?.toLowerCase().includes('gold');
  const isSilver = selectedMetalObj?.code?.toUpperCase() === 'SILVER' || selectedMetalObj?.name?.toLowerCase().includes('silver');

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rateNum = parseFloat(modalRatePerGram);
    if (isNaN(rateNum) || rateNum <= 0) {
      setRateToast({ type: 'error', message: 'Please enter a valid rate greater than 0' });
      return;
    }
    if (!modalMetalId || !modalPurityId) {
      setRateToast({ type: 'error', message: 'Please select metal and purity' });
      return;
    }

    setIsSavingRate(true);
    try {
      // 1. Save target 24K / Pure benchmark rate
      await rateApi.createRate({
        metal_id: modalMetalId,
        purity_id: modalPurityId,
        rate: rateNum,
        unit: 'gram',
        effective_from: new Date().toISOString(),
      });

      // 2. Automatically derive and save rates for ALL other purities of this metal according to touch %
      if (isBenchmark24K && autoDeriveGold) {
        const otherPurities = purities.filter((p) => p.metal_id === modalMetalId && p.id !== modalPurityId);
        for (const p of otherPurities) {
          let tunch = p.tunch_percent;
          if (!tunch) {
            if (p.code?.toUpperCase() === '22K' || p.name?.includes('916')) tunch = 91.67;
            else if (p.code?.toUpperCase() === '18K' || p.name?.includes('750')) tunch = 75.0;
            else if (p.code?.toUpperCase() === '14K' || p.name?.includes('585')) tunch = 58.5;
            else if (p.code === '925' || p.name?.includes('925')) tunch = 92.5;
          }
          if (tunch && tunch > 0) {
            const derivedRate = Math.round(rateNum * (tunch / 100) * 100) / 100;
            await rateApi.createRate({
              metal_id: modalMetalId,
              purity_id: p.id,
              rate: derivedRate,
              unit: 'gram',
              effective_from: new Date().toISOString(),
            });
          }
        }
      }

      setShowRateModal(false);
      setRateToast({
        type: 'success',
        message: "Today's 24K benchmark rate updated! All other purities auto-calculated and synced according to touch.",
      });
      fetchDashboardData();
    } catch (err: any) {
      setRateToast({ type: 'error', message: err.message || 'Failed to update metal rate' });
    } finally {
      setIsSavingRate(false);
    }
  };

  const formatRate = (rateObj?: CurrentRate) => {
    if (!rateObj || !rateObj.rate) return '₹0.00/g';
    return `₹${rateObj.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}/g`;
  };

  const buildDashboardExportOpts = (): UniversalExportOptions => {
    const todayStr = new Date().toISOString().split('T')[0];
    return {
      title: `Jewel Suite Dashboard Summary (${metalPeriodLabel})`,
      subtitle: `Snapshot Date: ${todayStr} | Weight Basis: ${weightBasis.toUpperCase()}`,
      fileName: `Dashboard_Summary`,
      landscape: true,
      summary: [
        { label: 'Today Sale (₹)', value: Number(reportMetrics?.todaySales ?? finance?.today_sales ?? 0).toFixed(2) },
        { label: 'All-Time Sale (₹)', value: Number(reportMetrics?.allTimeSales ?? 0).toFixed(2) },
        { label: 'Today Buy (₹)', value: Number(reportMetrics?.todayPurchases ?? 0).toFixed(2) },
        { label: 'Total Stock Value (₹)', value: Number(totalMetalValuation || 0).toFixed(2) },
        { label: 'Active Girvi (₹)', value: Number(reportMetrics?.activeLoansAmount ?? 0).toFixed(2) },
        { label: 'Cash in Draw (₹)', value: Number(reportMetrics?.cashInDrawer ?? finance?.cash_balance ?? 0).toFixed(2) },
      ],
      sections: [
        {
          title: `METAL TRACKER (${metalPeriodLabel.toUpperCase()} • ${weightBasis.toUpperCase()} WT)`,
          columns: [
            { header: 'Metal' },
            { header: 'Live Rate (₹/g)', align: 'right' },
            { header: 'Total Inward (g)', align: 'right' },
            { header: 'Total Sale Out (g)', align: 'right' },
            { header: 'Net Flow (g)', align: 'right' },
            { header: 'Stock Fine Wt (g)', align: 'right' },
            { header: 'Stock Net Wt (g)', align: 'right' },
            { header: 'Stock Value (₹)', align: 'right' },
          ],
          rows: metalTrackerRows.map((row) => {
            const p = row.periods[metalPeriod];
            return [
              row.metalName,
              Number(row.currentRate || 0).toFixed(2),
              Number(getMetricWt(p.totalBuy)).toFixed(3),
              Number(getMetricWt(p.sale)).toFixed(3),
              Number(getNetFlowWt(row)).toFixed(3),
              Number(row.stockFineWeight || 0).toFixed(3),
              Number(row.stockNetWeight || 0).toFixed(3),
              Number(row.stockValue || 0).toFixed(2),
            ];
          }),
        },
        {
          title: 'PHYSICAL STOCK VALUATION',
          columns: [
            { header: 'Metal' },
            { header: 'Items', align: 'right' },
            { header: 'Gross Wt (g)', align: 'right' },
            { header: 'Net Wt (g)', align: 'right' },
            { header: 'Fine Wt (g)', align: 'right' },
            { header: 'Valuation (₹)', align: 'right' },
          ],
          rows: [
            ['Gold', goldItemsCount, goldGrossWeight.toFixed(3), goldNetWeight.toFixed(3), goldFineWeight.toFixed(3), goldValuation.toFixed(2)],
            ['Silver', silverItemsCount, silverGrossWeight.toFixed(3), silverNetWeight.toFixed(3), silverFineWeight.toFixed(3), silverValuation.toFixed(2)],
          ],
          totalsRow: [
            'TOTAL',
            goldItemsCount + silverItemsCount,
            (goldGrossWeight + silverGrossWeight).toFixed(3),
            (goldNetWeight + silverNetWeight).toFixed(3),
            (goldFineWeight + silverFineWeight).toFixed(3),
            Number(totalMetalValuation || 0).toFixed(2),
          ],
        },
      ],
    };
  };

  return (
    <div className="dashboard-page">
      {/* Toast Notification */}
      {rateToast && (
        <div className={`rate-toast ${rateToast.type}`}>
          <div className="rate-toast-content">
            {rateToast.type === 'success' ? <CheckCircle2 size={18} /> : <X size={18} />}
            <span>{rateToast.message}</span>
          </div>
          <button type="button" className="rate-toast-close" onClick={() => setRateToast(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* TOP HEADER - Exact representation of hand-drawn schematic: "(1) Dashboard  On/Off  [********]" */}
      <div className="sketch-dashboard-header">
        <div className="header-left-cluster">
          <div className="circle-badge-num">1</div>
          <div className="header-title-box">
            <h1 className="header-dashboard-title font-serif">Dashboard</h1>
            <span className="header-system-tag">JEWEL SUITE POS • TERMINAL 01</span>
          </div>

          {/* 1-Click Mask / Unmask Toggle */}
          <div className="counter-privacy-cluster" title="Toggle Mask / Unmask: instantly hide or show dashboard figures">
            <span className="privacy-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {isPrivacyMode ? (
                <EyeOff size={12} style={{ color: '#d97706' }} />
              ) : (
                <Eye size={12} style={{ color: '#059669' }} />
              )}
              Figures:
            </span>
            <button
              type="button"
              className={`toggle-on-off-btn ${isPrivacyMode ? 'mode-privacy-active' : 'mode-live-active'}`}
              onClick={togglePrivacyMode}
              title={isPrivacyMode ? 'Click to Unmask and show live figures' : 'Click to Mask and hide live figures'}
            >
              <div className="toggle-switch-slider" />
              <span className="toggle-text-opt">{isPrivacyMode ? 'Masked' : 'Unmasked'}</span>
            </button>

            <div
              className={`masked-indicator-box ${isPrivacyMode ? 'is-masked' : 'is-visible'}`}
              onClick={togglePrivacyMode}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  togglePrivacyMode();
                }
              }}
              title={isPrivacyMode ? 'Click to Unmask live figures' : 'Click to Mask live figures'}
            >
              {isPrivacyMode ? (
                <>
                  <EyeOff size={13} className="mask-icon text-amber-600" />
                  <span className="asterisks-display font-mono">* * * * * * * *</span>
                </>
              ) : (
                <>
                  <Eye size={13} className="mask-icon text-emerald-600" />
                  <span className="asterisks-display font-mono text-emerald-600">₹ LIVE FIGURES</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="header-right-cluster">
          <ExportButtons
            onExportPdf={() => exportToPdf(buildDashboardExportOpts())}
            onExportExcel={() => exportToExcelCsv(buildDashboardExportOpts())}
            pdfLabel="Export PDF"
            excelLabel="Export Excel"
          />

          <button
            type="button"
            className="btn-refresh-rates"
            onClick={fetchDashboardData}
            title="Refresh all metrics and live rates"
          >
            <RefreshCw size={14} className={isLoadingRates ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="btn-quick-new-bill"
            onClick={() => navigate('/billing/create')}
            title="Create a new sale invoice"
          >
            <Plus size={15} />
            <span>New Sale Bill</span>
          </button>
        </div>
      </div>

      {/* DUAL KHATA VIEW SWITCHER BAR (Money ₹ vs Metal g vs Both) */}
      <div className="dual-khata-bar">
        <div className="dual-khata-pills" role="tablist" aria-label="Dashboard Tracking Mode">
          <button
            type="button"
            role="tab"
            aria-selected={dashboardView === 'both'}
            className={`khata-pill-btn ${dashboardView === 'both' ? 'active' : ''}`}
            onClick={() => setDashboardView('both')}
          >
            <Layers size={14} />
            <span>Both (Money ₹ + Metal g)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dashboardView === 'money'}
            className={`khata-pill-btn ${dashboardView === 'money' ? 'active money-active' : ''}`}
            onClick={() => setDashboardView('money')}
          >
            <IndianRupee size={14} />
            <span>Money / Value (₹)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dashboardView === 'metal'}
            className={`khata-pill-btn ${dashboardView === 'metal' ? 'active metal-active' : ''}`}
            onClick={() => setDashboardView('metal')}
          >
            <Scale size={14} />
            <span>Metal Tracker (g)</span>
          </button>
        </div>

        <div className="dual-khata-hint font-mono">
          <span className="hint-dot" />
          <span>Dual Ledger: Money Value (₹) &amp; Gold / Silver Weight (g) tracked separately</span>
        </div>
      </div>

      {/* =====================================================================
          SECTION 1: MONEY & VALUE TRACKER (₹ RUPEES BOOK)
          ===================================================================== */}
      {dashboardView !== 'metal' && (
        <section className="dashboard-book-section money-book-section">
          <div className="book-section-header">
            <div className="book-section-title-group">
              <div className="book-section-icon money-icon">
                <IndianRupee size={16} />
              </div>
              <div>
                <h2 className="book-section-title font-serif">Money &amp; Value Tracker (₹)</h2>
                <span className="book-section-sub">Sales • Purchases • Collections (Jama) • Customer Due (Baaki)</span>
              </div>
            </div>
            <span className="book-section-pill money-pill font-mono">FINANCIAL BOOK (₹)</span>
          </div>

          {/* ROW 1: 4 MONEY KPI BLOCKS */}
          <div className="dashboard-row-1-blocks">
            {/* BLOCK 1: Sale / Summary with Return & Today Sale */}
            <div
              className="kpi-block kpi-sale-block"
              onClick={() => navigate('/reports?category=SALES&report=sales-summary&preset=today')}
              title="Click to view Sales Summary in Daybook"
            >
              <div className="kpi-block-top">
                <div className="kpi-block-name font-serif">Sale / Summary</div>
                <div className="badge-return-tag">Return</div>
              </div>

              <div className="kpi-main-label">Today Sale</div>
              <div className="kpi-main-value font-mono">
                {formatAmount(reportMetrics?.todaySales ?? finance?.today_sales ?? 0)}
              </div>

              <div className="kpi-sub-rows font-mono">
                <div className="kpi-sub-row">
                  <span className="sub-label">Return:</span>
                  <span className="sub-val">{formatAmount(reportMetrics?.todaySalesReturn ?? 0)}</span>
                </div>
                <div className="kpi-sub-row">
                  <span className="sub-label">All Time:</span>
                  <span className="sub-val">{formatAmount(reportMetrics?.allTimeSales ?? 0)}</span>
                </div>
                <div className="kpi-sub-row sub-info-line">
                  <span className="bills-count">{reportMetrics?.todaySalesCount || 0} Bills Today</span>
                  <span className="link-arrow">Daybook →</span>
                </div>
              </div>
            </div>

            {/* BLOCK 2: Buy / Summary with Return & Today Buy */}
            <div
              className="kpi-block kpi-buy-block"
              onClick={() => navigate('/billing/purchases')}
              title="Click to view Purchase Bills & Supplier Inwards"
            >
              <div className="kpi-block-top">
                <div className="kpi-block-name font-serif">Buy / Summary</div>
                <div className="badge-return-tag buy-tag">Return</div>
              </div>

              <div className="kpi-main-label">Today Buy</div>
              <div className="kpi-main-value font-mono">
                {formatAmount(reportMetrics?.todayPurchases ?? 0)}
              </div>

              <div className="kpi-sub-rows font-mono">
                <div className="kpi-sub-row">
                  <span className="sub-label">Return:</span>
                  <span className="sub-val">{formatAmount(reportMetrics?.todayPurchasesReturn ?? 0)}</span>
                </div>
                <div className="kpi-sub-row">
                  <span className="sub-label">All Time:</span>
                  <span className="sub-val">{formatAmount(reportMetrics?.allTimePurchases ?? 0)}</span>
                </div>
                <div className="kpi-sub-row sub-info-line">
                  <span className="bills-count">{reportMetrics?.todayPurchasesCount || 0} Inwards Today</span>
                  <span className="link-arrow">Inwards →</span>
                </div>
              </div>
            </div>

            {/* BLOCK 3: Today Rec / All Time (Collections / Receipts) */}
            <div
              className="kpi-block kpi-rec-block"
              onClick={() => navigate('/reports?category=FINANCE&report=cash-book&preset=today')}
              title="Click to view Cash Book & Collections"
            >
              <div className="kpi-block-top">
                <div className="kpi-block-name font-serif">Today Rec</div>
                <div className="badge-rec-tag">Collections</div>
              </div>

              <div className="kpi-main-label">Today Received (Jama)</div>
              <div className="kpi-main-value font-mono">
                {formatAmount(reportMetrics?.todayReceipts ?? finance?.today_collections ?? 0)}
              </div>

              <div className="kpi-sub-rows font-mono">
                <div className="kpi-sub-row highlight-rec">
                  <span className="sub-label">All Time:</span>
                  <span className="sub-val">{formatAmount(reportMetrics?.allTimeReceipts ?? 0)}</span>
                </div>
                <div className="kpi-sub-row sub-info-line">
                  <span className="bills-count">Cash • UPI • Bank</span>
                  <span className="link-arrow">Ledger →</span>
                </div>
              </div>
            </div>

            {/* BLOCK 4: Today Due / All Time (Baaki / Customer Balances) */}
            <div
              className="kpi-block kpi-due-block"
              onClick={() => navigate('/reports?category=FINANCE&report=receivables')}
              title="Click to view Customer Receivables (Baaki report)"
            >
              <div className="kpi-block-top">
                <div className="kpi-block-name font-serif">Today Due</div>
                <div className="badge-due-tag">Baaki / बाकी</div>
              </div>

              <div className="kpi-main-label">Today's Due (New Balance)</div>
              <div className="kpi-main-value font-mono">
                {formatAmount(reportMetrics?.todayDue ?? 0)}
              </div>

              <div className="kpi-sub-rows font-mono">
                <div className="kpi-sub-row highlight-due">
                  <span className="sub-label">All Time:</span>
                  <span className="sub-val">
                    {formatAmount(reportMetrics?.allTimeDue ?? reportMetrics?.receivables ?? finance?.total_receivables ?? 0)}
                  </span>
                </div>
                <div className="kpi-sub-row sub-info-line">
                  <span className="bills-count">Customer Receivables</span>
                  <span className="link-arrow">Baaki List →</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          SECTION 2: METAL TRACKER (GOLD & SILVER WEIGHT KHATA - GRAMS)
          ===================================================================== */}
      {dashboardView !== 'money' && (
        <section className="dashboard-book-section metal-book-section">
          <div className="book-section-header metal-header-wrap">
            <div className="book-section-title-group">
              <div className="book-section-icon metal-icon">
                <Scale size={16} />
              </div>
              <div>
                <h2 className="book-section-title font-serif">Metal Tracker (Gold &amp; Silver — Grams)</h2>
                <span className="book-section-sub">
                  Total Buy / Inward • Old Exchange • Metal Sale • Net Movement • Live Physical Stock
                </span>
              </div>
            </div>

            <div className="metal-controls-cluster">
              {/* Period Switcher */}
              <div className="metal-segmented-ctrl font-mono" role="group" aria-label="Metal Tracking Period">
                <button
                  type="button"
                  className={`seg-btn ${metalPeriod === 'today' ? 'active' : ''}`}
                  onClick={() => setMetalPeriod('today')}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={`seg-btn ${metalPeriod === 'thisMonth' ? 'active' : ''}`}
                  onClick={() => setMetalPeriod('thisMonth')}
                >
                  This Month
                </button>
                <button
                  type="button"
                  className={`seg-btn ${metalPeriod === 'allTime' ? 'active' : ''}`}
                  onClick={() => setMetalPeriod('allTime')}
                >
                  All Time
                </button>
              </div>

              {/* Weight Basis Switcher */}
              <div className="metal-segmented-ctrl basis-ctrl font-mono" role="group" aria-label="Weight Basis">
                <button
                  type="button"
                  className={`seg-btn ${weightBasis === 'fine' ? 'active' : ''}`}
                  onClick={() => setWeightBasis('fine')}
                  title="Show Pure / Fine Weight (24K / 999 equivalent)"
                >
                  Fine Wt
                </button>
                <button
                  type="button"
                  className={`seg-btn ${weightBasis === 'net' ? 'active' : ''}`}
                  onClick={() => setWeightBasis('net')}
                  title="Show Net Ornament Weight"
                >
                  Net Wt
                </button>
              </div>
            </div>
          </div>

          {/* 4 METAL KPI CARDS */}
          <div className="metal-kpi-grid">
            {/* METAL CARD 1: Metal Buy / Inward */}
            <div
              className="metal-kpi-card metal-buy-card"
              onClick={() => navigate('/billing/purchases')}
              title="Click to open Purchase Bills & Metal Inwards"
            >
              <div className="metal-kpi-head">
                <span className="metal-kpi-title font-serif">Metal Buy / Inward</span>
                <span className="metal-kpi-badge buy-badge font-mono">
                  <ArrowDownLeft size={12} /> {metalPeriodLabel}
                </span>
              </div>
              <div className="metal-kpi-dual-rows font-mono">
                <div className="metal-kpi-row gold-row">
                  <span className="mk-label gold-tag">GOLD ({weightBasis === 'fine' ? 'Fine' : 'Net'})</span>
                  <span className="mk-val">{formatWeight(getMetricWt(goldTracker?.periods[metalPeriod].totalBuy))}</span>
                </div>
                <div className="metal-kpi-row silver-row">
                  <span className="mk-label silver-tag">SILVER ({weightBasis === 'fine' ? 'Fine' : 'Net'})</span>
                  <span className="mk-val">{formatWeight(getMetricWt(silverTracker?.periods[metalPeriod].totalBuy))}</span>
                </div>
              </div>
              <div className="metal-kpi-foot font-mono">
                <span>Purchase • Direct Inward • M2M In</span>
                <span className="link-arrow">Inwards →</span>
              </div>
            </div>

            {/* METAL CARD 2: Metal Sale */}
            <div
              className="metal-kpi-card metal-sale-card"
              onClick={() => navigate('/reports?category=SALES&report=metal-sales&preset=today')}
              title="Click to view Metal-wise Sales Report"
            >
              <div className="metal-kpi-head">
                <span className="metal-kpi-title font-serif">Metal Sale / Out</span>
                <span className="metal-kpi-badge sale-badge font-mono">
                  <ArrowUpRight size={12} /> {metalPeriodLabel}
                </span>
              </div>
              <div className="metal-kpi-dual-rows font-mono">
                <div className="metal-kpi-row gold-row">
                  <span className="mk-label gold-tag">GOLD ({weightBasis === 'fine' ? 'Fine' : 'Net'})</span>
                  <span className="mk-val">{formatWeight(getMetricWt(goldTracker?.periods[metalPeriod].sale))}</span>
                </div>
                <div className="metal-kpi-row silver-row">
                  <span className="mk-label silver-tag">SILVER ({weightBasis === 'fine' ? 'Fine' : 'Net'})</span>
                  <span className="mk-val">{formatWeight(getMetricWt(silverTracker?.periods[metalPeriod].sale))}</span>
                </div>
              </div>
              <div className="metal-kpi-foot font-mono">
                <span>
                  Retail + Wholesale ({(goldTracker?.periods[metalPeriod].sale.count || 0) + (silverTracker?.periods[metalPeriod].sale.count || 0)} pcs)
                </span>
                <span className="link-arrow">Metal Sales →</span>
              </div>
            </div>

            {/* METAL CARD 3: Net Metal Flow (Buy - Sale) */}
            <div className="metal-kpi-card metal-flow-card">
              <div className="metal-kpi-head">
                <span className="metal-kpi-title font-serif">Net Metal Flow</span>
                <span className="metal-kpi-badge flow-badge font-mono">
                  <Activity size={12} /> In − Out
                </span>
              </div>
              <div className="metal-kpi-dual-rows font-mono">
                <div className="metal-kpi-row gold-row">
                  <span className="mk-label gold-tag">GOLD NET</span>
                  <span
                    className={`mk-val ${
                      getNetFlowWt(goldTracker) > 0
                        ? 'flow-positive'
                        : getNetFlowWt(goldTracker) < 0
                          ? 'flow-negative'
                          : ''
                    }`}
                  >
                    {formatWeight(getNetFlowWt(goldTracker), true)}
                  </span>
                </div>
                <div className="metal-kpi-row silver-row">
                  <span className="mk-label silver-tag">SILVER NET</span>
                  <span
                    className={`mk-val ${
                      getNetFlowWt(silverTracker) > 0
                        ? 'flow-positive'
                        : getNetFlowWt(silverTracker) < 0
                          ? 'flow-negative'
                          : ''
                    }`}
                  >
                    {formatWeight(getNetFlowWt(silverTracker), true)}
                  </span>
                </div>
              </div>
              <div className="metal-kpi-foot font-mono">
                <span>{metalPeriodLabel} Weight Surplus / Deficit</span>
                <span className="flow-legend">+In / −Out</span>
              </div>
            </div>

            {/* METAL CARD 4: Physical Metal Balance (In Shop) */}
            <div
              className="metal-kpi-card metal-stock-card"
              onClick={() => navigate('/inventory/stock')}
              title="Click to open Physical Stock & Showcase"
            >
              <div className="metal-kpi-head">
                <span className="metal-kpi-title font-serif">Shop Metal Stock</span>
                <span className="metal-kpi-badge stock-badge font-mono">
                  <Package size={12} /> Live Balance
                </span>
              </div>
              <div className="metal-kpi-dual-rows font-mono">
                <div className="metal-kpi-row gold-row">
                  <span className="mk-label gold-tag">GOLD IN SHOP</span>
                  <span className="mk-val">{formatWeight(getStockWt(goldTracker))}</span>
                </div>
                <div className="metal-kpi-row silver-row">
                  <span className="mk-label silver-tag">SILVER IN SHOP</span>
                  <span className="mk-val">{formatWeight(getStockWt(silverTracker))}</span>
                </div>
              </div>
              <div className="metal-kpi-foot font-mono">
                <span>
                  {(goldTracker?.stockItemsCount || 0) + (silverTracker?.stockItemsCount || 0)} Tagged Items
                </span>
                <span className="link-arrow">Stock →</span>
              </div>
            </div>
          </div>

          {/* SEPARATE VALUATION STRIP: METAL-TO-METAL / WHOLESALE vs RETAIL MONEY */}
          <div className="m2m-valuation-strip">
            <div className="m2m-strip-card m2m-in-box">
              <div className="m2m-box-head">
                <span className="m2m-box-label">METAL-TO-METAL INWARD ({metalPeriodLabel})</span>
                <span className="m2m-tag in-tag font-mono">FINE RECEIVED</span>
              </div>
              <div className="m2m-box-weights font-mono">
                <span>Au: <strong>{formatWeight(goldTracker?.periods[metalPeriod].metalToMetalIn.fineWeight)}</strong></span>
                <span className="m2m-sep">•</span>
                <span>Ag: <strong>{formatWeight(silverTracker?.periods[metalPeriod].metalToMetalIn.fineWeight)}</strong></span>
              </div>
              <div className="m2m-box-val font-mono">
                <span className="m2m-val-lbl">Separate M2M In Valuation:</span>
                <span className="m2m-val-amt in-amt">
                  {formatAmount(
                    metalTrackerRows.reduce((acc, r) => acc + (r.periods[metalPeriod].metalToMetalInValue || 0), 0)
                  )}
                </span>
              </div>
            </div>

            <div className="m2m-strip-card m2m-out-box">
              <div className="m2m-box-head">
                <span className="m2m-box-label">WHOLESALE / M2M OUTWARD ({metalPeriodLabel})</span>
                <span className="m2m-tag out-tag font-mono">FINE-TO-FINE</span>
              </div>
              <div className="m2m-box-weights font-mono">
                <span>Au: <strong>{formatWeight(goldTracker?.periods[metalPeriod].metalToMetalOut.fineWeight)}</strong></span>
                <span className="m2m-sep">•</span>
                <span>Ag: <strong>{formatWeight(silverTracker?.periods[metalPeriod].metalToMetalOut.fineWeight)}</strong></span>
              </div>
              <div className="m2m-box-val font-mono">
                <span className="m2m-val-lbl">Separate M2M Out Valuation:</span>
                <span className="m2m-val-amt out-amt">
                  {formatAmount(
                    metalTrackerRows.reduce((acc, r) => acc + (r.periods[metalPeriod].metalToMetalOutValue || 0), 0)
                  )}
                </span>
              </div>
            </div>

            <div className="m2m-strip-card m2m-net-box">
              <div className="m2m-box-head">
                <span className="m2m-box-label">NET M2M / WHOLESALE BALANCE</span>
                <span className="m2m-tag net-tag font-mono">IN − OUT</span>
              </div>
              <div className="m2m-box-weights font-mono">
                <span>Au: <strong>{formatWeight(goldTracker?.periods[metalPeriod].metalToMetalNetFine, true)}</strong></span>
                <span className="m2m-sep">•</span>
                <span>Ag: <strong>{formatWeight(silverTracker?.periods[metalPeriod].metalToMetalNetFine, true)}</strong></span>
              </div>
              <div className="m2m-box-val font-mono">
                <span className="m2m-val-lbl">Net M2M Live Valuation:</span>
                <span className="m2m-val-amt net-amt">
                  {formatAmount(
                    metalTrackerRows.reduce((acc, r) => acc + (r.periods[metalPeriod].metalToMetalNetValue || 0), 0)
                  )}
                </span>
              </div>
            </div>

            <div className="m2m-strip-card m2m-retail-box">
              <div className="m2m-box-head">
                <span className="m2m-box-label">RETAIL / MONEY SALE VALUATION</span>
                <span className="m2m-tag retail-tag font-mono">CASH / RATE BILLS</span>
              </div>
              <div className="m2m-box-weights font-mono">
                <span>Au: <strong>{formatWeight(goldTracker?.periods[metalPeriod].retailSale.fineWeight)}</strong></span>
                <span className="m2m-sep">•</span>
                <span>Ag: <strong>{formatWeight(silverTracker?.periods[metalPeriod].retailSale.fineWeight)}</strong></span>
              </div>
              <div className="m2m-box-val font-mono">
                <span className="m2m-val-lbl">Separate Retail Billed Value:</span>
                <span className="m2m-val-amt retail-amt">
                  {formatAmount(
                    metalTrackerRows.reduce((acc, r) => acc + (r.periods[metalPeriod].retailSaleValue || 0), 0)
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* DETAILED METAL BUY vs SALE vs STOCK LEDGER TABLE */}
          <div className="metal-ledger-table-card">
            <div className="metal-table-header-bar">
              <div className="metal-table-title font-serif">
                Metal Buy, Direct Inward, Metal-to-Metal, Sale &amp; Stock Balance Sheet
                <span className="metal-table-period-tag font-mono">
                  {metalPeriodLabel} • {weightBasis === 'fine' ? 'Fine (Pure) Weight' : 'Net Weight'}
                </span>
              </div>
              <div className="metal-table-quick-links font-mono">
                <button type="button" onClick={() => navigate('/inventory/metal-inward')}>
                  + Metal Inward →
                </button>
                <button type="button" onClick={() => navigate('/billing/purchases')}>
                  Purchase Bills →
                </button>
                <button type="button" onClick={() => navigate('/reports?category=SALES&report=metal-sales')}>
                  Metal Sales →
                </button>
                <button type="button" onClick={() => navigate('/inventory/stock')}>
                  Stock List →
                </button>
              </div>
            </div>

            <div className="metal-table-responsive">
              <table className="metal-ledger-table font-mono">
                <thead>
                  <tr>
                    <th>Metal &amp; Live Rate</th>
                    <th className="num-col">Purchase + Direct Inward</th>
                    <th className="num-col">Exchange + M2M In</th>
                    <th className="num-col">Total Inward</th>
                    <th className="num-col">Total Sale / Out</th>
                    <th className="num-col">Net Flow (In − Out)</th>
                    <th className="num-col">Current Shop Stock</th>
                    <th className="num-col">Live Stock Value</th>
                  </tr>
                </thead>
                <tbody>
                  {metalTrackerRows.map((row) => {
                    const isGoldRow =
                      row.metalCode?.toUpperCase() === 'GOLD' || row.metalName?.toUpperCase().includes('GOLD');
                    const isSilverRow =
                      row.metalCode?.toUpperCase() === 'SILVER' || row.metalName?.toUpperCase().includes('SILVER');
                    const p = row.periods[metalPeriod];
                    const netFlowVal = weightBasis === 'fine' ? p.netFlowFine : p.netFlowNet;
                    const stockPrimary = weightBasis === 'fine' ? row.stockFineWeight : row.stockNetWeight;
                    const stockSecondary = weightBasis === 'fine' ? row.stockNetWeight : row.stockFineWeight;
                    const purchasePlusDirect = getMetricWt(p.purchase) + getMetricWt(p.directInward);
                    const exchangePlusM2m = getMetricWt(p.exchangeIn) + getMetricWt(p.metalToMetalIn);

                    return (
                      <tr key={row.metalId} className={isGoldRow ? 'row-gold' : isSilverRow ? 'row-silver' : ''}>
                        <td>
                          <div className="metal-cell-identity">
                            <span className={`metal-dot ${isGoldRow ? 'gold' : isSilverRow ? 'silver' : 'other'}`} />
                            <div>
                              <div className="metal-cell-name font-sans">{row.metalName}</div>
                              <div className="metal-cell-rate">
                                {row.currentRate > 0 ? `₹${row.currentRate.toLocaleString('en-IN')}/g` : 'Rate ₹0/g'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="num-col">
                          <div className="cell-primary">{formatWeight(purchasePlusDirect)}</div>
                          <div className="cell-sub">
                            Buy: {formatWeight(getMetricWt(p.purchase))} • Inw: {formatWeight(getMetricWt(p.directInward))}
                          </div>
                        </td>
                        <td className="num-col">
                          <div className="cell-primary">{formatWeight(exchangePlusM2m)}</div>
                          <div className="cell-sub">
                            Exch: {formatWeight(getMetricWt(p.exchangeIn))} • M2M: {formatWeight(getMetricWt(p.metalToMetalIn))}
                          </div>
                        </td>
                        <td className="num-col col-inward">
                          <div className="cell-primary">{formatWeight(getMetricWt(p.totalBuy))}</div>
                          <div className="cell-sub">Val: {formatAmount(p.inwardLiveValue)}</div>
                        </td>
                        <td className="num-col col-sale">
                          <div className="cell-primary">{formatWeight(getMetricWt(p.sale))}</div>
                          <div className="cell-sub">
                            Retail: {formatWeight(getMetricWt(p.retailSale))} • M2M: {formatWeight(getMetricWt(p.metalToMetalOut))}
                          </div>
                        </td>
                        <td className="num-col">
                          <span
                            className={`net-flow-pill ${
                              netFlowVal > 0 ? 'pos' : netFlowVal < 0 ? 'neg' : 'zero'
                            }`}
                          >
                            {formatWeight(netFlowVal, true)}
                          </span>
                        </td>
                        <td className="num-col col-stock">
                          <div className="cell-primary">{formatWeight(stockPrimary)}</div>
                          <div className="cell-sub">
                            {weightBasis === 'fine' ? 'Net' : 'Fine'}: {formatWeight(stockSecondary)} • {row.stockItemsCount} pcs
                            {row.girviFineWeight > 0 ? ` • Girvi: ${formatWeight(row.girviFineWeight)}` : ''}
                            {row.karigarFineWeight > 0 ? ` • Karigar: ${formatWeight(row.karigarFineWeight)}` : ''}
                          </div>
                        </td>
                        <td className="num-col col-value">
                          <div className="cell-val-strong">{formatAmount(row.stockValue)}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ROW 2 & 3: MAIN SPLIT SECTION (Left: Stock Valuation | Right: Active Girvi + Cash in Draw + Rate Change) */}
      <div className="dashboard-main-split-grid">
        {/* LEFT COLUMN: STOCK VALUATION (Large Card as drawn) */}
        <div className="stock-valuation-sketch-card">
          <div className="stock-card-header">
            <div className="stock-title-group">
              <Scale size={20} className="stock-icon text-gold" />
              <div>
                <h3 className="stock-title font-serif">Stock Valuation</h3>
                <span className="stock-subtitle">Live Physical Gold & Silver Store Valuation</span>
              </div>
            </div>

            {/* Hand-drawn Top-Right Subbox: Gold Rate / Silver Rate */}
            <div className="rates-mini-badge-box font-mono" onClick={() => handleOpenRateModal()}>
              {hasActiveGold && (
                <div className="mini-rate-item gold-rate">
                  <span className="mini-rate-label">Gold Rate:</span>
                  <span className="mini-rate-val">{formatRate(gold24)}</span>
                </div>
              )}
              {hasActiveGold && hasActiveSilver && <div className="mini-rate-divider" />}
              {hasActiveSilver && (
                <div className="mini-rate-item silver-rate">
                  <span className="mini-rate-label">Silver Rate:</span>
                  <span className="mini-rate-val">{formatRate(silver999)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Stock Valuation Items as drawn:
              Gold Fine  -  Gold Amount
              Silver Fine - Silver Amount
              Total Value -> [           ]
          */}
          <div className="stock-items-table">
            {/* Gold Row */}
            <div className="stock-item-row gold-stock-row font-mono">
              <div className="stock-left-col">
                <div className="metal-name-tag gold">GOLD FINE</div>
                <div className="fine-wt-display">
                  <span className="wt-number">{goldFineWeight.toFixed(3)}</span>
                  <span className="wt-unit">g fine Au</span>
                </div>
                <div className="gross-net-sub text-[11px] text-muted">
                  Gross: {goldGrossWeight.toFixed(3)}g • Net: {goldNetWeight.toFixed(3)}g ({goldItemsCount} items)
                </div>
              </div>

              <div className="arrow-sep">—</div>

              <div className="stock-right-col text-right">
                <div className="amount-label">Gold Amount</div>
                <div className="amount-val gold-amount">{formatAmount(goldValuation)}</div>
              </div>
            </div>

            {/* Silver Row */}
            <div className="stock-item-row silver-stock-row font-mono">
              <div className="stock-left-col">
                <div className="metal-name-tag silver">SILVER FINE</div>
                <div className="fine-wt-display">
                  <span className="wt-number text-blue-600">{silverFineWeight.toFixed(3)}</span>
                  <span className="wt-unit">g fine Ag</span>
                </div>
                <div className="gross-net-sub text-[11px] text-muted">
                  Gross: {silverGrossWeight.toFixed(3)}g • Net: {silverNetWeight.toFixed(3)}g ({silverItemsCount} items)
                </div>
              </div>

              <div className="arrow-sep">—</div>

              <div className="stock-right-col text-right">
                <div className="amount-label">Silver Amount</div>
                <div className="amount-val silver-amount">{formatAmount(silverValuation)}</div>
              </div>
            </div>
          </div>

          {/* Hand-drawn: Total Vale -> [           ] */}
          <div className="total-value-boxed-container">
            <div className="total-value-label font-serif">
              <span>Total Value</span>
              <span className="total-arrow">→</span>
            </div>
            <div className="total-value-box font-mono">
              <span className="val-text">{formatAmount(totalMetalValuation)}</span>
            </div>
          </div>

          <div className="stock-card-footer">
            <button
              type="button"
              className="btn-link-stock"
              onClick={() => navigate('/inventory/stock')}
            >
              <span>View Physical Stock & Showcase</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="btn-link-stock-secondary"
              onClick={() => navigate('/inventory/metal-inward')}
            >
              <span>+ Add Metal Stock Inward</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: UPPER (Active Girvi & Cash in Draw) + LOWER (Today Metal Rate Change) */}
        <div className="right-column-cluster">
          {/* Upper Row: 2 Blocks side by side */}
          <div className="right-upper-grid">
            {/* Block 1: Active Girvi */}
            <div
              className="kpi-block-secondary girvi-card"
              onClick={() => navigate('/reports?category=GIRVI&report=active-loans')}
              title="Click to view Active Girvi Loans"
            >
              <div className="card-mini-head">
                <Coins size={18} className="text-amber-500" />
                <span className="card-mini-title font-serif">Active Girvi</span>
              </div>
              <div className="card-mini-val font-mono">
                {formatAmount(reportMetrics?.activeLoansAmount ?? 0)}
              </div>
              <div className="card-mini-footer font-mono">
                <span className="badge-count-pill">{reportMetrics?.activeLoansCount || 0} Active Loans</span>
                <span className="link-arrow">Girvi →</span>
              </div>
            </div>

            {/* Block 2: Cash in Draw */}
            <div
              className="kpi-block-secondary cash-card"
              onClick={() => navigate('/reports?category=FINANCE&report=cash-book&preset=today')}
              title="Click to view Cash Book and Counter Safe Drawer"
            >
              <div className="card-mini-head">
                <Wallet size={18} className="text-indigo-500" />
                <span className="card-mini-title font-serif">Cash in Draw</span>
              </div>
              <div className="card-mini-val font-mono">
                {formatAmount(reportMetrics?.cashInDrawer ?? finance?.cash_balance ?? 0)}
              </div>
              <div className="card-mini-footer font-mono">
                <span className="text-muted text-[11px]">Counter Cash Balance</span>
                <span className="link-arrow">Cashbook →</span>
              </div>
            </div>
          </div>

          {/* Lower Block: Today Metal Rate Change (Option in Bottom Line) */}
          <div className="metal-rate-bottom-line-card">
            <div className="bottom-line-header">
              <div className="bottom-line-title-group">
                <Flame size={18} className="text-amber-500" />
                <div>
                  <h4 className="bottom-line-title font-serif">Today Metal Rate Change</h4>
                  <span className="bottom-line-subtitle">Option in Bottom Line • Instant Shop Benchmark Update</span>
                </div>
              </div>

              <div className="bottom-line-actions">
                <button
                  type="button"
                  className="btn-modal-rate-alt font-mono"
                  onClick={() => handleOpenRateModal()}
                >
                  <Edit3 size={13} />
                  <span>Advanced Purities Modal</span>
                </button>
                <button
                  type="button"
                  className="btn-view-master font-mono"
                  onClick={() => navigate('/masters/rates')}
                >
                  <span>Rates Master →</span>
                </button>
              </div>
            </div>

            {/* Inline Quick Change Inputs */}
            <form onSubmit={handleSaveInlineRates} className="bottom-line-form">
              <div className="rate-inputs-row">
                {/* Gold Rate Input */}
                {hasActiveGold && (
                  <div className="rate-input-cell">
                    <div className="cell-top">
                      <span className="cell-metal gold">GOLD 24K (PURE)</span>
                      <span className="cell-current font-mono">Current: {formatRate(gold24)}</span>
                    </div>
                    <div className="input-group">
                      <span className="input-prefix font-mono">₹</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="form-control font-mono inline-rate-input"
                        placeholder="Gold ₹/g"
                        value={inlineGoldGram}
                        onChange={(e) => handleInlineGoldGramChange(e.target.value)}
                      />
                      <span className="input-suffix font-mono">/g</span>
                    </div>
                    <div className="sub-unit-rate font-mono">
                      <span className="text-muted">10g (Tola):</span>
                      <span className="text-gold font-bold">
                        ₹{inlineGold10g ? Number(inlineGold10g).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Silver Rate Input */}
                {hasActiveSilver && (
                  <div className="rate-input-cell">
                    <div className="cell-top">
                      <span className="cell-metal silver">SILVER 999 (CHANDI)</span>
                      <span className="cell-current font-mono">Current: {formatRate(silver999)}</span>
                    </div>
                    <div className="input-group">
                      <span className="input-prefix font-mono">₹</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="form-control font-mono inline-rate-input"
                        placeholder="Silver ₹/g"
                        value={inlineSilverGram}
                        onChange={(e) => handleInlineSilverGramChange(e.target.value)}
                      />
                      <span className="input-suffix font-mono">/g</span>
                    </div>
                    <div className="sub-unit-rate font-mono">
                      <span className="text-muted">1 Kg (1000g):</span>
                      <span className="text-blue-600 font-bold">
                        ₹{inlineSilver1kg ? Number(inlineSilver1kg).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Save Button right in the bottom line */}
                <div className="rate-save-btn-cell">
                  <button
                    type="submit"
                    className="btn-save-inline-rate font-mono"
                    disabled={isSavingInlineRate}
                  >
                    {isSavingInlineRate ? (
                      <>
                        <RefreshCw size={15} className="animate-spin" />
                        <span>Applying...</span>
                      </>
                    ) : (
                      <>
                        <Check size={16} />
                        <span>Save Today's Rate</span>
                      </>
                    )}
                  </button>
                  <span className="save-hint font-mono">Auto-computes 22K, 18K, 14K & 925 by touch %</span>
                </div>
              </div>

              {/* Touch Derivation Preview Bar */}
              <div className="touch-preview-strip font-mono">
                <span className="strip-title font-sans">Auto-Synced by Touch:</span>
                <span className="strip-tag">
                  22K (916): ₹{inlineGoldGram ? (Math.round(Number(inlineGoldGram) * 0.9167 * 100) / 100).toFixed(2) : '0.00'}/g
                </span>
                <span className="strip-dot">•</span>
                <span className="strip-tag">
                  18K (750): ₹{inlineGoldGram ? (Math.round(Number(inlineGoldGram) * 0.75 * 100) / 100).toFixed(2) : '0.00'}/g
                </span>
                <span className="strip-dot">•</span>
                <span className="strip-tag">
                  14K: ₹{inlineGoldGram ? (Math.round(Number(inlineGoldGram) * 0.585 * 100) / 100).toFixed(2) : '0.00'}/g
                </span>
                <span className="strip-dot">•</span>
                <span className="strip-tag silver">
                  Silver 925: ₹{inlineSilverGram ? (Math.round(Number(inlineSilverGram) * 0.925 * 100) / 100).toFixed(2) : '0.00'}/g
                </span>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* QUICK RATE UPDATE MODAL */}
      {showRateModal && (
        <div className="modal-backdrop" onClick={() => setShowRateModal(false)}>
          <div className="dashboard-rate-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-group">
                <div className="modal-icon-box gold">
                  <Coins size={20} />
                </div>
                <div>
                  <h3 className="modal-title font-serif">Update Today's Daily Metal Rate</h3>
                  <p className="modal-subtitle">
                    New rates take effect immediately across all POS billing screens and inward entries.
                  </p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowRateModal(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRate} className="rate-modal-form">
              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label">Metal</label>
                  <select
                    className="form-control"
                    value={modalMetalId}
                    onChange={(e) => handleModalMetalChange(e.target.value)}
                  >
                    {metals.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Purity / Karat</label>
                  <select
                    className="form-control"
                    value={modalPurityId}
                    onChange={(e) => handleModalPurityChange(e.target.value)}
                  >
                    {purities
                      .filter((p) => p.metal_id === modalMetalId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code}) {p.tunch_percent ? `• ${p.tunch_percent}%` : ''}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="rate-inputs-container">
                <div className="form-group">
                  <label className="form-label">
                    Rate per Gram (₹/g) <span className="required">*</span>
                  </label>
                  <div className="input-group">
                    <span className="input-prefix font-mono">₹</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="form-control font-mono rate-input-bold"
                      placeholder="e.g. 7250"
                      value={modalRatePerGram}
                      onChange={(e) => handleGramRateChange(e.target.value)}
                      required
                      autoFocus
                    />
                    <span className="input-suffix font-mono">/ gram</span>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Rate per 10 Grams (₹/10g)
                  </label>
                  <div className="input-group">
                    <span className="input-prefix font-mono">₹</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="form-control font-mono"
                      placeholder="e.g. 72500"
                      value={modalRate10g}
                      onChange={(e) => handle10gRateChange(e.target.value)}
                    />
                    <span className="input-suffix font-mono">/ 10g</span>
                  </div>
                </div>
              </div>

              {/* Smart Derivation Box for Benchmark Rates */}
              {isBenchmark24K && (
                <div className="derived-rates-box">
                  <div className="derived-header">
                    <label className="derive-checkbox-label">
                      <input
                        type="checkbox"
                        checked={autoDeriveGold}
                        onChange={(e) => setAutoDeriveGold(e.target.checked)}
                      />
                      <span className="derive-checkbox-text">
                        <strong>Auto-calculate & sync all other purities according to Touch % (टंच)</strong>
                      </span>
                    </label>
                    <span className="badge-standard font-mono">Standard Trade Touch Formula</span>
                  </div>

                  {autoDeriveGold && gramVal > 0 && isGold && (
                    <div className="derived-preview-grid">
                      <div className="derived-item">
                        <span className="item-title">Gold 22K (916) • 91.67% Tunch</span>
                        <span className="item-val font-mono">₹{(Math.round(gramVal * 0.9167 * 100) / 100).toFixed(2)}/g</span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.9167 * 100) / 100) * 10).toFixed(2)} / 10g</span>
                      </div>
                      <div className="derived-item">
                        <span className="item-title">Gold 18K (750) • 75.00% Tunch</span>
                        <span className="item-val font-mono">₹{(Math.round(gramVal * 0.75 * 100) / 100).toFixed(2)}/g</span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.75 * 100) / 100) * 10).toFixed(2)} / 10g</span>
                      </div>
                      <div className="derived-item">
                        <span className="item-title">Gold 14K (585) • 58.50% Tunch</span>
                        <span className="item-val font-mono">₹{(Math.round(gramVal * 0.585 * 100) / 100).toFixed(2)}/g</span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.585 * 100) / 100) * 10).toFixed(2)} / 10g</span>
                      </div>
                    </div>
                  )}

                  {autoDeriveGold && gramVal > 0 && isSilver && (
                    <div className="derived-preview-grid">
                      <div className="derived-item">
                        <span className="item-title">Silver 925 • 92.50% Tunch</span>
                        <span className="item-val font-mono" style={{ color: '#0369A1' }}>
                          ₹{(Math.round(gramVal * 0.925 * 100) / 100).toFixed(2)}/g
                        </span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.925 * 100) / 100) * 1000).toFixed(2)} / 1 Kg</span>
                      </div>
                      <div className="derived-item">
                        <span className="item-title">Chandi 80 Tunch • 80.00% Tunch</span>
                        <span className="item-val font-mono" style={{ color: '#0369A1' }}>
                          ₹{(Math.round(gramVal * 0.80 * 100) / 100).toFixed(2)}/g
                        </span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.80 * 100) / 100) * 1000).toFixed(2)} / 1 Kg</span>
                      </div>
                      <div className="derived-item">
                        <span className="item-title">Chandi 70 Tunch • 70.00% Tunch</span>
                        <span className="item-val font-mono" style={{ color: '#0369A1' }}>
                          ₹{(Math.round(gramVal * 0.70 * 100) / 100).toFixed(2)}/g
                        </span>
                        <span className="item-sub font-mono">₹{((Math.round(gramVal * 0.70 * 100) / 100) * 1000).toFixed(2)} / 1 Kg</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => setShowRateModal(false)}
                  disabled={isSavingRate}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-save-rate font-mono"
                  disabled={isSavingRate || !modalRatePerGram || parseFloat(modalRatePerGram) <= 0}
                >
                  {isSavingRate ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      <span>Saving Today's Rate...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>Save & Apply Today's Rate</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
