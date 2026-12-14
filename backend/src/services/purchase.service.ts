import { z } from 'zod';
import {
  purchaseRepository,
  PurchaseBillRecord,
  PurchaseBillDetailsRecord,
  PurchaseQueryParams,
} from '../repositories/purchase.repository.js';
import { supplierRepository } from '../repositories/supplier.repository.js';
import { productRepository } from '../repositories/product.repository.js';
import { metalRepository } from '../repositories/metal.repository.js';
import { stockRepository } from '../repositories/stock.repository.js';
import { stockMovementRepository } from '../repositories/stock_movement.repository.js';
import { auditRepository } from '../repositories/audit.repository.js';
import { v4 as uuidv4 } from 'uuid';
import { getDb, withTransaction } from '../database/connection/db.js';
import { calculatePurchaseItem, calculatePurchaseTotals } from '../utils/purchaseMath.js';
import { MovementType, StockStatus } from '../domain/stockStatus.js';
import { financeRepository } from '../repositories/finance.repository.js';
import { PartyType, EntryType, DebitCredit, PaymentType, MetalEntryType } from '../domain/finance.js';
import { BadRequestError, NotFoundError, ConflictError } from '../utils/errors.js';
import { PaginatedResult } from '../repositories/customer.repository.js';

export function resolveOrCreateProduct(productId?: string | null, itemName?: string | null): string {
  const db = getDb();
  if (productId && productId.trim()) {
    const existing = productRepository.findById(productId.trim());
    if (existing) return existing.id;
  }
  const cleanName = itemName?.trim() || '';
  if (cleanName) {
    const byName = db.prepare('SELECT id FROM products WHERE name = ? COLLATE NOCASE').get(cleanName) as
      | { id: string }
      | undefined;
    if (byName) return byName.id;
  } else {
    const anyProd = db.prepare('SELECT id FROM products LIMIT 1').get() as { id: string } | undefined;
    if (anyProd) return anyProd.id;
  }

  let cat = db.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string } | undefined;
  if (!cat) {
    const catId = uuidv4();
    db.prepare(`INSERT INTO categories (id, code, name, is_active) VALUES (?, 'GEN', 'General Jewellery', 1)`).run(catId);
    cat = { id: catId };
  }
  const newProdId = uuidv4();
  const displayName = cleanName || 'General Jewellery';
  const safeCode = `ITM-${displayName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase() || 'GEN'}-${Math.floor(1000 + Math.random() * 9000)}`;
  db.prepare(`
    INSERT INTO products (id, product_code, name, category_id, default_unit, is_active)
    VALUES (?, ?, ?, ?, 'GMS', 1)
  `).run(newProdId, safeCode, displayName, cat.id);
  return newProdId;
}

export const purchaseItemSchema = z.object({
  product_id: z.string().trim().optional().default(''),
  item_name: z.string().trim().optional().default('Jewellery Item'),
  metal_id: z.string().min(1, 'Metal is required'),
  purity_id: z.string().min(1, 'Purity is required'),
  tag_no: z.string().trim().toUpperCase().optional(),
  gross_weight: z.number().positive('Gross weight must be greater than zero'),
  less_weight: z.number().nonnegative('Less weight cannot be negative').default(0),
  tunch_percent: z
    .number()
    .min(0, 'Tunch percent cannot be negative')
    .max(100, 'Tunch percent cannot exceed 100'),
  wastage_percent: z.number().default(0),
  badla_percent: z.number().default(0).optional(),
  making_charge: z.number().min(0, 'Making charge cannot be negative').default(0),
  making_rate: z.number().min(0).default(0).optional(),
  making_charge_type: z.enum(['PER_GRAM', 'FIXED', 'PER_PIECE', 'PERCENTAGE']).default('PER_GRAM').optional(),
  pieces: z.number().int().positive().default(1).optional(),
  rate_per_gram: z.number().nonnegative('Purchase rate per gram cannot be negative').default(0),
  huid: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
});

export const purchasePaymentSchema = z.object({
  payment_mode: z.enum(['CASH', 'CARD', 'UPI', 'BANK', 'CREDIT', 'GOLD', 'SILVER', 'OTHER']),
  amount: z.number().nonnegative().default(0),
  metal_weight: z.number().nonnegative().optional(),
  metal_rate: z.number().nonnegative().optional(),
  metal_id: z.string().optional(),
  purity_id: z.string().optional(),
  reference_number: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  payment_source_type: z.enum(['CR_PARTY', 'DR_PARTY', 'SELF']).optional(),
  payer_party_id: z.string().nullable().optional(),
  payer_name: z.string().nullable().optional(),
  payer_phone: z.string().nullable().optional(),
  payer_bank: z.string().nullable().optional(),
  received_in: z.string().nullable().optional(),
});

export const createPurchaseSchema = z.object({
  supplier_id: z.string().min(1, 'Supplier is required'),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
  supplier_invoice_number: z.string().trim().nullable().optional(),
  purchase_mode: z.enum(['RATE', 'FINE_TO_FINE']).default('RATE'),
  discount_amount: z.number().min(0).default(0),
  gst_rate: z.number().min(0).default(3.0),
  exchange_amount: z.number().min(0).default(0).optional(),
  exchange_gold_fine: z.number().min(0).default(0).optional(),
  exchange_silver_fine: z.number().min(0).default(0).optional(),
  gold_rate_cut_weight: z.number().default(0).optional(),
  gold_rate_cut_rate: z.number().nonnegative().default(0).optional(),
  gold_rate_cut_amount: z.number().default(0).optional(),
  silver_rate_cut_weight: z.number().default(0).optional(),
  silver_rate_cut_rate: z.number().nonnegative().default(0).optional(),
  silver_rate_cut_amount: z.number().default(0).optional(),
  rate_cut_adjustment: z.number().default(0).optional(),
  notes: z.string().trim().nullable().optional(),
  items: z.array(purchaseItemSchema).optional(),
  payments: z.array(purchasePaymentSchema).optional(),
});

export const updatePurchaseSchema = createPurchaseSchema.partial();

export class PurchaseService {
  /**
   * Creates a new purchase bill in DRAFT state
   */
  createDraft(data: unknown, userId?: string): PurchaseBillDetailsRecord {
    const validated = createPurchaseSchema.parse(data);

    // 1. Verify supplier
    const supplier = supplierRepository.findById(validated.supplier_id);
    if (!supplier) {
      throw new NotFoundError(`Supplier with ID '${validated.supplier_id}' does not exist`);
    }

    // 2. Generate unique purchase number
    const purchase_number = purchaseRepository.getNextPurchaseNumber();

    const isFineToFine = validated.purchase_mode === 'FINE_TO_FINE';

    // 3. Atomically create bill + items + payments inside transaction
    const created = withTransaction(() => {
      const bill = purchaseRepository.create({
        purchase_number,
        supplier_id: validated.supplier_id,
        purchase_date: validated.purchase_date,
        supplier_invoice_number: validated.supplier_invoice_number,
        purchase_mode: validated.purchase_mode,
        discount_amount: validated.discount_amount,
        gst_rate: validated.gst_rate,
        exchange_amount: isFineToFine ? 0 : (validated.exchange_amount ?? 0),
        exchange_gold_fine: validated.exchange_gold_fine ?? 0,
        exchange_silver_fine: validated.exchange_silver_fine ?? 0,
        gold_rate_cut_weight: validated.gold_rate_cut_weight ?? 0,
        gold_rate_cut_rate: validated.gold_rate_cut_rate ?? 0,
        gold_rate_cut_amount: validated.gold_rate_cut_amount ?? 0,
        silver_rate_cut_weight: validated.silver_rate_cut_weight ?? 0,
        silver_rate_cut_rate: validated.silver_rate_cut_rate ?? 0,
        silver_rate_cut_amount: validated.silver_rate_cut_amount ?? 0,
        rate_cut_adjustment: validated.rate_cut_adjustment ?? 0,
        notes: validated.notes,
        status: 'DRAFT',
        created_by: userId || null,
      });

      // Insert items if provided
      if (validated.items && validated.items.length > 0) {
        for (const itemInput of validated.items) {
          const resolvedProductId = resolveOrCreateProduct(itemInput.product_id, itemInput.item_name);
          const effectiveRate = isFineToFine ? 0 : itemInput.rate_per_gram;

          const calc = calculatePurchaseItem({
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            tunch_percent: itemInput.tunch_percent,
            rate_per_gram: effectiveRate,
            making_charge: itemInput.making_charge,
            wastage_percent: itemInput.wastage_percent,
            badla_percent: itemInput.badla_percent,
          });

          const itemTag = itemInput.tag_no && itemInput.tag_no.trim()
            ? itemInput.tag_no.trim().toUpperCase()
            : `PUR-${metalRepository.getMetalById(itemInput.metal_id)?.code || 'G'}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;

          purchaseRepository.createItem({
            purchase_bill_id: bill.id,
            product_id: resolvedProductId,
            metal_id: itemInput.metal_id,
            purity_id: itemInput.purity_id,
            tag_no: itemTag,
            item_name: itemInput.item_name?.trim() || 'Jewellery Item',
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            net_weight: calc.net_weight,
            tunch_percent: itemInput.tunch_percent,
            fine_weight: calc.fine_weight,
            wastage_percent: itemInput.wastage_percent ?? 0,
            badla_percent: itemInput.badla_percent ?? 0,
            wastage_weight: calc.wastage_weight,
            wastage_amount: calc.wastage_amount,
            making_charge: itemInput.making_charge,
            making_rate: itemInput.making_rate ?? 0,
            making_charge_type: itemInput.making_charge_type || 'PER_GRAM',
            pieces: itemInput.pieces ?? 1,
            rate_per_gram: effectiveRate,
            metal_value: calc.metal_value,
            item_amount: calc.item_amount,
            huid: itemInput.huid,
            notes: itemInput.notes,
          });
        }
      }

      // Insert payments if provided
      if (validated.payments && validated.payments.length > 0) {
        for (const paymentInput of validated.payments) {
          const isMetalMode = ['GOLD', 'SILVER'].includes(paymentInput.payment_mode);
          const effectiveAmount = isFineToFine && isMetalMode ? 0 : paymentInput.amount;
          const effectiveMetalRate = isFineToFine && isMetalMode ? null : (paymentInput.metal_rate ?? null);
          if (effectiveAmount > 0 || (paymentInput.metal_weight && paymentInput.metal_weight > 0)) {
            let pNotes = paymentInput.notes ? paymentInput.notes.trim() : null;
            if (isMetalMode && paymentInput.metal_weight) {
              const mDesc = `${paymentInput.payment_mode === 'GOLD' ? 'Gold' : 'Silver'} Metal Payment: ${paymentInput.metal_weight}g${effectiveMetalRate ? ` @ ₹${effectiveMetalRate}/g` : ' (Fine-to-Fine Metal Khata)'}`;
              pNotes = pNotes ? `${pNotes} (${mDesc})` : mDesc;
            }
            purchaseRepository.createPayment({
              purchase_bill_id: bill.id,
              payment_mode: paymentInput.payment_mode,
              amount: effectiveAmount,
              metal_weight: paymentInput.metal_weight ?? null,
              metal_rate: effectiveMetalRate,
              reference_number: paymentInput.reference_number,
              notes: pNotes,
            });
          }
        }
      }

      // Recalculate totals
      this.recalculateBillTotals(bill.id);

      return purchaseRepository.findById(bill.id)!;
    });

    auditRepository.log({
      user_id: userId,
      action: 'PURCHASE_CREATED',
      entity_type: 'PURCHASE_BILL',
      entity_id: created.id,
      metadata: {
        purchase_number: created.purchase_number,
        supplier: supplier.name,
        grand_total: created.grand_total,
      },
    });

    return this.attachSupplierKhataSnapshot(created);
  }

  /**
   * Updates draft purchase bill metadata, items, and payments in place (no duplicate drafts!)
   */
  updateDraft(id: string, data: unknown, userId?: string): PurchaseBillDetailsRecord {
    const validated = updatePurchaseSchema.parse(data);
    const existing = purchaseRepository.findById(id);
    if (!existing) throw new NotFoundError('Purchase bill not found');

    if (existing.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot modify purchase bill with status '${existing.status}'. Only DRAFT bills can be edited.`);
    }

    if (validated.supplier_id) {
      const supplier = supplierRepository.findById(validated.supplier_id);
      if (!supplier) throw new NotFoundError(`Supplier with ID '${validated.supplier_id}' not found`);
    }

    const effectivePurchaseMode = validated.purchase_mode ?? existing.purchase_mode ?? 'RATE';
    const isFineToFine = effectivePurchaseMode === 'FINE_TO_FINE';

    withTransaction(() => {
      purchaseRepository.update(id, {
        supplier_id: validated.supplier_id,
        purchase_date: validated.purchase_date,
        supplier_invoice_number: validated.supplier_invoice_number,
        purchase_mode: effectivePurchaseMode,
        discount_amount: validated.discount_amount,
        gst_rate: validated.gst_rate,
        exchange_amount: isFineToFine ? 0 : validated.exchange_amount,
        exchange_gold_fine: validated.exchange_gold_fine ?? existing.exchange_gold_fine ?? 0,
        exchange_silver_fine: validated.exchange_silver_fine ?? existing.exchange_silver_fine ?? 0,
        gold_rate_cut_weight: validated.gold_rate_cut_weight,
        gold_rate_cut_rate: validated.gold_rate_cut_rate,
        gold_rate_cut_amount: validated.gold_rate_cut_amount,
        silver_rate_cut_weight: validated.silver_rate_cut_weight,
        silver_rate_cut_rate: validated.silver_rate_cut_rate,
        silver_rate_cut_amount: validated.silver_rate_cut_amount,
        rate_cut_adjustment: validated.rate_cut_adjustment,
        notes: validated.notes,
      });

      // Replace items if provided in payload
      if (validated.items !== undefined) {
        purchaseRepository.deleteItemsByBillId(id);
        for (const itemInput of validated.items) {
          const resolvedProductId = resolveOrCreateProduct(itemInput.product_id, itemInput.item_name);
          const effectiveRate = isFineToFine ? 0 : itemInput.rate_per_gram;

          const calc = calculatePurchaseItem({
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            tunch_percent: itemInput.tunch_percent,
            rate_per_gram: effectiveRate,
            making_charge: itemInput.making_charge,
            wastage_percent: itemInput.wastage_percent,
            badla_percent: itemInput.badla_percent,
          });

          const itemTag = itemInput.tag_no && itemInput.tag_no.trim()
            ? itemInput.tag_no.trim().toUpperCase()
            : `PUR-${metalRepository.getMetalById(itemInput.metal_id)?.code || 'G'}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;

          purchaseRepository.createItem({
            purchase_bill_id: id,
            product_id: resolvedProductId,
            metal_id: itemInput.metal_id,
            purity_id: itemInput.purity_id,
            tag_no: itemTag,
            item_name: itemInput.item_name?.trim() || 'Jewellery Item',
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            net_weight: calc.net_weight,
            tunch_percent: itemInput.tunch_percent,
            fine_weight: calc.fine_weight,
            wastage_percent: itemInput.wastage_percent ?? 0,
            badla_percent: itemInput.badla_percent ?? 0,
            wastage_weight: calc.wastage_weight,
            wastage_amount: calc.wastage_amount,
            making_charge: itemInput.making_charge,
            making_rate: itemInput.making_rate ?? 0,
            making_charge_type: itemInput.making_charge_type || 'PER_GRAM',
            pieces: itemInput.pieces ?? 1,
            rate_per_gram: effectiveRate,
            metal_value: calc.metal_value,
            item_amount: calc.item_amount,
            huid: itemInput.huid,
            notes: itemInput.notes,
          });
        }
      }

      // Replace payments if provided in payload
      if (validated.payments !== undefined) {
        purchaseRepository.deletePaymentsByBillId(id);
        for (const paymentInput of validated.payments) {
          const isMetalMode = ['GOLD', 'SILVER'].includes(paymentInput.payment_mode);
          const effectiveAmount = isFineToFine && isMetalMode ? 0 : paymentInput.amount;
          const effectiveMetalRate = isFineToFine && isMetalMode ? null : (paymentInput.metal_rate ?? null);
          if (effectiveAmount > 0 || (paymentInput.metal_weight && paymentInput.metal_weight > 0)) {
            let pNotes = paymentInput.notes ? paymentInput.notes.trim() : null;
            if (isMetalMode && paymentInput.metal_weight) {
              const mDesc = `${paymentInput.payment_mode === 'GOLD' ? 'Gold' : 'Silver'} Metal Payment: ${paymentInput.metal_weight}g${effectiveMetalRate ? ` @ ₹${effectiveMetalRate}/g` : ' (Fine-to-Fine Metal Khata)'}`;
              if (!pNotes || !pNotes.includes('Metal Payment:')) {
                pNotes = pNotes ? `${pNotes} (${mDesc})` : mDesc;
              }
            }
            purchaseRepository.createPayment({
              purchase_bill_id: id,
              payment_mode: paymentInput.payment_mode,
              amount: effectiveAmount,
              metal_weight: paymentInput.metal_weight ?? null,
              metal_rate: effectiveMetalRate,
              reference_number: paymentInput.reference_number,
              notes: pNotes,
            });
          }
        }
      }

      this.recalculateBillTotals(id);
    });

    auditRepository.log({
      user_id: userId,
      action: 'PURCHASE_UPDATED',
      entity_type: 'PURCHASE_BILL',
      entity_id: id,
      metadata: { purchase_number: existing.purchase_number },
    });

    return this.attachSupplierKhataSnapshot(purchaseRepository.findById(id)!);
  }

  /**
   * Adds an item to a draft purchase bill
   */
  addItem(billId: string, itemData: unknown, userId?: string): PurchaseBillDetailsRecord {
    const validated = purchaseItemSchema.parse(itemData);
    const existing = purchaseRepository.findById(billId);
    if (!existing) throw new NotFoundError('Purchase bill not found');

    if (existing.status !== 'DRAFT') {
      throw new BadRequestError('Cannot add items to a finalized or cancelled purchase bill');
    }

    // Verify master records
    const resolvedProductId = resolveOrCreateProduct(validated.product_id, validated.item_name);

    const metal = metalRepository.getMetalById(validated.metal_id);
    if (!metal) throw new NotFoundError(`Metal '${validated.metal_id}' does not exist`);

    const purity = metalRepository.getPurityById(validated.purity_id);
    if (!purity) throw new NotFoundError(`Purity '${validated.purity_id}' does not exist`);

    const itemTag = validated.tag_no && validated.tag_no.trim()
      ? validated.tag_no.trim().toUpperCase()
      : `PUR-${metalRepository.getMetalById(validated.metal_id)?.code || 'G'}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;

    // Check duplicate tag within existing draft items
    const duplicateDraftTag = existing.items.some(
      (it) => it.tag_no.toUpperCase() === itemTag.toUpperCase()
    );
    if (duplicateDraftTag) {
      throw new ConflictError(`Tag '${itemTag}' is already in this purchase bill`);
    }

    // Check if tag already exists in stock
    const existingStock = stockRepository.findByTag(itemTag);
    if (existingStock) {
      throw new ConflictError(`Tag '${itemTag}' already exists in inventory`);
    }

    const effectiveRate = existing.purchase_mode === 'FINE_TO_FINE' ? 0 : validated.rate_per_gram;

    const calc = calculatePurchaseItem({
      gross_weight: validated.gross_weight,
      less_weight: validated.less_weight,
      tunch_percent: validated.tunch_percent,
      rate_per_gram: effectiveRate,
      making_charge: validated.making_charge,
      wastage_percent: validated.wastage_percent,
      badla_percent: validated.badla_percent,
    });

    purchaseRepository.createItem({
      purchase_bill_id: billId,
      product_id: resolvedProductId,
      metal_id: validated.metal_id,
      purity_id: validated.purity_id,
      tag_no: itemTag,
      item_name: validated.item_name?.trim() || 'Jewellery Item',
      gross_weight: validated.gross_weight,
      less_weight: validated.less_weight,
      net_weight: calc.net_weight,
      tunch_percent: validated.tunch_percent,
      fine_weight: calc.fine_weight,
      wastage_percent: validated.wastage_percent ?? 0,
      badla_percent: validated.badla_percent ?? 0,
      wastage_weight: calc.wastage_weight,
      wastage_amount: calc.wastage_amount,
      making_charge: validated.making_charge,
      making_rate: validated.making_rate ?? 0,
      making_charge_type: validated.making_charge_type || 'PER_GRAM',
      pieces: validated.pieces ?? 1,
      rate_per_gram: effectiveRate,
      metal_value: calc.metal_value,
      item_amount: calc.item_amount,
      huid: validated.huid,
      notes: validated.notes,
    });

    this.recalculateBillTotals(billId);

    return this.attachSupplierKhataSnapshot(purchaseRepository.findById(billId)!);
  }

  /**
   * Removes an item from a draft purchase bill
   */
  removeItem(billId: string, itemId: string, userId?: string): PurchaseBillDetailsRecord {
    const existing = purchaseRepository.findById(billId);
    if (!existing) throw new NotFoundError('Purchase bill not found');

    if (existing.status !== 'DRAFT') {
      throw new BadRequestError('Cannot remove items from a finalized or cancelled purchase bill');
    }

    const deleted = purchaseRepository.deleteItem(itemId);
    if (!deleted) throw new NotFoundError('Purchase item not found');

    this.recalculateBillTotals(billId);

    return this.attachSupplierKhataSnapshot(purchaseRepository.findById(billId)!);
  }

  /**
   * Adds a payment entry to a purchase bill
   */
  addPayment(billId: string, paymentData: unknown, userId?: string): PurchaseBillDetailsRecord {
    const validated = purchasePaymentSchema.parse(paymentData);
    const existing = purchaseRepository.findById(billId);
    if (!existing) throw new NotFoundError('Purchase bill not found');

    const isFineToFineMetal =
      existing.purchase_mode === 'FINE_TO_FINE' &&
      ['GOLD', 'SILVER'].includes(validated.payment_mode);

    purchaseRepository.createPayment({
      purchase_bill_id: billId,
      payment_mode: validated.payment_mode,
      amount: isFineToFineMetal ? 0 : validated.amount,
      metal_weight: validated.metal_weight ?? null,
      metal_rate: isFineToFineMetal ? null : (validated.metal_rate ?? null),
      reference_number: validated.reference_number,
      notes: validated.notes,
    });

    this.recalculateBillTotals(billId);

    auditRepository.log({
      user_id: userId,
      action: 'PURCHASE_PAYMENT_ADDED',
      entity_type: 'PURCHASE_BILL',
      entity_id: billId,
      metadata: {
        mode: validated.payment_mode,
        amount: validated.amount,
      },
    });

    return this.attachSupplierKhataSnapshot(purchaseRepository.findById(billId)!);
  }

  /**
   * FINALIZES a purchase bill in an atomic transaction:
   * 1. Validates purchase is DRAFT and has items
   * 2. Verifies unique tags against active inventory
   * 3. Creates stock_items with status = IN_STOCK and acquisition_type = PURCHASE
   * 4. Creates stock_movements with movement_type = PURCHASE_IN
   * 5. Recalculates final totals and marks bill FINALIZED
   * 6. Completely rolls back if any item fails
   */
  finalizePurchase(id: string, userId?: string): PurchaseBillDetailsRecord {
    const bill = purchaseRepository.findById(id);
    if (!bill) throw new NotFoundError('Purchase bill not found');

    if (bill.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot finalize purchase bill with status '${bill.status}'. Only DRAFT bills can be finalized.`);
    }

    const hasExchange =
      Number(bill.exchange_amount || 0) > 0.005 ||
      Number(bill.exchange_gold_fine || 0) > 0.0005 ||
      Number(bill.exchange_silver_fine || 0) > 0.0005;
    const hasRateCut =
      (Math.abs(Number(bill.gold_rate_cut_weight || 0)) > 0.0005 && Number(bill.gold_rate_cut_rate || 0) > 0) ||
      (Math.abs(Number(bill.silver_rate_cut_weight || 0)) > 0.0005 && Number(bill.silver_rate_cut_rate || 0) > 0) ||
      Math.abs(Number(bill.rate_cut_adjustment || 0)) > 0.005;
    const hasPayments = (bill.payments || []).some(
      (p) => Math.abs(Number(p.amount || 0)) > 0.005 || Math.abs(Number(p.metal_weight || 0)) > 0.0005
    );

    if (bill.items.length === 0 && !hasExchange && !hasRateCut && !hasPayments) {
      throw new BadRequestError(
        'Purchase bill contains no items, exchange, bhav cut, or payments. Please enter at least one before finalizing.'
      );
    }

    // Atomic Transaction for Inward Stock + Movement + Bill Finalization
    const finalized = withTransaction(() => {
      // 1. Tag duplication pre-flight check
      for (const item of bill.items) {
        const existingStock = stockRepository.findByTag(item.tag_no);
        if (existingStock) {
          throw new ConflictError(
            `Tag '${item.tag_no}' already exists in inventory. Duplicate tags are prohibited.`
          );
        }
      }

      // 2. Inward Stock Creation & Movement Logging
      for (const item of bill.items) {
        const stockItem = stockRepository.create({
          tag_no: item.tag_no,
          product_id: item.product_id,
          metal_id: item.metal_id,
          purity_id: item.purity_id,
          gross_weight: item.gross_weight,
          less_weight: item.less_weight,
          net_weight: item.net_weight,
          tunch_percent: item.tunch_percent,
          fine_weight: item.fine_weight,
          wastage_percent: item.wastage_percent,
          making_charge: item.making_charge,
          rate_per_gram: item.rate_per_gram, // Immutable purchase acquisition rate
          metal_value: item.metal_value,
          current_value: item.metal_value,
          acquisition_type: 'PURCHASE',
          acquisition_reference: bill.purchase_number,
          status: StockStatus.IN_STOCK,
          huid: item.huid,
          notes: item.notes || `Purchased on ${bill.purchase_number} from ${bill.supplier_name || 'supplier'}`,
        });

        // Record immutable PURCHASE_IN movement
        stockMovementRepository.create({
          stock_item_id: stockItem.id,
          movement_type: MovementType.PURCHASE_IN,
          reference_type: 'PURCHASE_BILL',
          reference_id: bill.id,
          from_status: null,
          to_status: StockStatus.IN_STOCK,
          quantity: 1,
          gross_weight: item.gross_weight,
          net_weight: item.net_weight,
          fine_weight: item.fine_weight,
          notes: `Inward stock from supplier purchase ${bill.purchase_number} (Invoice: ${bill.supplier_invoice_number || 'N/A'})`,
          created_by: userId || null,
        });
      }

      // 3. Recalculate totals and mark finalized
      this.recalculateBillTotals(bill.id);
      purchaseRepository.updateStatus(bill.id, 'FINALIZED');

      const updated = purchaseRepository.findById(bill.id)!;
      const isFineToFineMode = (updated.purchase_mode || 'RATE') === 'FINE_TO_FINE';

      // 4. Part 8 Finance Integration: Post to Central Ledger & Payments
      //    - In RATE mode: grand_total = Metal Value + Labour + GST -> Supplier Currency Khata.
      //    - In FINE_TO_FINE mode: grand_total = Labour/Making (+ optional GST) ONLY -> Supplier Currency Khata.
      if (updated.grand_total > 0) {
        // Supplier is credited for purchase total (increases supplier payable)
        financeRepository.createLedgerEntry({
          party_type: PartyType.SUPPLIER,
          party_id: updated.supplier_id,
          entry_type: EntryType.PURCHASE,
          debit_credit: DebitCredit.CREDIT,
          amount: updated.grand_total,
          reference_type: 'PURCHASE_BILL',
          reference_id: updated.id,
          reference_number: updated.purchase_number,
          description: isFineToFineMode
            ? `Purchase Bill ${updated.purchase_number} [Fine-to-Fine Labour/Making] (Supplier Inv: ${updated.supplier_invoice_number || 'N/A'})`
            : `Purchase Bill ${updated.purchase_number} (Supplier Inv: ${updated.supplier_invoice_number || 'N/A'})`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Supplier is debited for old metal exchange return given by shop (RATE mode only; FINE_TO_FINE settles in Metal Khata)
      if (!isFineToFineMode && Number(updated.exchange_amount || 0) > 0) {
        financeRepository.createLedgerEntry({
          party_type: PartyType.SUPPLIER,
          party_id: updated.supplier_id,
          entry_type: EntryType.ADJUSTMENT,
          debit_credit: DebitCredit.DEBIT,
          amount: Number(updated.exchange_amount),
          reference_type: 'PURCHASE_BILL',
          reference_id: updated.id,
          reference_number: updated.purchase_number,
          description: `Old Metal Exchange Deduction on Purchase ${updated.purchase_number}`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Post independent Metal Difference / Bhav-Cut adjustment to Supplier Ledger
      const purRateCutAdj = Number(updated.rate_cut_adjustment || 0);
      if (Math.abs(purRateCutAdj) > 0.005) {
        financeRepository.createLedgerEntry({
          party_type: PartyType.SUPPLIER,
          party_id: updated.supplier_id,
          entry_type: EntryType.ADJUSTMENT,
          debit_credit: purRateCutAdj > 0 ? DebitCredit.CREDIT : DebitCredit.DEBIT,
          amount: Math.abs(purRateCutAdj),
          reference_type: 'PURCHASE_BILL',
          reference_id: updated.id,
          reference_number: updated.purchase_number,
          description: `Metal Diff Rate-Cut Adjustment on Purchase ${updated.purchase_number}`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Record currency payments (supports normal payout to supplier AND receipt from supplier when net_payable < 0)
      // In FINE_TO_FINE mode, GOLD/SILVER metal tenders NEVER hit Currency Khata (prevent double-counting!)
      if (updated.payments && updated.payments.length > 0) {
        const isSupplierRefundReceipt = !isFineToFineMode && Number(updated.net_payable ?? updated.grand_total ?? 0) < 0;
        for (const pay of updated.payments) {
          const modeUpper = (pay.payment_mode || '').toUpperCase();
          if (isFineToFineMode && (modeUpper === 'GOLD' || modeUpper === 'SILVER')) continue;
          if (Number(pay.amount || 0) <= 0) continue;
          const pmtRecord = financeRepository.createPayment({
            party_type: PartyType.SUPPLIER,
            party_id: updated.supplier_id,
            payment_type: isSupplierRefundReceipt ? PaymentType.RECEIPT : PaymentType.PAYMENT,
            payment_mode: pay.payment_mode as any,
            amount: pay.amount,
            reference_number: pay.reference_number || null,
            payment_date: updated.purchase_date,
            reference_type: 'PURCHASE_BILL',
            reference_id: updated.id,
            notes: pay.notes || (isSupplierRefundReceipt ? `Refund received from supplier on purchase ${updated.purchase_number}` : `Upfront payment on purchase ${updated.purchase_number}`),
            created_by: userId || null,
          });

          financeRepository.createLedgerEntry({
            party_type: PartyType.SUPPLIER,
            party_id: updated.supplier_id,
            entry_type: isSupplierRefundReceipt ? EntryType.REFUND : EntryType.PURCHASE_PAYMENT,
            debit_credit: isSupplierRefundReceipt ? DebitCredit.CREDIT : DebitCredit.DEBIT,
            amount: pay.amount,
            reference_type: 'PURCHASE_BILL',
            reference_id: updated.id,
            reference_number: pmtRecord.payment_number,
            description: isSupplierRefundReceipt
              ? `Refund received from supplier (${pay.payment_mode}) - ${pmtRecord.payment_number}`
              : `Payment to supplier (${pay.payment_mode}) - ${pmtRecord.payment_number}`,
            payment_method: pay.payment_mode as any,
            created_by: userId || null,
          });
        }
      }

      // 5. Dual Khata: Update Supplier Metal Khata (party_metal_ledger_entries)
      //    - Explicit FINE_TO_FINE mode (with or without ₹ Making/Labour) OR legacy zero-value Metal-to-Metal purchases:
      //      1) CREDIT purchase item billable fine weight (shop owes supplier fine metal),
      //      2) DEBIT returned exchange fine weight (exchange_gold_fine / exchange_silver_fine),
      //      3) DEBIT Gold / Silver metal payments given to supplier!
      //    - RATE mode purchases: ONLY pure amount=0 metal tenders update Supplier Metal Khata (no double-counting!).
      {
        const db = getDb();
        const isZeroItemPurchase =
          (updated.items || []).length === 0 &&
          Number(updated.exchange_amount || 0) <= 0.005 &&
          Number(updated.exchange_gold_fine || 0) <= 0.0005 &&
          Number(updated.exchange_silver_fine || 0) <= 0.0005;
        const isMetalToMetalPurchase =
          isFineToFineMode ||
          (!isZeroItemPurchase &&
            Number(updated.grand_total || 0) === 0 &&
            Number(updated.exchange_amount || 0) === 0 &&
            Number(updated.net_payable || 0) === 0);

        if (isMetalToMetalPurchase) {
          for (const it of updated.items || []) {
            const effFine = Number(it.billable_weight ?? it.fine_weight ?? 0);
            if (effFine > 0 && it.metal_id) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.SUPPLIER,
                party_id: updated.supplier_id,
                metal_id: it.metal_id,
                purity_id: it.purity_id || null,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: DebitCredit.CREDIT,
                weight: effFine,
                purity_percent: 100,
                fine_weight: effFine,
                reference_type: 'PURCHASE_BILL',
                reference_id: updated.id,
                reference_number: updated.purchase_number,
                description: `Fine-to-Fine Purchase (${it.item_name}) Fine Wt on ${updated.purchase_number}`,
                created_by: userId || null,
              });
            }
          }

          // Debit Old Metal Exchange Fine Weights returned to Supplier in Fine-to-Fine mode
          if (isFineToFineMode) {
            const exGoldFine = Number(updated.exchange_gold_fine || 0);
            if (exGoldFine > 0) {
              const goldRow = db
                .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'GOLD' OR UPPER(name) LIKE '%GOLD%' LIMIT 1`)
                .get() as { id: string } | undefined;
              if (goldRow) {
                financeRepository.createPartyMetalLedgerEntry({
                  party_type: PartyType.SUPPLIER,
                  party_id: updated.supplier_id,
                  metal_id: goldRow.id,
                  entry_type: MetalEntryType.METAL_PAYMENT,
                  debit_credit: DebitCredit.DEBIT,
                  weight: exGoldFine,
                  purity_percent: 100,
                  fine_weight: exGoldFine,
                  reference_type: 'PURCHASE_BILL',
                  reference_id: updated.id,
                  reference_number: updated.purchase_number,
                  description: `Old Gold Exchange Returned (Fine-to-Fine) on ${updated.purchase_number}`,
                  created_by: userId || null,
                });
              }
            }

            const exSilverFine = Number(updated.exchange_silver_fine || 0);
            if (exSilverFine > 0) {
              const silverRow = db
                .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'SILVER' OR UPPER(name) LIKE '%SILVER%' LIMIT 1`)
                .get() as { id: string } | undefined;
              if (silverRow) {
                financeRepository.createPartyMetalLedgerEntry({
                  party_type: PartyType.SUPPLIER,
                  party_id: updated.supplier_id,
                  metal_id: silverRow.id,
                  entry_type: MetalEntryType.METAL_PAYMENT,
                  debit_credit: DebitCredit.DEBIT,
                  weight: exSilverFine,
                  purity_percent: 100,
                  fine_weight: exSilverFine,
                  reference_type: 'PURCHASE_BILL',
                  reference_id: updated.id,
                  reference_number: updated.purchase_number,
                  description: `Old Silver Exchange Returned (Fine-to-Fine) on ${updated.purchase_number}`,
                  created_by: userId || null,
                });
              }
            }
          }
        }

        // Supplier Bhav-Cut (Unified Old Metal Khata + Current Bill Diff Settlement):
        // - Fine-to-Fine: items & exchange already posted to Metal Khata, so settle full goldCutWt / silverCutWt.
        // - RATE mode / 0-Item: today's (InwardFine - ExchFine) is already in ₹ Money Khata, so settle only (rateCutWt - (InwardFine - ExchFine))!
        {
          const gInFine = (updated.items || [])
            .filter((it) => {
              const u = (it.metal_name || '').toUpperCase();
              return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
            })
            .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
          const sInFine = (updated.items || [])
            .filter((it) => (it.metal_name || '').toUpperCase().includes('SILVER'))
            .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
          const gExFine = Number(updated.exchange_gold_fine || 0);
          const sExFine = Number(updated.exchange_silver_fine || 0);

          const rawGoldCutWt = Number(updated.gold_rate_cut_weight || 0);
          const goldCutRate = Number(updated.gold_rate_cut_rate || 0);
          const effectiveGoldKhataCut =
            goldCutRate > 0 && Math.abs(rawGoldCutWt) > 0.0005
              ? isMetalToMetalPurchase
                ? rawGoldCutWt
                : Number((rawGoldCutWt - (gInFine - gExFine)).toFixed(4))
              : 0;

          if (Math.abs(effectiveGoldKhataCut) > 0.0005 && goldCutRate > 0) {
            const goldRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'GOLD' OR UPPER(name) LIKE '%GOLD%' LIMIT 1`)
              .get() as { id: string } | undefined;
            if (goldRow) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.SUPPLIER,
                party_id: updated.supplier_id,
                metal_id: goldRow.id,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: effectiveGoldKhataCut > 0 ? DebitCredit.DEBIT : DebitCredit.CREDIT,
                weight: Math.abs(effectiveGoldKhataCut),
                purity_percent: 100,
                fine_weight: Math.abs(effectiveGoldKhataCut),
                valuation_rate: goldCutRate,
                valuation_amount: Math.abs(Number((effectiveGoldKhataCut * goldCutRate).toFixed(2))),
                reference_type: 'PURCHASE_BILL',
                reference_id: updated.id,
                reference_number: updated.purchase_number,
                description: `Gold Bhav-Cut (${Math.abs(effectiveGoldKhataCut)}g @ ₹${goldCutRate}/g → Currency Payable) on ${updated.purchase_number}`,
                created_by: userId || null,
              });
            }
          }

          const rawSilverCutWt = Number(updated.silver_rate_cut_weight || 0);
          const silverCutRate = Number(updated.silver_rate_cut_rate || 0);
          const effectiveSilverKhataCut =
            silverCutRate > 0 && Math.abs(rawSilverCutWt) > 0.0005
              ? isMetalToMetalPurchase
                ? rawSilverCutWt
                : Number((rawSilverCutWt - (sInFine - sExFine)).toFixed(4))
              : 0;

          if (Math.abs(effectiveSilverKhataCut) > 0.0005 && silverCutRate > 0) {
            const silverRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'SILVER' OR UPPER(name) LIKE '%SILVER%' LIMIT 1`)
              .get() as { id: string } | undefined;
            if (silverRow) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.SUPPLIER,
                party_id: updated.supplier_id,
                metal_id: silverRow.id,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: effectiveSilverKhataCut > 0 ? DebitCredit.DEBIT : DebitCredit.CREDIT,
                weight: Math.abs(effectiveSilverKhataCut),
                purity_percent: 100,
                fine_weight: Math.abs(effectiveSilverKhataCut),
                valuation_rate: silverCutRate,
                valuation_amount: Math.abs(Number((effectiveSilverKhataCut * silverCutRate).toFixed(2))),
                reference_type: 'PURCHASE_BILL',
                reference_id: updated.id,
                reference_number: updated.purchase_number,
                description: `Silver Bhav-Cut (${Math.abs(effectiveSilverKhataCut)}g @ ₹${silverCutRate}/g → Currency Payable) on ${updated.purchase_number}`,
                created_by: userId || null,
              });
            }
          }
        }

        if (updated.payments && updated.payments.length > 0) {
          for (const pay of updated.payments) {
            const modeUpper = (pay.payment_mode || '').toUpperCase();
            if (modeUpper !== 'GOLD' && modeUpper !== 'SILVER') continue;
            const payMetalWt = Number(pay.metal_weight || 0);
            if (payMetalWt <= 0) continue;
            if (!isMetalToMetalPurchase && Number(pay.amount || 0) > 0) continue;

            const metalRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = ? OR UPPER(name) LIKE ? LIMIT 1`)
              .get(modeUpper, `%${modeUpper}%`) as { id: string } | undefined;
            if (!metalRow) continue;

            financeRepository.createPartyMetalLedgerEntry({
              party_type: PartyType.SUPPLIER,
              party_id: updated.supplier_id,
              metal_id: metalRow.id,
              entry_type: MetalEntryType.METAL_PAYMENT,
              debit_credit: DebitCredit.DEBIT,
              weight: payMetalWt,
              purity_percent: 100,
              fine_weight: payMetalWt,
              reference_type: 'PURCHASE_BILL',
              reference_id: updated.id,
              reference_number: updated.purchase_number,
              description: `${modeUpper} Paid to Supplier (Fine-to-Fine Metal Khata) on ${updated.purchase_number}`,
              created_by: userId || null,
            });
          }
        }
      }

      return updated;
    });

    auditRepository.log({
      user_id: userId,
      action: 'PURCHASE_FINALIZED',
      entity_type: 'PURCHASE_BILL',
      entity_id: bill.id,
      metadata: {
        purchase_number: bill.purchase_number,
        supplier: bill.supplier_name,
        item_count: bill.items.length,
        grand_total: finalized.grand_total,
        amount_paid: finalized.amount_paid,
        balance_payable: finalized.balance_amount,
      },
    });

    return this.attachSupplierKhataSnapshot(finalized);
  }

  /**
   * Cancels a DRAFT purchase bill. Finalized purchases cannot be cancelled.
   */
  cancelPurchase(id: string, userId?: string): PurchaseBillDetailsRecord {
    const bill = purchaseRepository.findById(id);
    if (!bill) throw new NotFoundError('Purchase bill not found');

    if (bill.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot cancel purchase bill with status '${bill.status}'. Only DRAFT bills can be cancelled.`);
    }

    purchaseRepository.updateStatus(id, 'CANCELLED');

    auditRepository.log({
      user_id: userId,
      action: 'PURCHASE_CANCELLED',
      entity_type: 'PURCHASE_BILL',
      entity_id: id,
      metadata: { purchase_number: bill.purchase_number },
    });

    return this.attachSupplierKhataSnapshot(purchaseRepository.findById(id)!);
  }

  private attachSupplierKhataSnapshot(bill: PurchaseBillDetailsRecord): PurchaseBillDetailsRecord {
    const db = getDb();
    const supplier = supplierRepository.findById(bill.supplier_id);
    const liveCur = Number(supplier?.current_balance || 0);
    const liveGold = Number(supplier?.gold_balance_grams || 0);
    const liveSilver = Number(supplier?.silver_balance_grams || 0);

    let previous_balance = liveCur;
    let closing_balance = liveCur;
    let previous_gold_balance = liveGold;
    let closing_gold_balance = liveGold;
    let previous_silver_balance = liveSilver;
    let closing_silver_balance = liveSilver;

    if (bill.status === 'FINALIZED') {
      const curRows = db
        .prepare(
          `SELECT balance_before, balance_after FROM ledger_entries
           WHERE party_type = 'SUPPLIER' AND party_id = ?
             AND reference_type = 'PURCHASE_BILL' AND reference_id = ?
           ORDER BY created_at ASC, rowid ASC`
        )
        .all(bill.supplier_id, bill.id) as Array<{ balance_before: number; balance_after: number }>;
      if (curRows.length > 0) {
        previous_balance = Number(curRows[0].balance_before || 0);
        closing_balance = Number(curRows[curRows.length - 1].balance_after || 0);
      } else {
        const priorCur = db
          .prepare(
            `SELECT balance_after FROM ledger_entries
             WHERE party_type = 'SUPPLIER' AND party_id = ? AND created_at <= ?
             ORDER BY created_at DESC, rowid DESC LIMIT 1`
          )
          .get(bill.supplier_id, bill.updated_at) as { balance_after: number } | undefined;
        if (priorCur) {
          previous_balance = Number(priorCur.balance_after || 0);
          closing_balance = previous_balance;
        } else {
          const nextCur = db
            .prepare(
              `SELECT balance_before FROM ledger_entries
               WHERE party_type = 'SUPPLIER' AND party_id = ? AND created_at > ?
               ORDER BY created_at ASC, rowid ASC LIMIT 1`
            )
            .get(bill.supplier_id, bill.updated_at) as { balance_before: number } | undefined;
          if (nextCur) {
            previous_balance = Number(nextCur.balance_before || 0);
            closing_balance = previous_balance;
          }
        }
      }

      const resolveHistoricalMetal = (metalId: string, liveVal: number) => {
        const mRows = db
          .prepare(
            `SELECT balance_before, balance_after FROM party_metal_ledger_entries
             WHERE party_type = 'SUPPLIER' AND party_id = ? AND metal_id = ?
               AND reference_type = 'PURCHASE_BILL' AND reference_id = ?
             ORDER BY created_at ASC, rowid ASC`
          )
          .all(bill.supplier_id, metalId, bill.id) as Array<{ balance_before: number; balance_after: number }>;
        if (mRows.length > 0) {
          return {
            prev: Number(mRows[0].balance_before || 0),
            close: Number(mRows[mRows.length - 1].balance_after || 0),
          };
        }
        const priorM = db
          .prepare(
            `SELECT balance_after FROM party_metal_ledger_entries
             WHERE party_type = 'SUPPLIER' AND party_id = ? AND metal_id = ? AND created_at <= ?
             ORDER BY created_at DESC, rowid DESC LIMIT 1`
          )
          .get(bill.supplier_id, metalId, bill.updated_at) as { balance_after: number } | undefined;
        if (priorM) {
          const v = Number(priorM.balance_after || 0);
          return { prev: v, close: v };
        }
        const nextM = db
          .prepare(
            `SELECT balance_before FROM party_metal_ledger_entries
             WHERE party_type = 'SUPPLIER' AND party_id = ? AND metal_id = ? AND created_at > ?
             ORDER BY created_at ASC, rowid ASC LIMIT 1`
          )
          .get(bill.supplier_id, metalId, bill.updated_at) as { balance_before: number } | undefined;
        if (nextM) {
          const v = Number(nextM.balance_before || 0);
          return { prev: v, close: v };
        }
        return { prev: liveVal, close: liveVal };
      };

      const goldMetal = db
        .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'GOLD' OR UPPER(name) LIKE '%GOLD%' LIMIT 1`)
        .get() as { id: string } | undefined;
      if (goldMetal) {
        const gSnap = resolveHistoricalMetal(goldMetal.id, liveGold);
        previous_gold_balance = gSnap.prev;
        closing_gold_balance = gSnap.close;
      }

      const silverMetal = db
        .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'SILVER' OR UPPER(name) LIKE '%SILVER%' LIMIT 1`)
        .get() as { id: string } | undefined;
      if (silverMetal) {
        const sSnap = resolveHistoricalMetal(silverMetal.id, liveSilver);
        previous_silver_balance = sSnap.prev;
        closing_silver_balance = sSnap.close;
      }
    } else if (bill.status === 'DRAFT') {
      const netPay = Number(bill.net_payable ?? bill.grand_total ?? 0);
      const paidAmt = Number(bill.amount_paid || 0);
      const billDelta = netPay < 0 && bill.purchase_mode !== 'FINE_TO_FINE' ? netPay + paidAmt : netPay - paidAmt;
      closing_balance = Number((previous_balance + billDelta).toFixed(2));
      const isZeroItemDraft =
        (bill.items || []).length === 0 &&
        Number(bill.exchange_amount || 0) <= 0.005 &&
        Number(bill.exchange_gold_fine || 0) <= 0.0005 &&
        Number(bill.exchange_silver_fine || 0) <= 0.0005;
      const gIn = (bill.items || [])
        .filter((it) => {
          const u = (it.metal_name || '').toUpperCase();
          return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
        })
        .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
      const sIn = (bill.items || [])
        .filter((it) => (it.metal_name || '').toUpperCase().includes('SILVER'))
        .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
      const gEx = Number(bill.exchange_gold_fine || 0);
      const sEx = Number(bill.exchange_silver_fine || 0);
      const hasGoldCut = Number(bill.gold_rate_cut_rate || 0) > 0 && Math.abs(Number(bill.gold_rate_cut_weight || 0)) > 0.0005;
      const hasSilverCut = Number(bill.silver_rate_cut_rate || 0) > 0 && Math.abs(Number(bill.silver_rate_cut_weight || 0)) > 0.0005;
      const gCut = hasGoldCut ? Number(bill.gold_rate_cut_weight || 0) : 0;
      const sCut = hasSilverCut ? Number(bill.silver_rate_cut_weight || 0) : 0;

      if (bill.purchase_mode === 'FINE_TO_FINE' || isZeroItemDraft) {
        const gPay = (bill.payments || [])
          .filter((p) => p.payment_mode === 'GOLD' && (bill.purchase_mode === 'FINE_TO_FINE' || Number(p.amount || 0) === 0))
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const sPay = (bill.payments || [])
          .filter((p) => p.payment_mode === 'SILVER' && (bill.purchase_mode === 'FINE_TO_FINE' || Number(p.amount || 0) === 0))
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        closing_gold_balance = Number((previous_gold_balance + gIn - gEx - gPay - gCut).toFixed(4));
        closing_silver_balance = Number((previous_silver_balance + sIn - sEx - sPay - sCut).toFixed(4));
      } else {
        const gPurePay = (bill.payments || [])
          .filter((p) => p.payment_mode === 'GOLD' && Number(p.amount || 0) === 0)
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const sPurePay = (bill.payments || [])
          .filter((p) => p.payment_mode === 'SILVER' && Number(p.amount || 0) === 0)
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const gOldSettled = hasGoldCut ? gCut - (gIn - gEx) : 0;
        const sOldSettled = hasSilverCut ? sCut - (sIn - sEx) : 0;
        closing_gold_balance = Number((previous_gold_balance - gPurePay - gOldSettled).toFixed(4));
        closing_silver_balance = Number((previous_silver_balance - sPurePay - sOldSettled).toFixed(4));
      }
    }

    return {
      ...bill,
      previous_balance,
      closing_balance,
      previous_gold_balance,
      closing_gold_balance,
      previous_silver_balance,
      closing_silver_balance,
    };
  }

  getById(id: string): PurchaseBillDetailsRecord {
    const bill = purchaseRepository.findById(id);
    if (!bill) throw new NotFoundError('Purchase bill not found');
    return this.attachSupplierKhataSnapshot(bill);
  }

  list(params: PurchaseQueryParams): PaginatedResult<PurchaseBillRecord> {
    return purchaseRepository.find(params);
  }

  getPurchasesBySupplier(supplierId: string): PurchaseBillRecord[] {
    const supplier = supplierRepository.findById(supplierId);
    if (!supplier) throw new NotFoundError('Supplier not found');
    return purchaseRepository.getPurchasesBySupplier(supplierId);
  }

  /**
   * Helper: recalculates bill totals and commits to purchase_bills row
   */
  private recalculateBillTotals(billId: string): void {
    const bill = purchaseRepository.findById(billId);
    if (!bill) return;

    const items = purchaseRepository.getItems(billId);
    const payments = purchaseRepository.getPayments(billId);

    const totals = calculatePurchaseTotals({
      items,
      discount_amount: bill.discount_amount,
      gst_rate: bill.gst_rate,
      exchange_amount: bill.exchange_amount || 0,
      rate_cut_adjustment: bill.rate_cut_adjustment || 0,
      payments,
    });

    purchaseRepository.update(billId, {
      subtotal: totals.subtotal,
      discount_amount: totals.discount_amount,
      taxable_amount: totals.taxable_amount,
      gst_rate: totals.gst_rate,
      gst_amount: totals.gst_amount,
      round_off: totals.round_off,
      grand_total: totals.grand_total,
      exchange_amount: totals.exchange_amount,
      rate_cut_adjustment: totals.rate_cut_adjustment,
      net_payable: totals.net_payable,
      amount_paid: totals.amount_paid,
      balance_amount: totals.balance_amount,
    });
  }
}

export const purchaseService = new PurchaseService();
