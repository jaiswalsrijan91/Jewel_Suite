import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import {
  salesRepository,
  SalesInvoiceRecord,
  SalesInvoiceDetailsRecord,
  SalesQueryParams,
} from '../repositories/sales.repository.js';
import {
  exchangeRepository,
  ExchangeTransactionDetailsRecord,
} from '../repositories/exchange.repository.js';
import { customerRepository } from '../repositories/customer.repository.js';
import { stockRepository } from '../repositories/stock.repository.js';
import { stockMovementRepository } from '../repositories/stock_movement.repository.js';
import { metalRepository } from '../repositories/metal.repository.js';
import { productRepository } from '../repositories/product.repository.js';
import { auditRepository } from '../repositories/audit.repository.js';
import { withTransaction, getDb } from '../database/connection/db.js';
import { calculateSalesItem, calculateSalesTotals } from '../utils/salesMath.js';
import { calculateExchangeItem } from '../utils/exchangeMath.js';
import { calculateNetWeight, calculateFineWeight, calculateMetalValue, calculateMakingCharge, roundCurrency } from '../utils/jewelleryMath.js';
import { toDecimal } from '../utils/precision.js';
import { MovementType, StockStatus, assertValidStatusTransition } from '../domain/stockStatus.js';
import { financeRepository } from '../repositories/finance.repository.js';
import { PartyType, EntryType, DebitCredit, PaymentType, MetalEntryType } from '../domain/finance.js';
import { BadRequestError, NotFoundError, ConflictError } from '../utils/errors.js';
import { PaginatedResult } from '../repositories/customer.repository.js';

export const salesItemSchema = z.object({
  stock_item_id: z.string().optional(),
  tag_no: z.string().trim().toUpperCase().optional(),
  item_name: z.string().min(1, 'Item name is required').trim(),
  metal_id: z.string().min(1, 'Metal is required'),
  purity_id: z.string().min(1, 'Purity is required'),
  gross_weight: z.number().positive('Gross weight must be greater than zero'),
  less_weight: z.number().nonnegative('Less weight cannot be negative').default(0),
  tunch_percent: z.number().min(0).max(100).default(91.6),
  wastage_percent: z.number().default(0),
  badla_percent: z.number().default(0).optional(),
  rate_per_gram: z.number().nonnegative('Rate per gram cannot be negative').default(0).optional(),
  metal_rate: z.number().nonnegative().default(0).optional(),
  pieces: z.number().int().positive().default(1).optional(),
  making_charge: z.number().min(0).optional(),
  making_rate: z.number().min(0).optional(),
  making_charge_type: z.enum(['PER_GRAM', 'FIXED', 'PER_PIECE', 'PERCENTAGE']).optional(),
  huid: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
}).refine((val) => (val.less_weight ?? 0) <= val.gross_weight, {
  message: 'Less weight cannot exceed gross weight',
  path: ['less_weight'],
}).transform((val) => {
  const rate_per_gram = val.rate_per_gram || val.metal_rate || 0;
  const net_weight = calculateNetWeight(val.gross_weight, val.less_weight || 0);
  let making_charge = val.making_charge !== undefined ? val.making_charge : 0;
  if (val.making_rate !== undefined) {
    const fine_weight = calculateFineWeight(net_weight, val.tunch_percent);
    const metal_val = calculateMetalValue(fine_weight, rate_per_gram);
    making_charge = calculateMakingCharge(
      val.making_charge_type as any,
      val.making_rate,
      net_weight,
      metal_val,
      val.pieces || 1
    );
  }
  const tag_no = val.tag_no && val.tag_no.trim()
    ? val.tag_no.trim().toUpperCase()
    : '';

  return {
    ...val,
    tag_no,
    rate_per_gram,
    making_charge,
  };
});

export const salesPaymentSchema = z.object({
  payment_mode: z.enum(['CASH', 'CARD', 'UPI', 'BANK', 'CREDIT', 'GOLD', 'SILVER', 'OTHER']),
  amount: z.number().nonnegative('Payment amount cannot be negative').default(0),
  metal_weight: z.number().nonnegative('Metal weight cannot be negative').optional(),
  metal_rate: z.number().nonnegative('Metal rate cannot be negative').optional(),
  metal_id: z.string().trim().nullable().optional(),
  purity_id: z.string().trim().nullable().optional(),
  reference_number: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
  payer_type: z.enum([
    'CUSTOMER',
    'EXISTING_PARTY',
    'SUPPLIER',
    'OTHER_PARTY',
    'MANUAL_EXTERNAL',
    'CR_PARTY',
    'DR_PARTY',
    'SELF',
    'ANOTHER_CUSTOMER',
  ]).default('CUSTOMER').optional(),
  payer_name: z.string().trim().nullable().optional(),
  payer_bank: z.string().trim().nullable().optional(),
  received_in: z.string().trim().nullable().optional(),
  payer_party_id: z.string().trim().nullable().optional(),
}).superRefine((val, ctx) => {
  const isSelf = !val.payer_type || val.payer_type === 'CUSTOMER' || val.payer_type === 'SELF';
  if (!isSelf) {
    if (!val.payer_name || !val.payer_name.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Payer name is required when payer differs from invoice customer',
        path: ['payer_name'],
      });
    }
  }
});

export const salesExchangeItemSchema = z.object({
  source_type: z.enum(['LOOSE_METAL', 'CUSTOMER_JEWELLERY']).default('CUSTOMER_JEWELLERY'),
  metal_id: z.string().min(1, 'Metal is required'),
  purity_id: z.string().min(1, 'Purity is required'),
  product_id: z.string().nullable().optional(),
  item_name: z.string().min(1, 'Description is required').trim(),
  tag_no: z.string().trim().toUpperCase().optional(),
  gross_weight: z.number().positive('Gross weight must be positive'),
  less_weight: z.number().nonnegative('Less weight cannot be negative').default(0),
  tunch_percent: z.number().min(0).max(100),
  badla_percent: z.number().min(-100).max(100).optional(),
  wastage_percent: z.number().min(0).max(100).optional(),
  making_rate: z.number().nonnegative().optional(),
  making_charge_type: z.enum(['PER_GRAM', 'FIXED', 'PER_PIECE', 'PERCENTAGE']).optional(),
  pieces: z.number().int().min(1).optional(),
  exchange_rate: z.number().nonnegative('Exchange rate per gram cannot be negative').default(0),
  deduction_percent: z.number().min(0).max(100).optional(),
  deduction_amount: z.number().min(0).optional(),
  notes: z.string().trim().nullable().optional(),
});

export const baseCreateSalesInvoiceSchema = z.object({
  customer_id: z.string().min(1, 'Customer is required'),
  invoice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
  discount_amount: z.number().min(0).default(0),
  gst_rate: z.number().min(0).default(3.0),
  gold_rate_cut_weight: z.number().default(0).optional(),
  gold_rate_cut_rate: z.number().nonnegative().default(0).optional(),
  gold_rate_cut_amount: z.number().default(0).optional(),
  silver_rate_cut_weight: z.number().default(0).optional(),
  silver_rate_cut_rate: z.number().nonnegative().default(0).optional(),
  silver_rate_cut_amount: z.number().default(0).optional(),
  rate_cut_adjustment: z.number().default(0).optional(),
  notes: z.string().trim().nullable().optional(),
  items: z.array(salesItemSchema).optional(),
  exchange_items: z.array(salesExchangeItemSchema).optional(),
  payments: z.array(salesPaymentSchema).optional(),
});

export const createSalesInvoiceSchema = baseCreateSalesInvoiceSchema.transform((data) => {
  return {
    ...data,
    payments: data.payments
      ? data.payments.filter((p) => p.amount > 0 || (p.metal_weight !== undefined && p.metal_weight > 0))
      : undefined,
  };
});

export const updateSalesInvoiceSchema = baseCreateSalesInvoiceSchema.partial();

export interface CombinedSalesInvoiceDetails extends SalesInvoiceDetailsRecord {
  exchange?: ExchangeTransactionDetailsRecord | null;
  previous_balance?: number;
  closing_balance?: number;
  previous_gold_balance?: number;
  closing_gold_balance?: number;
  previous_silver_balance?: number;
  closing_silver_balance?: number;
}

export class SalesService {
  private resolveScrapProductId(metalCode: string, providedProductId?: string | null): string {
    if (providedProductId) {
      const product = productRepository.findById(providedProductId);
      if (product) return product.id;
    }
    const db = getDb();
    const isSilver = metalCode.toUpperCase().includes('SILVER') || metalCode.toUpperCase() === 'SILVER';
    const scrapCode = isSilver ? 'PRD-SCRAP-SILVER' : 'PRD-SCRAP-GOLD';
    const scrapName = isSilver ? 'Old Silver / Bullion Scrap' : 'Old Gold / Bullion Scrap';
    const scrapProduct = db.prepare('SELECT id FROM products WHERE product_code = ?').get(scrapCode) as
      | { id: string }
      | undefined;
    if (scrapProduct) return scrapProduct.id;

    // Auto-create standard scrap/bullion product if none exists (e.g. fresh zero-demo install)
    let cat = db.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string } | undefined;
    if (!cat) {
      const catId = uuidv4();
      db.prepare('INSERT INTO categories (id, name, code, description) VALUES (?, ?, ?, ?)').run(
        catId,
        'General Jewellery',
        'GEN',
        'Standard Jewellery Category'
      );
      cat = { id: catId };
    }
    const newScrapId = uuidv4();
    db.prepare(
      `INSERT INTO products (id, product_code, name, category_id, default_metal, default_unit, is_active)
       VALUES (?, ?, ?, ?, ?, 'g', 1)`
    ).run(newScrapId, scrapCode, scrapName, cat.id, isSilver ? 'SILVER' : 'GOLD');
    return newScrapId;
  }

  private resolveProductIdForSaleItem(item: { item_name: string; metal_id: string; purity_id: string }): string {
    const db = getDb();
    if (item.item_name) {
      const prodByName = db.prepare('SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1').get(item.item_name.trim()) as { id: string } | undefined;
      if (prodByName) return prodByName.id;
    }

    // Ensure category exists
    let cat = db.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string } | undefined;
    if (!cat) {
      const catId = uuidv4();
      db.prepare('INSERT INTO categories (id, name, code, description) VALUES (?, ?, ?, ?)').run(catId, 'General Jewellery', 'GEN', 'Standard Jewellery Category');
      cat = { id: catId };
    }

    let metalCode = 'GOLD';
    if (item.metal_id) {
      const metal = db.prepare('SELECT code FROM metals WHERE id = ?').get(item.metal_id) as { code: string } | undefined;
      if (metal) metalCode = metal.code;
    }

    const fallbackProdId = uuidv4();
    db.prepare(`
      INSERT INTO products (id, product_code, name, category_id, default_metal, default_unit)
      VALUES (?, ?, ?, ?, ?, 'g')
    `).run(
      fallbackProdId,
      `PRD-${metalCode.slice(0, 3)}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`,
      item.item_name || 'General Jewellery',
      cat.id,
      metalCode
    );
    return fallbackProdId;
  }

  /**
   * Creates a draft sales invoice (optionally with new items, exchange items, and payments)
   */
  createDraft(data: unknown, userId?: string): CombinedSalesInvoiceDetails {
    const validated = createSalesInvoiceSchema.parse(data);

    // 1. Verify customer
    const customer = customerRepository.findById(validated.customer_id);
    if (!customer) {
      throw new NotFoundError(`Customer with ID '${validated.customer_id}' does not exist`);
    }

    // 2. Generate unique invoice number from separate GST vs Exempt/Non-GST sequence
    const isGstInvoice = Number(validated.gst_rate ?? 0) > 0;
    const invoice_number = salesRepository.getNextInvoiceNumber(isGstInvoice);

    const created = withTransaction(() => {
      // Create invoice record
      const invoice = salesRepository.create({
        invoice_number,
        customer_id: validated.customer_id,
        invoice_date: validated.invoice_date,
        discount_amount: validated.discount_amount,
        gst_rate: validated.gst_rate,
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

      // Insert sales items if provided
      if (validated.items && validated.items.length > 0) {
        for (const itemInput of validated.items) {
          let stockItemId = itemInput.stock_item_id || null;

          // If stock item id not provided, lookup by tag
          if (!stockItemId) {
            const stock = stockRepository.findByTag(itemInput.tag_no);
            if (stock) {
              if (stock.status === StockStatus.IN_STOCK) {
                stockItemId = stock.id;
              } else {
                // Tally Negative Stock Mode: allow direct/negative sale without failing
                stockItemId = null;
              }
            }
          }

          const calc = calculateSalesItem({
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            tunch_percent: itemInput.tunch_percent,
            rate_per_gram: itemInput.rate_per_gram,
            wastage_percent: itemInput.wastage_percent,
            badla_percent: itemInput.badla_percent,
            making_charge: itemInput.making_charge,
          });

          salesRepository.createItem({
            sales_invoice_id: invoice.id,
            stock_item_id: stockItemId,
            tag_no: itemInput.tag_no,
            item_name: itemInput.item_name,
            metal_id: itemInput.metal_id,
            purity_id: itemInput.purity_id,
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            net_weight: calc.net_weight,
            tunch_percent: itemInput.tunch_percent,
            fine_weight: calc.fine_weight,
            wastage_percent: itemInput.wastage_percent ?? 0,
            badla_percent: itemInput.badla_percent ?? 0,
            wastage_weight: calc.wastage_weight,
            wastage_amount: calc.wastage_amount,
            rate_per_gram: itemInput.rate_per_gram,
            metal_value: calc.metal_value,
            making_charge: itemInput.making_charge,
            making_rate: itemInput.making_rate ?? 0,
            making_charge_type: itemInput.making_charge_type || 'PER_GRAM',
            pieces: itemInput.pieces ?? 1,
            item_amount: calc.item_amount,
            huid: itemInput.huid,
            notes: itemInput.notes,
          });
        }
      }

      // Handle old metal exchange items if provided
      if (validated.exchange_items && validated.exchange_items.length > 0) {
        const exchange_number = exchangeRepository.getNextExchangeNumber();
        const exchange = exchangeRepository.create({
          exchange_number,
          customer_id: validated.customer_id,
          sales_invoice_id: invoice.id,
          exchange_date: validated.invoice_date,
          status: 'DRAFT',
          notes: `Linked to Invoice ${invoice.invoice_number}`,
          created_by: userId || null,
        });

        for (const exInput of validated.exchange_items) {
          const metal = metalRepository.getMetalById(exInput.metal_id);
          const metalCode = metal ? metal.code : 'G';
          const tag_no = exInput.tag_no && exInput.tag_no.trim()
            ? exInput.tag_no.trim().toUpperCase()
            : exchangeRepository.getNextExchangeTag(metalCode);

          const productId = this.resolveScrapProductId(metalCode, exInput.product_id);

          const calc = calculateExchangeItem({
            gross_weight: exInput.gross_weight,
            less_weight: exInput.less_weight,
            tunch_percent: exInput.tunch_percent,
            badla_percent: exInput.badla_percent,
            wastage_percent: exInput.wastage_percent,
            making_charge_type: exInput.making_charge_type,
            making_rate: exInput.making_rate,
            pieces: exInput.pieces,
            exchange_rate: exInput.exchange_rate ?? 0,
            deduction_percent: exInput.deduction_percent,
            deduction_amount: exInput.deduction_amount,
          });

          exchangeRepository.createItem({
            exchange_transaction_id: exchange.id,
            source_type: exInput.source_type,
            metal_id: exInput.metal_id,
            purity_id: exInput.purity_id,
            product_id: productId,
            item_name: exInput.item_name,
            tag_no,
            gross_weight: exInput.gross_weight,
            less_weight: exInput.less_weight,
            net_weight: calc.net_weight,
            tunch_percent: exInput.tunch_percent,
            fine_weight: calc.billable_weight ?? calc.fine_weight,
            badla_percent: exInput.badla_percent ?? 0,
            wastage_percent: exInput.wastage_percent ?? 0,
            making_rate: exInput.making_rate ?? 0,
            making_charge_type: exInput.making_charge_type || 'PERCENTAGE',
            pieces: exInput.pieces ?? 1,
            exchange_rate: exInput.exchange_rate ?? 0,
            metal_value: calc.metal_value,
            deduction_percent: calc.deduction_percent,
            deduction_amount: calc.deduction_amount,
            exchange_value: calc.exchange_value,
            notes: exInput.notes,
          });
        }

        // Update exchange totals
        const exDetails = exchangeRepository.findById(exchange.id)!;
        const totalExVal = exDetails.items.reduce((sum, it) => sum + it.exchange_value, 0);
        exchangeRepository.updateTotals(exchange.id, {
          total_gross_weight: exDetails.items.reduce((sum, it) => sum + it.gross_weight, 0),
          total_net_weight: exDetails.items.reduce((sum, it) => sum + it.net_weight, 0),
          total_fine_weight: exDetails.items.reduce((sum, it) => sum + it.fine_weight, 0),
          total_metal_value: exDetails.items.reduce((sum, it) => sum + it.metal_value, 0),
          total_deduction_amount: exDetails.items.reduce((sum, it) => sum + it.deduction_amount, 0),
          total_exchange_value: totalExVal,
        });

        // Set exchange_amount on sales invoice
        salesRepository.update(invoice.id, { exchange_amount: totalExVal });
      }

      // Insert payments if provided
      if (validated.payments && validated.payments.length > 0) {
        for (const paymentInput of validated.payments) {
          let paymentNotes = paymentInput.notes ? paymentInput.notes.trim() : null;
          if (['GOLD', 'SILVER'].includes(paymentInput.payment_mode) && paymentInput.metal_weight && paymentInput.metal_rate) {
            const metalDesc = `${paymentInput.payment_mode === 'GOLD' ? 'Gold' : 'Silver'} Payment: ${paymentInput.metal_weight}g @ ₹${paymentInput.metal_rate}/g`;
            paymentNotes = paymentNotes ? `${paymentNotes} (${metalDesc})` : metalDesc;
          }

          salesRepository.createPayment({
            sales_invoice_id: invoice.id,
            payment_mode: paymentInput.payment_mode,
            amount: paymentInput.amount,
            metal_weight: paymentInput.metal_weight || null,
            metal_rate: paymentInput.metal_rate || null,
            reference_number: paymentInput.reference_number || null,
            notes: paymentNotes,
            payer_type: paymentInput.payer_type || 'CUSTOMER',
            payer_name: paymentInput.payer_name || (!paymentInput.payer_type || paymentInput.payer_type === 'CUSTOMER' || paymentInput.payer_type === 'SELF' ? customer.name : null),
            payer_bank: paymentInput.payer_bank || null,
            received_in: paymentInput.received_in || null,
            payer_party_id: paymentInput.payer_party_id || null,
          });
        }
      }

      this.recalculateInvoiceTotals(invoice.id);
      return this.getInvoiceDetails(invoice.id);
    });

    auditRepository.log({
      user_id: userId,
      action: 'SALE_CREATED',
      entity_type: 'SALES_INVOICE',
      entity_id: created.id,
      metadata: {
        invoice_number: created.invoice_number,
        customer: customer.name,
        grand_total: created.grand_total,
        exchange_amount: created.exchange_amount,
        net_payable: created.net_payable,
      },
    });

    return created;
  }

  /**
   * Updates draft sales invoice metadata, items, exchange items, and payments in place (no duplicate drafts!)
   */
  updateDraft(id: string, data: unknown, userId?: string): CombinedSalesInvoiceDetails {
    const validated = updateSalesInvoiceSchema.parse(data);
    const existing = salesRepository.findById(id);
    if (!existing) throw new NotFoundError('Sales invoice not found');

    if (existing.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot modify sales invoice with status '${existing.status}'. Only DRAFT invoices can be edited.`);
    }

    const effectiveCustomerId = validated.customer_id || existing.customer_id;
    const customer = customerRepository.findById(effectiveCustomerId);
    if (!customer) throw new NotFoundError(`Customer with ID '${effectiveCustomerId}' not found`);

    withTransaction(() => {
      const db = getDb();

      // If a draft switched between GST (>0%) and Exempt/Non-GST (0%), assign number from the matching series
      let updatedInvoiceNumber: string | undefined;
      if (validated.gst_rate !== undefined) {
        const wasGst = Number(existing.gst_rate || 0) > 0;
        const willBeGst = Number(validated.gst_rate || 0) > 0;
        if (wasGst !== willBeGst) {
          updatedInvoiceNumber = salesRepository.getNextInvoiceNumber(willBeGst);
        }
      }

      salesRepository.update(id, {
        invoice_number: updatedInvoiceNumber,
        customer_id: validated.customer_id,
        invoice_date: validated.invoice_date,
        discount_amount: validated.discount_amount,
        gst_rate: validated.gst_rate,
        gold_rate_cut_weight: validated.gold_rate_cut_weight,
        gold_rate_cut_rate: validated.gold_rate_cut_rate,
        gold_rate_cut_amount: validated.gold_rate_cut_amount,
        silver_rate_cut_weight: validated.silver_rate_cut_weight,
        silver_rate_cut_rate: validated.silver_rate_cut_rate,
        silver_rate_cut_amount: validated.silver_rate_cut_amount,
        rate_cut_adjustment: validated.rate_cut_adjustment,
        notes: validated.notes,
      });

      if (validated.items !== undefined) {
        const existingItems = salesRepository.getItemsByInvoiceId(id);
        for (const it of existingItems) {
          salesRepository.deleteItem(it.id);
        }
        for (const itemInput of validated.items) {
          let stockItemId = itemInput.stock_item_id || null;
          if (!stockItemId && itemInput.tag_no) {
            const stock = stockRepository.findByTag(itemInput.tag_no);
            if (stock && stock.status === StockStatus.IN_STOCK) {
              stockItemId = stock.id;
            } else {
              stockItemId = null;
            }
          }

          const calc = calculateSalesItem({
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            tunch_percent: itemInput.tunch_percent,
            rate_per_gram: itemInput.rate_per_gram,
            wastage_percent: itemInput.wastage_percent,
            badla_percent: itemInput.badla_percent,
            making_charge: itemInput.making_charge,
          });

          salesRepository.createItem({
            sales_invoice_id: id,
            stock_item_id: stockItemId,
            tag_no: itemInput.tag_no,
            item_name: itemInput.item_name,
            metal_id: itemInput.metal_id,
            purity_id: itemInput.purity_id,
            gross_weight: itemInput.gross_weight,
            less_weight: itemInput.less_weight,
            net_weight: calc.net_weight,
            tunch_percent: itemInput.tunch_percent,
            fine_weight: calc.fine_weight,
            wastage_percent: itemInput.wastage_percent ?? 0,
            badla_percent: itemInput.badla_percent ?? 0,
            wastage_weight: calc.wastage_weight,
            wastage_amount: calc.wastage_amount,
            rate_per_gram: itemInput.rate_per_gram,
            metal_value: calc.metal_value,
            making_charge: itemInput.making_charge,
            making_rate: itemInput.making_rate ?? 0,
            making_charge_type: itemInput.making_charge_type || 'PER_GRAM',
            pieces: itemInput.pieces ?? 1,
            item_amount: calc.item_amount,
            huid: itemInput.huid,
            notes: itemInput.notes,
          });
        }
      }

      // Sync exchange_items on draft update
      if (validated.exchange_items !== undefined) {
        const existingExchange = exchangeRepository.findByInvoiceId(id);

        if (validated.exchange_items.length === 0) {
          if (existingExchange && existingExchange.status === 'DRAFT') {
            db.prepare('DELETE FROM exchange_items WHERE exchange_transaction_id = ?').run(existingExchange.id);
            db.prepare('DELETE FROM exchange_transactions WHERE id = ?').run(existingExchange.id);
          }
          salesRepository.update(id, { exchange_amount: 0 });
        } else {
          let exchangeId: string;
          if (existingExchange && existingExchange.status === 'DRAFT') {
            exchangeId = existingExchange.id;
            exchangeRepository.update(exchangeId, {
              customer_id: effectiveCustomerId,
              exchange_date: validated.invoice_date || existing.invoice_date,
            });
            db.prepare('DELETE FROM exchange_items WHERE exchange_transaction_id = ?').run(exchangeId);
          } else {
            const exchange_number = exchangeRepository.getNextExchangeNumber();
            const createdEx = exchangeRepository.create({
              exchange_number,
              customer_id: effectiveCustomerId,
              sales_invoice_id: id,
              exchange_date: validated.invoice_date || existing.invoice_date,
              status: 'DRAFT',
              notes: `Linked to Invoice ${existing.invoice_number}`,
              created_by: userId || null,
            });
            exchangeId = createdEx.id;
          }

          for (const exInput of validated.exchange_items) {
            const metal = metalRepository.getMetalById(exInput.metal_id);
            const metalCode = metal ? metal.code : 'G';
            const tag_no = exInput.tag_no && exInput.tag_no.trim()
              ? exInput.tag_no.trim().toUpperCase()
              : exchangeRepository.getNextExchangeTag(metalCode);
            const productId = this.resolveScrapProductId(metalCode, exInput.product_id);

            const calc = calculateExchangeItem({
              gross_weight: exInput.gross_weight,
              less_weight: exInput.less_weight,
              tunch_percent: exInput.tunch_percent,
              badla_percent: exInput.badla_percent,
              wastage_percent: exInput.wastage_percent,
              making_charge_type: exInput.making_charge_type,
              making_rate: exInput.making_rate,
              pieces: exInput.pieces,
              exchange_rate: exInput.exchange_rate ?? 0,
              deduction_percent: exInput.deduction_percent,
              deduction_amount: exInput.deduction_amount,
            });

            exchangeRepository.createItem({
              exchange_transaction_id: exchangeId,
              source_type: exInput.source_type,
              metal_id: exInput.metal_id,
              purity_id: exInput.purity_id,
              product_id: productId,
              item_name: exInput.item_name,
              tag_no,
              gross_weight: exInput.gross_weight,
              less_weight: exInput.less_weight,
              net_weight: calc.net_weight,
              tunch_percent: exInput.tunch_percent,
              fine_weight: calc.billable_weight ?? calc.fine_weight,
              badla_percent: exInput.badla_percent ?? 0,
              wastage_percent: exInput.wastage_percent ?? 0,
              making_rate: exInput.making_rate ?? 0,
              making_charge_type: exInput.making_charge_type || 'PERCENTAGE',
              pieces: exInput.pieces ?? 1,
              exchange_rate: exInput.exchange_rate ?? 0,
              metal_value: calc.metal_value,
              deduction_percent: calc.deduction_percent,
              deduction_amount: calc.deduction_amount,
              exchange_value: calc.exchange_value,
              notes: exInput.notes,
            });
          }

          const exDetails = exchangeRepository.findById(exchangeId)!;
          const totalExVal = exDetails.items.reduce((sum, it) => sum + it.exchange_value, 0);
          exchangeRepository.updateTotals(exchangeId, {
            total_gross_weight: exDetails.items.reduce((sum, it) => sum + it.gross_weight, 0),
            total_net_weight: exDetails.items.reduce((sum, it) => sum + it.net_weight, 0),
            total_fine_weight: exDetails.items.reduce((sum, it) => sum + it.fine_weight, 0),
            total_metal_value: exDetails.items.reduce((sum, it) => sum + it.metal_value, 0),
            total_deduction_amount: exDetails.items.reduce((sum, it) => sum + it.deduction_amount, 0),
            total_exchange_value: totalExVal,
          });
          salesRepository.update(id, { exchange_amount: totalExVal });
        }
      }

      if (validated.payments !== undefined) {
        const existingPayments = salesRepository.getPaymentsByInvoiceId(id);
        for (const it of existingPayments) {
          salesRepository.deletePayment(it.id);
        }
        for (const paymentInput of validated.payments) {
          if (paymentInput.amount > 0 || (paymentInput.metal_weight !== undefined && paymentInput.metal_weight > 0)) {
            let paymentNotes = paymentInput.notes ? paymentInput.notes.trim() : null;
            if (['GOLD', 'SILVER'].includes(paymentInput.payment_mode) && paymentInput.metal_weight) {
              const metalDesc = `${paymentInput.payment_mode === 'GOLD' ? 'Gold' : 'Silver'} Payment: ${paymentInput.metal_weight}g${paymentInput.metal_rate ? ` @ ₹${paymentInput.metal_rate}/g` : ' (Metal-to-Metal)'}`;
              if (!paymentNotes || !paymentNotes.includes('Payment:')) {
                paymentNotes = paymentNotes ? `${paymentNotes} (${metalDesc})` : metalDesc;
              }
            }

            salesRepository.createPayment({
              sales_invoice_id: id,
              payment_mode: paymentInput.payment_mode,
              amount: paymentInput.amount,
              metal_weight: paymentInput.metal_weight || null,
              metal_rate: paymentInput.metal_rate || null,
              reference_number: paymentInput.reference_number || null,
              notes: paymentNotes,
              payer_type: paymentInput.payer_type || 'CUSTOMER',
              payer_name: paymentInput.payer_name || (!paymentInput.payer_type || paymentInput.payer_type === 'CUSTOMER' || paymentInput.payer_type === 'SELF' ? customer.name : null),
              payer_bank: paymentInput.payer_bank || null,
              received_in: paymentInput.received_in || null,
              payer_party_id: paymentInput.payer_party_id || null,
            });
          }
        }
      }

      this.recalculateInvoiceTotals(id);
    });

    auditRepository.log({
      user_id: userId,
      action: 'SALE_UPDATED',
      entity_type: 'SALES_INVOICE',
      entity_id: id,
      metadata: { invoice_number: existing.invoice_number },
    });

    return this.getInvoiceDetails(id);
  }

  /**
   * FINALIZES a retail sale with exchange in ONE ATOMIC TRANSACTION:
   * (Satisfies Section 19, 20, 26, 29, 40)
   * 1. Validates invoice is DRAFT and has items or exchange items
   * 2. Verifies stock availability for all sold items
   * 3. Inwards all exchange items as stock_items (status = IN_STOCK, acquisition_type = EXCHANGE)
   * 4. Logs EXCHANGE_IN movements
   * 5. Outwards all sold items: marks stock_items status = SOLD
   * 6. Logs SALE_OUT movements
   * 7. Finalizes linked exchange transaction
   * 8. Finalizes sales invoice
   * 9. Completely rolls back if any step fails
   */
  finalizeSale(id: string, userId?: string): CombinedSalesInvoiceDetails {
    const invoice = salesRepository.findById(id);
    if (!invoice) throw new NotFoundError('Sales invoice not found');

    if (invoice.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot finalize sales invoice with status '${invoice.status}'. Only DRAFT invoices can be finalized.`);
    }

    const linkedExchange = exchangeRepository.findByInvoiceId(id);

    const hasRateCut =
      (Math.abs(Number(invoice.gold_rate_cut_weight || 0)) > 0.0005 && Number(invoice.gold_rate_cut_rate || 0) > 0) ||
      (Math.abs(Number(invoice.silver_rate_cut_weight || 0)) > 0.0005 && Number(invoice.silver_rate_cut_rate || 0) > 0) ||
      Math.abs(Number(invoice.rate_cut_adjustment || 0)) > 0.005;
    const hasPayments = (invoice.payments || []).some(
      (p) => Math.abs(Number(p.amount || 0)) > 0.005 || Math.abs(Number(p.metal_weight || 0)) > 0.0005
    );

    if (
      invoice.items.length === 0 &&
      (!linkedExchange || linkedExchange.items.length === 0) &&
      !hasRateCut &&
      !hasPayments
    ) {
      throw new BadRequestError(
        'Invoice contains no sale items, exchange items, bhav cut, or payments to finalize.'
      );
    }

    // ONE ATOMIC TRANSACTION OWNER
    const finalized = withTransaction(() => {
      // 1. Check stock availability for sale items
      for (const item of invoice.items) {
        if (item.stock_item_id) {
          const stock = stockRepository.findById(item.stock_item_id);
          if (!stock) {
            throw new NotFoundError(`Stock item for tag '${item.tag_no}' not found in inventory`);
          }
          if (stock.status !== StockStatus.IN_STOCK) {
            throw new BadRequestError(
              `Stock item '${item.tag_no}' is not available for sale (Current status: ${stock.status})`
            );
          }
        }
      }

      // 2. If exchange items exist, inward them as stock and log EXCHANGE_IN
      if (linkedExchange && linkedExchange.status === 'DRAFT') {
        // Pre-flight check tag uniqueness
        for (const exItem of linkedExchange.items) {
          const existing = stockRepository.findByTag(exItem.tag_no);
          if (existing) {
            throw new ConflictError(`Exchange tag '${exItem.tag_no}' already exists in inventory`);
          }
        }

        // Create inward stock items
        for (const exItem of linkedExchange.items) {
          const metal = metalRepository.getMetalById(exItem.metal_id);
          const metalCode = metal ? metal.code : 'G';
          const productId = this.resolveScrapProductId(metalCode, exItem.product_id);

          const stock = stockRepository.create({
            tag_no: exItem.tag_no,
            product_id: productId,
            metal_id: exItem.metal_id,
            purity_id: exItem.purity_id,
            gross_weight: exItem.gross_weight,
            less_weight: exItem.less_weight,
            net_weight: exItem.net_weight,
            tunch_percent: exItem.tunch_percent,
            fine_weight: exItem.fine_weight,
            rate_per_gram: exItem.exchange_rate,
            metal_value: exItem.exchange_value,
            current_value: exItem.exchange_value,
            acquisition_type: 'EXCHANGE',
            acquisition_reference: invoice.invoice_number,
            status: StockStatus.IN_STOCK,
            notes: `Old metal exchange linked to invoice ${invoice.invoice_number}`,
          });

          exchangeRepository.updateItemStockId(exItem.id, stock.id);

          stockMovementRepository.create({
            stock_item_id: stock.id,
            movement_type: MovementType.EXCHANGE_IN,
            reference_type: 'SALES_INVOICE',
            reference_id: invoice.id,
            from_status: null,
            to_status: StockStatus.IN_STOCK,
            quantity: 1,
            gross_weight: exItem.gross_weight,
            net_weight: exItem.net_weight,
            fine_weight: exItem.fine_weight,
            notes: `Inward old metal exchange on sale invoice ${invoice.invoice_number}`,
            created_by: userId || null,
          });
        }

        // Finalize exchange transaction
        exchangeRepository.updateStatus(linkedExchange.id, 'FINALIZED');
      }

      // 3. Outward sale items: mark status = SOLD and log SALE_OUT
      for (const item of invoice.items) {
        let stockId = item.stock_item_id;
        if (!stockId && item.tag_no) {
          const existing = stockRepository.findByTag(item.tag_no);
          if (existing) {
            stockId = existing.id;
            salesRepository.updateItemStockId(item.id, stockId);
          }
        }

        if (stockId) {
          const currentStock = stockRepository.findById(stockId);
          if (currentStock && currentStock.status !== StockStatus.SOLD) {
            const db = getDb();
            const remainingNet = toDecimal(currentStock.net_weight).minus(toDecimal(item.net_weight)).toDecimalPlaces(3).toNumber();

            if (remainingNet > 0.005) {
              // Partial weight sale (e.g. selling 50g from a 100g bullion bar) -> deduct sold weight and keep remaining IN_STOCK
              const remainingGross = Math.max(remainingNet, toDecimal(currentStock.gross_weight).minus(toDecimal(item.gross_weight)).toDecimalPlaces(3).toNumber());
              const remainingFine = Math.max(0, toDecimal(currentStock.fine_weight).minus(toDecimal(item.fine_weight)).toDecimalPlaces(4).toNumber());
              const remainingVal = currentStock.rate_per_gram > 0
                ? roundCurrency(toDecimal(remainingFine).times(toDecimal(currentStock.rate_per_gram)))
                : Math.max(0, roundCurrency(toDecimal(currentStock.metal_value).minus(toDecimal(item.metal_value))));

              db.prepare(
                `UPDATE stock_items
                 SET gross_weight = ?, net_weight = ?, fine_weight = ?, metal_value = ?, current_value = ?, updated_at = datetime('now')
                 WHERE id = ?`
              ).run(remainingGross, remainingNet, remainingFine, remainingVal, remainingVal, stockId);

              stockMovementRepository.create({
                stock_item_id: stockId,
                movement_type: MovementType.SALE_OUT,
                reference_type: 'SALES_INVOICE',
                reference_id: invoice.id,
                from_status: currentStock.status,
                to_status: StockStatus.IN_STOCK,
                quantity: 1,
                gross_weight: item.gross_weight,
                net_weight: item.net_weight,
                fine_weight: item.fine_weight,
                notes: `Partial sale (${item.net_weight}g sold, ${remainingNet}g remaining) on invoice ${invoice.invoice_number} to ${invoice.customer_name || 'customer'}`,
                created_by: userId || null,
              });
            } else {
              stockRepository.updateStatus(stockId, StockStatus.SOLD);
              stockMovementRepository.create({
                stock_item_id: stockId,
                movement_type: MovementType.SALE_OUT,
                reference_type: 'SALES_INVOICE',
                reference_id: invoice.id,
                from_status: currentStock.status,
                to_status: StockStatus.SOLD,
                quantity: 1,
                gross_weight: item.gross_weight,
                net_weight: item.net_weight,
                fine_weight: item.fine_weight,
                notes: `Sold on invoice ${invoice.invoice_number} to ${invoice.customer_name || 'customer'}`,
                created_by: userId || null,
              });
            }
          }
        } else {
          // If no pre-existing stock item was inwarded, record outward negative stock item and movement
          const fallbackProductId = this.resolveProductIdForSaleItem(item);
          const newStock = stockRepository.create({
            tag_no: item.tag_no || `SALE-${invoice.invoice_number}-${Date.now().toString().slice(-4)}`,
            product_id: fallbackProductId,
            metal_id: item.metal_id,
            purity_id: item.purity_id,
            gross_weight: item.gross_weight,
            less_weight: item.less_weight,
            net_weight: item.net_weight,
            tunch_percent: item.tunch_percent,
            fine_weight: item.fine_weight,
            wastage_percent: item.wastage_percent,
            making_charge: item.making_charge,
            rate_per_gram: item.rate_per_gram,
            metal_value: item.metal_value,
            current_value: item.metal_value,
            acquisition_type: 'NEGATIVE_STOCK',
            acquisition_reference: invoice.invoice_number,
            status: StockStatus.SOLD,
            huid: item.huid || null,
            notes: `Negative stock counter sale on invoice ${invoice.invoice_number} to ${invoice.customer_name || 'customer'}`,
          });

          salesRepository.updateItemStockId(item.id, newStock.id);

          stockMovementRepository.create({
            stock_item_id: newStock.id,
            movement_type: MovementType.SALE_OUT,
            reference_type: 'SALES_INVOICE',
            reference_id: invoice.id,
            from_status: StockStatus.IN_STOCK,
            to_status: StockStatus.SOLD,
            quantity: -1,
            gross_weight: item.gross_weight,
            net_weight: item.net_weight,
            fine_weight: item.fine_weight,
            notes: `Tally-style negative stock outward on invoice ${invoice.invoice_number}`,
            created_by: userId || null,
          });
        }
      }

      // 4. Recalculate totals and mark invoice FINALIZED
      this.recalculateInvoiceTotals(invoice.id);
      salesRepository.updateStatus(invoice.id, 'FINALIZED');

      const updated = this.getInvoiceDetails(invoice.id);

      // 5. Part 8 Finance Integration: Post to Central Ledger & Payments
      if (updated.grand_total > 0) {
        // Customer is debited for invoice total (increases customer receivable)
        financeRepository.createLedgerEntry({
          party_type: PartyType.CUSTOMER,
          party_id: updated.customer_id,
          entry_type: EntryType.SALE,
          debit_credit: DebitCredit.DEBIT,
          amount: updated.grand_total,
          reference_type: 'SALES_INVOICE',
          reference_id: updated.id,
          reference_number: updated.invoice_number,
          description: `Sale Invoice ${updated.invoice_number}`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Customer is credited for old metal exchange inward purchase (reduces receivable or creates payable to customer)
      if (updated.exchange_amount > 0) {
        financeRepository.createLedgerEntry({
          party_type: PartyType.CUSTOMER,
          party_id: updated.customer_id,
          entry_type: EntryType.PURCHASE,
          debit_credit: DebitCredit.CREDIT,
          amount: updated.exchange_amount,
          reference_type: 'SALES_INVOICE',
          reference_id: updated.id,
          reference_number: updated.invoice_number,
          description: `Old Metal Exchange Inward Purchase on Invoice ${updated.invoice_number}`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Post independent Metal Difference Rate-Cut adjustment to Customer Ledger so Khata matches exact Net Payable
      const rateCutAdj = Number(updated.rate_cut_adjustment || 0);
      if (Math.abs(rateCutAdj) > 0.005) {
        financeRepository.createLedgerEntry({
          party_type: PartyType.CUSTOMER,
          party_id: updated.customer_id,
          entry_type: EntryType.ADJUSTMENT,
          debit_credit: rateCutAdj > 0 ? DebitCredit.DEBIT : DebitCredit.CREDIT,
          amount: Math.abs(rateCutAdj),
          reference_type: 'SALES_INVOICE',
          reference_id: updated.id,
          reference_number: updated.invoice_number,
          description: `Metal Diff Rate-Cut Adjustment on Invoice ${updated.invoice_number}`,
          payment_method: null,
          created_by: userId || null,
        });
      }

      // Record payments + auto-inward any GOLD/SILVER Metal-to-Metal received into physical stock
      if (updated.payments && updated.payments.length > 0) {
        const db = getDb();
        let metalPayIdx = 0;
        const isCustomerRefundPayout = Number(updated.net_payable || 0) < 0;

        // Also detect per-metal Excess Exchange (Wholesale Fine-to-Fine where Exchange Fine > Sale Fine)
        const saleFineByMode = new Map<string, number>();
        for (const it of updated.items || []) {
          const mKey = (it.metal_code || it.metal_name || '').toUpperCase().includes('SILVER') ? 'SILVER' : 'GOLD';
          const effFine = Number(it.billable_weight ?? it.fine_weight ?? 0);
          saleFineByMode.set(mKey, (saleFineByMode.get(mKey) || 0) + effFine);
        }
        const exchFineByMode = new Map<string, number>();
        for (const exIt of updated.exchange?.items || []) {
          const mKey = (exIt.metal_code || exIt.metal_name || '').toUpperCase().includes('SILVER') ? 'SILVER' : 'GOLD';
          exchFineByMode.set(mKey, (exchFineByMode.get(mKey) || 0) + Number(exIt.fine_weight || 0));
        }

        for (const pay of updated.payments) {
          const modeUpper = (pay.payment_mode || '').toUpperCase();
          const payMetalWt = Number(pay.metal_weight || 0);
          const isMetalReturnPayout =
            isCustomerRefundPayout ||
            ((modeUpper === 'GOLD' || modeUpper === 'SILVER') &&
              (exchFineByMode.get(modeUpper) || 0) > (saleFineByMode.get(modeUpper) || 0) + 0.0005);

          // Metal-to-Metal Inward: only inward into store stock when customer is PAYING metal to shop (not when shop returns excess exchange metal)
          if (!isMetalReturnPayout && (modeUpper === 'GOLD' || modeUpper === 'SILVER') && payMetalWt > 0) {
            metalPayIdx += 1;
            const targetMetal = db
              .prepare(
                `SELECT id, code, name FROM metals
                 WHERE UPPER(code) = ? OR UPPER(name) LIKE ?
                 LIMIT 1`
              )
              .get(modeUpper, `%${modeUpper}%`) as { id: string; code: string; name: string } | undefined;

            if (targetMetal) {
              const purePurity = db
                .prepare(
                  `SELECT id, code, tunch_percent FROM metal_purities
                   WHERE metal_id = ?
                   ORDER BY CASE
                     WHEN UPPER(code) IN ('24K', '999', 'FINE') OR tunch_percent >= 99 THEN 0
                     ELSE 1
                   END, tunch_percent DESC
                   LIMIT 1`
                )
                .get(targetMetal.id) as { id: string; code: string; tunch_percent: number } | undefined;

              if (purePurity) {
                const productId = this.resolveScrapProductId(targetMetal.code, null);
                const m2mTag = `M2M-${targetMetal.code.slice(0, 1)}-${updated.invoice_number.replace(/[^A-Z0-9]/gi, '').slice(-6)}-${metalPayIdx}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
                const payRate = Number(pay.metal_rate || 0);
                const metalStock = stockRepository.create({
                  tag_no: m2mTag,
                  product_id: productId,
                  metal_id: targetMetal.id,
                  purity_id: purePurity.id,
                  gross_weight: payMetalWt,
                  less_weight: 0,
                  net_weight: payMetalWt,
                  tunch_percent: 100,
                  fine_weight: payMetalWt,
                  rate_per_gram: payRate,
                  metal_value: Number(pay.amount || 0),
                  current_value: Number(pay.amount || 0),
                  acquisition_type: 'METAL_PAYMENT',
                  acquisition_reference: updated.invoice_number,
                  status: StockStatus.IN_STOCK,
                  notes: `Metal-to-Metal (${modeUpper}) received on invoice ${updated.invoice_number} from ${updated.customer_name || 'customer'}`,
                });

                stockMovementRepository.create({
                  stock_item_id: metalStock.id,
                  movement_type: MovementType.EXCHANGE_IN,
                  reference_type: 'SALES_INVOICE_METAL_PAYMENT',
                  reference_id: updated.id,
                  from_status: null,
                  to_status: StockStatus.IN_STOCK,
                  quantity: 1,
                  gross_weight: payMetalWt,
                  net_weight: payMetalWt,
                  fine_weight: payMetalWt,
                  notes: `Metal-to-Metal ${modeUpper} (${payMetalWt}g fine) inwarded on invoice ${updated.invoice_number}`,
                  created_by: userId || null,
                });
              }
            }
          }

          // Only post to monetary finance payments table when amount > 0 (avoids CHECK(amount > 0) rollback on pure Fine-to-Fine bills)
          if (Number(pay.amount || 0) <= 0) {
            continue;
          }

          let voucherNotes = pay.notes || '';
          const payerLabel = pay.payer_name && pay.payer_name !== updated.customer_name
            ? `Paid by: ${pay.payer_name}${pay.payer_bank ? ` (${pay.payer_bank})` : ''}`
            : '';
          const recvLabel = pay.received_in ? `Received in: ${pay.received_in}` : '';
          const parts = [payerLabel, recvLabel].filter(Boolean).join(' | ');
          if (parts) {
            voucherNotes = voucherNotes ? `${voucherNotes} [${parts}]` : parts;
          }

          const pmtRecord = financeRepository.createPayment({
            party_type: PartyType.CUSTOMER,
            party_id: updated.customer_id,
            payment_type: isCustomerRefundPayout ? PaymentType.PAYMENT : PaymentType.RECEIPT,
            payment_mode: pay.payment_mode as any,
            amount: pay.amount,
            reference_number: pay.reference_number || null,
            payment_date: updated.invoice_date,
            reference_type: 'SALES_INVOICE',
            reference_id: updated.id,
            payer_name: pay.payer_name || null,
            payer_bank: pay.payer_bank || null,
            received_in: pay.received_in || null,
            notes:
              voucherNotes ||
              (isCustomerRefundPayout
                ? `Excess exchange refund paid to customer on invoice ${updated.invoice_number}`
                : `Upfront tender on invoice ${updated.invoice_number}`),
            created_by: userId || null,
          });

          financeRepository.createLedgerEntry({
            party_type: PartyType.CUSTOMER,
            party_id: updated.customer_id,
            entry_type: isCustomerRefundPayout ? EntryType.REFUND : EntryType.SALE_PAYMENT,
            debit_credit: isCustomerRefundPayout ? DebitCredit.DEBIT : DebitCredit.CREDIT,
            amount: pay.amount,
            reference_type: 'SALES_INVOICE',
            reference_id: updated.id,
            reference_number: pmtRecord.payment_number,
            description: isCustomerRefundPayout
              ? `Exchange refund paid to customer (${pay.payment_mode}) - ${pmtRecord.payment_number}`
              : `Payment received (${pay.payment_mode}) - ${pmtRecord.payment_number}`,
            payment_method: pay.payment_mode as any,
            created_by: userId || null,
          });
        }
      }

      // 6. Dual Khata: Update Customer Metal Khata (party_metal_ledger_entries)
      //    - Wholesale Fine-to-Fine bills (all sale items have rate_per_gram === 0, with or without Bhav-Cut / Labour):
      //      6a) DEBIT sale fine weight,
      //      6b) CREDIT exchange return fine weight,
      //      6c) CREDIT/DEBIT manual metal tenders,
      //      6d) CREDIT/DEBIT gold_rate_cut_weight / silver_rate_cut_weight converted into ₹ Currency Baaki!
      //    - Retail currency bills: ONLY pure Metal-to-Metal tenders (amount === 0 && metal_weight > 0) touch Metal Khata (no double-counting with Money Khata!).
      {
        const db = getDb();
        const isZeroItemSettlement =
          (updated.items || []).length === 0 &&
          (!updated.exchange || (updated.exchange.items || []).length === 0);
        const isWholesaleItemsZeroRate =
          (updated.items || []).length > 0 &&
          (updated.items || []).every((it) => Number(it.rate_per_gram || 0) === 0);
        const isWholesaleExchangeOnlyZeroRate =
          (updated.items || []).length === 0 &&
          Boolean(updated.exchange && (updated.exchange.items || []).length > 0) &&
          Number(updated.exchange_amount || 0) === 0;
        const isFineToFineWholesale =
          isWholesaleItemsZeroRate ||
          isWholesaleExchangeOnlyZeroRate ||
          (!isZeroItemSettlement &&
            Number(updated.grand_total || 0) === 0 &&
            Number(updated.exchange_amount || 0) === 0 &&
            Number(updated.net_payable || 0) === 0);

        if (isFineToFineWholesale) {
          // 6a. DEBIT customer metal khata for fine metal sold
          for (const it of updated.items || []) {
            const effFine = Number(it.billable_weight ?? it.fine_weight ?? 0);
            if (effFine > 0 && it.metal_id) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.CUSTOMER,
                party_id: updated.customer_id,
                metal_id: it.metal_id,
                purity_id: it.purity_id || null,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: DebitCredit.DEBIT,
                weight: effFine,
                purity_percent: 100,
                fine_weight: effFine,
                reference_type: 'SALES_INVOICE',
                reference_id: updated.id,
                reference_number: updated.invoice_number,
                description: `Wholesale Sale (${it.item_name}) Fine Wt on ${updated.invoice_number}`,
                created_by: userId || null,
              });
            }
          }

          // 6b. CREDIT customer metal khata for old metal exchange received
          for (const exIt of updated.exchange?.items || []) {
            const exFine = Number(exIt.fine_weight || 0);
            if (exFine > 0 && exIt.metal_id) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.CUSTOMER,
                party_id: updated.customer_id,
                metal_id: exIt.metal_id,
                purity_id: exIt.purity_id || null,
                entry_type: MetalEntryType.EXCHANGE_INWARD,
                debit_credit: DebitCredit.CREDIT,
                weight: exFine,
                purity_percent: 100,
                fine_weight: exFine,
                reference_type: 'SALES_INVOICE',
                reference_id: updated.id,
                reference_number: updated.invoice_number,
                description: `Old Metal Exchange Return (${exIt.item_name}) Fine Wt on ${updated.invoice_number}`,
                created_by: userId || null,
              });
            }
          }
        }

        // 6d. Bhav-Cut (Unified Old Metal Khata + Current Bill Diff Settlement):
        //     - Wholesale Fine-to-Fine: 6a & 6b already posted (+SaleFine - ExchFine), so settle full goldCutWt / silverCutWt.
        //     - Retail Rate Mode / 0-Item Settlement: today's (SaleFine - ExchFine) is already in ₹ Money Khata,
        //       so settle only the prior-khata portion: (rateCutWt - (SaleFine - ExchFine))!
        {
          const isSilverTag = (name?: string | null, code?: string | null) =>
            `${code || ''} ${name || ''}`.toUpperCase().includes('SILVER');
          const isGoldTag = (name?: string | null, code?: string | null) => {
            const u = `${code || ''} ${name || ''}`.toUpperCase();
            return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
          };

          const gSaleFine = (updated.items || [])
            .filter((it) => isGoldTag(it.metal_name, (it as any).metal_code))
            .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
          const sSaleFine = (updated.items || [])
            .filter((it) => isSilverTag(it.metal_name, (it as any).metal_code))
            .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
          const gExchFine = (updated.exchange?.items || [])
            .filter((ex) => isGoldTag(ex.metal_name, (ex as any).metal_code))
            .reduce((s, ex) => s + Number(ex.fine_weight || 0), 0);
          const sExchFine = (updated.exchange?.items || [])
            .filter((ex) => isSilverTag(ex.metal_name, (ex as any).metal_code))
            .reduce((s, ex) => s + Number(ex.fine_weight || 0), 0);

          const rawGoldCutWt = Number(updated.gold_rate_cut_weight || 0);
          const goldCutRate = Number(updated.gold_rate_cut_rate || 0);
          const effectiveGoldKhataCut =
            goldCutRate > 0 && Math.abs(rawGoldCutWt) > 0.0005
              ? isFineToFineWholesale
                ? rawGoldCutWt
                : Number((rawGoldCutWt - (gSaleFine - gExchFine)).toFixed(4))
              : 0;

          if (Math.abs(effectiveGoldKhataCut) > 0.0005 && goldCutRate > 0) {
            const goldMetalRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'GOLD' OR UPPER(name) LIKE '%GOLD%' LIMIT 1`)
              .get() as { id: string } | undefined;
            if (goldMetalRow) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.CUSTOMER,
                party_id: updated.customer_id,
                metal_id: goldMetalRow.id,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: effectiveGoldKhataCut > 0 ? DebitCredit.CREDIT : DebitCredit.DEBIT,
                weight: Math.abs(effectiveGoldKhataCut),
                purity_percent: 100,
                fine_weight: Math.abs(effectiveGoldKhataCut),
                valuation_rate: goldCutRate,
                valuation_amount: Math.abs(Number((effectiveGoldKhataCut * goldCutRate).toFixed(2))),
                reference_type: 'SALES_INVOICE',
                reference_id: updated.id,
                reference_number: updated.invoice_number,
                description: `Gold Bhav-Cut (${Math.abs(effectiveGoldKhataCut)}g @ ₹${goldCutRate}/g → Currency Baaki) on ${updated.invoice_number}`,
                created_by: userId || null,
              });
            }
          }

          const rawSilverCutWt = Number(updated.silver_rate_cut_weight || 0);
          const silverCutRate = Number(updated.silver_rate_cut_rate || 0);
          const effectiveSilverKhataCut =
            silverCutRate > 0 && Math.abs(rawSilverCutWt) > 0.0005
              ? isFineToFineWholesale
                ? rawSilverCutWt
                : Number((rawSilverCutWt - (sSaleFine - sExchFine)).toFixed(4))
              : 0;

          if (Math.abs(effectiveSilverKhataCut) > 0.0005 && silverCutRate > 0) {
            const silverMetalRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'SILVER' OR UPPER(name) LIKE '%SILVER%' LIMIT 1`)
              .get() as { id: string } | undefined;
            if (silverMetalRow) {
              financeRepository.createPartyMetalLedgerEntry({
                party_type: PartyType.CUSTOMER,
                party_id: updated.customer_id,
                metal_id: silverMetalRow.id,
                entry_type: MetalEntryType.SETTLEMENT,
                debit_credit: effectiveSilverKhataCut > 0 ? DebitCredit.CREDIT : DebitCredit.DEBIT,
                weight: Math.abs(effectiveSilverKhataCut),
                purity_percent: 100,
                fine_weight: Math.abs(effectiveSilverKhataCut),
                valuation_rate: silverCutRate,
                valuation_amount: Math.abs(Number((effectiveSilverKhataCut * silverCutRate).toFixed(2))),
                reference_type: 'SALES_INVOICE',
                reference_id: updated.id,
                reference_number: updated.invoice_number,
                description: `Silver Bhav-Cut (${Math.abs(effectiveSilverKhataCut)}g @ ₹${silverCutRate}/g → Currency Baaki) on ${updated.invoice_number}`,
                created_by: userId || null,
              });
            }
          }
        }

        // 6c. Metal-to-Metal Gold/Silver tenders (all tenders on Wholesale Fine-to-Fine, OR pure amount=0 metal tenders on Retail)
        if (updated.payments && updated.payments.length > 0) {
          const saleFineMap = new Map<string, number>();
          for (const it of updated.items || []) {
            const k = (it.metal_code || it.metal_name || '').toUpperCase().includes('SILVER') ? 'SILVER' : 'GOLD';
            saleFineMap.set(k, (saleFineMap.get(k) || 0) + Number(it.billable_weight ?? it.fine_weight ?? 0));
          }
          const exchFineMap = new Map<string, number>();
          for (const exIt of updated.exchange?.items || []) {
            const k = (exIt.metal_code || exIt.metal_name || '').toUpperCase().includes('SILVER') ? 'SILVER' : 'GOLD';
            exchFineMap.set(k, (exchFineMap.get(k) || 0) + Number(exIt.fine_weight || 0));
          }

          for (const pay of updated.payments) {
            const modeUpper = (pay.payment_mode || '').toUpperCase();
            if (modeUpper !== 'GOLD' && modeUpper !== 'SILVER') continue;
            const payMetalWt = Number(pay.metal_weight || 0);
            if (payMetalWt <= 0) continue;
            if (!isFineToFineWholesale && Number(pay.amount || 0) > 0) continue;

            const metalRow = db
              .prepare(`SELECT id FROM metals WHERE UPPER(code) = ? OR UPPER(name) LIKE ? LIMIT 1`)
              .get(modeUpper, `%${modeUpper}%`) as { id: string } | undefined;
            if (!metalRow) continue;

            const isMetalReturnToCustomer =
              Number(updated.net_payable || 0) < 0 ||
              (exchFineMap.get(modeUpper) || 0) > (saleFineMap.get(modeUpper) || 0) + 0.0005;

            financeRepository.createPartyMetalLedgerEntry({
              party_type: PartyType.CUSTOMER,
              party_id: updated.customer_id,
              metal_id: metalRow.id,
              entry_type: isMetalReturnToCustomer ? MetalEntryType.METAL_RETURN : MetalEntryType.METAL_PAYMENT,
              debit_credit: isMetalReturnToCustomer ? DebitCredit.DEBIT : DebitCredit.CREDIT,
              weight: payMetalWt,
              purity_percent: 100,
              fine_weight: payMetalWt,
              reference_type: 'SALES_INVOICE',
              reference_id: updated.id,
              reference_number: updated.invoice_number,
              description: isMetalReturnToCustomer
                ? `${modeUpper} Returned to Customer (Excess Exchange) on ${updated.invoice_number}`
                : `${modeUpper} Received (Metal-to-Metal) on ${updated.invoice_number}`,
              created_by: userId || null,
            });
          }
        }
      }

      return updated;
    });

    auditRepository.log({
      user_id: userId,
      action: 'SALE_FINALIZED',
      entity_type: 'SALES_INVOICE',
      entity_id: invoice.id,
      metadata: {
        invoice_number: invoice.invoice_number,
        customer: invoice.customer_name,
        grand_total: finalized.grand_total,
        exchange_amount: finalized.exchange_amount,
        net_payable: finalized.net_payable,
        item_count: invoice.items.length,
      },
    });

    if (linkedExchange) {
      auditRepository.log({
        user_id: userId,
        action: 'EXCHANGE_FINALIZED',
        entity_type: 'EXCHANGE_TRANSACTION',
        entity_id: linkedExchange.id,
        metadata: {
          exchange_number: linkedExchange.exchange_number,
          invoice_number: invoice.invoice_number,
          exchange_value: linkedExchange.total_exchange_value,
        },
      });
    }

    return this.getInvoiceDetails(invoice.id);
  }

  cancelDraft(id: string, userId?: string): CombinedSalesInvoiceDetails {
    const invoice = salesRepository.findById(id);
    if (!invoice) throw new NotFoundError('Sales invoice not found');

    if (invoice.status !== 'DRAFT') {
      throw new BadRequestError(`Cannot cancel sales invoice with status '${invoice.status}'. Only DRAFT can be cancelled.`);
    }

    salesRepository.updateStatus(id, 'CANCELLED');

    const linkedExchange = exchangeRepository.findByInvoiceId(id);
    if (linkedExchange && linkedExchange.status === 'DRAFT') {
      exchangeRepository.updateStatus(linkedExchange.id, 'CANCELLED');
    }

    auditRepository.log({
      user_id: userId,
      action: 'SALE_CANCELLED',
      entity_type: 'SALES_INVOICE',
      entity_id: id,
      metadata: { invoice_number: invoice.invoice_number },
    });

    return this.getInvoiceDetails(id);
  }

  getInvoiceDetails(id: string): CombinedSalesInvoiceDetails {
    const invoice = salesRepository.findById(id);
    if (!invoice) throw new NotFoundError(`Sales invoice with ID '${id}' not found`);

    const exchange = exchangeRepository.findByInvoiceId(id);
    const db = getDb();
    const customer = customerRepository.findById(invoice.customer_id);
    const liveCurrencyBal = Number(customer?.current_balance || 0);
    const liveGoldBal = Number(customer?.gold_balance_grams || 0);
    const liveSilverBal = Number(customer?.silver_balance_grams || 0);

    let previous_balance = liveCurrencyBal;
    let closing_balance = liveCurrencyBal;
    let previous_gold_balance = liveGoldBal;
    let closing_gold_balance = liveGoldBal;
    let previous_silver_balance = liveSilverBal;
    let closing_silver_balance = liveSilverBal;

    if (invoice.status === 'FINALIZED') {
      // Exact historical snapshot from immutable ledger_entries for this invoice
      const curRows = db
        .prepare(
          `SELECT balance_before, balance_after FROM ledger_entries
           WHERE party_type = 'CUSTOMER' AND party_id = ?
             AND reference_type = 'SALES_INVOICE' AND reference_id = ?
           ORDER BY created_at ASC, rowid ASC`
        )
        .all(invoice.customer_id, invoice.id) as Array<{ balance_before: number; balance_after: number }>;

      if (curRows.length > 0) {
        previous_balance = Number(curRows[0].balance_before || 0);
        closing_balance = Number(curRows[curRows.length - 1].balance_after || 0);
      } else {
        const priorCur = db
          .prepare(
            `SELECT balance_after FROM ledger_entries
             WHERE party_type = 'CUSTOMER' AND party_id = ? AND created_at <= ?
             ORDER BY created_at DESC, rowid DESC LIMIT 1`
          )
          .get(invoice.customer_id, invoice.updated_at) as { balance_after: number } | undefined;
        if (priorCur) {
          previous_balance = Number(priorCur.balance_after || 0);
          closing_balance = previous_balance;
        } else {
          const nextCur = db
            .prepare(
              `SELECT balance_before FROM ledger_entries
               WHERE party_type = 'CUSTOMER' AND party_id = ? AND created_at > ?
               ORDER BY created_at ASC, rowid ASC LIMIT 1`
            )
            .get(invoice.customer_id, invoice.updated_at) as { balance_before: number } | undefined;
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
             WHERE party_type = 'CUSTOMER' AND party_id = ? AND metal_id = ?
               AND reference_type = 'SALES_INVOICE' AND reference_id = ?
             ORDER BY created_at ASC, rowid ASC`
          )
          .all(invoice.customer_id, metalId, invoice.id) as Array<{ balance_before: number; balance_after: number }>;
        if (mRows.length > 0) {
          return {
            prev: Number(mRows[0].balance_before || 0),
            close: Number(mRows[mRows.length - 1].balance_after || 0),
          };
        }
        const priorM = db
          .prepare(
            `SELECT balance_after FROM party_metal_ledger_entries
             WHERE party_type = 'CUSTOMER' AND party_id = ? AND metal_id = ? AND created_at <= ?
             ORDER BY created_at DESC, rowid DESC LIMIT 1`
          )
          .get(invoice.customer_id, metalId, invoice.updated_at) as { balance_after: number } | undefined;
        if (priorM) {
          const v = Number(priorM.balance_after || 0);
          return { prev: v, close: v };
        }
        const nextM = db
          .prepare(
            `SELECT balance_before FROM party_metal_ledger_entries
             WHERE party_type = 'CUSTOMER' AND party_id = ? AND metal_id = ? AND created_at > ?
             ORDER BY created_at ASC, rowid ASC LIMIT 1`
          )
          .get(invoice.customer_id, metalId, invoice.updated_at) as { balance_before: number } | undefined;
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
        const gSnap = resolveHistoricalMetal(goldMetal.id, liveGoldBal);
        previous_gold_balance = gSnap.prev;
        closing_gold_balance = gSnap.close;
      }

      const silverMetal = db
        .prepare(`SELECT id FROM metals WHERE UPPER(code) = 'SILVER' OR UPPER(name) LIKE '%SILVER%' LIMIT 1`)
        .get() as { id: string } | undefined;
      if (silverMetal) {
        const sSnap = resolveHistoricalMetal(silverMetal.id, liveSilverBal);
        previous_silver_balance = sSnap.prev;
        closing_silver_balance = sSnap.close;
      }
    } else if (invoice.status === 'DRAFT') {
      // Preview closing balance if this DRAFT were finalized now
      const netPay = Number(invoice.net_payable ?? invoice.grand_total ?? 0);
      const paidAmt = Number(invoice.amount_paid || 0);
      const billCurrencyDelta = netPay < 0 ? netPay + paidAmt : netPay - paidAmt;
      closing_balance = Number((previous_balance + billCurrencyDelta).toFixed(2));

      const isZeroItemDraft =
        (invoice.items || []).length === 0 &&
        (!exchange || (exchange.items || []).length === 0);
      const isWholesaleZeroRate =
        ((invoice.items || []).length > 0 &&
          (invoice.items || []).every((it) => Number(it.rate_per_gram || 0) === 0)) ||
        ((invoice.items || []).length === 0 &&
          Boolean(exchange && (exchange.items || []).length > 0) &&
          Number(invoice.exchange_amount || 0) === 0);
      const gSale = (invoice.items || [])
        .filter((it) => {
          const u = (it.metal_name || '').toUpperCase();
          return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
        })
        .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
      const sSale = (invoice.items || [])
        .filter((it) => (it.metal_name || '').toUpperCase().includes('SILVER'))
        .reduce((s, it) => s + Number(it.billable_weight ?? it.fine_weight ?? 0), 0);
      const gEx = (exchange?.items || [])
        .filter((ex) => {
          const u = (ex.metal_name || '').toUpperCase();
          return !u.includes('SILVER') && !u.includes('DIAMOND') && !u.includes('PLATINUM');
        })
        .reduce((s, ex) => s + Number(ex.fine_weight || 0), 0);
      const sEx = (exchange?.items || [])
        .filter((ex) => (ex.metal_name || '').toUpperCase().includes('SILVER'))
        .reduce((s, ex) => s + Number(ex.fine_weight || 0), 0);
      const hasGoldCut = Number(invoice.gold_rate_cut_rate || 0) > 0 && Math.abs(Number(invoice.gold_rate_cut_weight || 0)) > 0.0005;
      const hasSilverCut = Number(invoice.silver_rate_cut_rate || 0) > 0 && Math.abs(Number(invoice.silver_rate_cut_weight || 0)) > 0.0005;
      const gCut = hasGoldCut ? Number(invoice.gold_rate_cut_weight || 0) : 0;
      const sCut = hasSilverCut ? Number(invoice.silver_rate_cut_weight || 0) : 0;

      if (isWholesaleZeroRate || isZeroItemDraft) {
        const gPay = (invoice.payments || [])
          .filter((p) => p.payment_mode === 'GOLD' && (isWholesaleZeroRate || Number(p.amount || 0) === 0))
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const sPay = (invoice.payments || [])
          .filter((p) => p.payment_mode === 'SILVER' && (isWholesaleZeroRate || Number(p.amount || 0) === 0))
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);

        closing_gold_balance = Number((previous_gold_balance + gSale - gEx - gPay - gCut).toFixed(4));
        closing_silver_balance = Number((previous_silver_balance + sSale - sEx - sPay - sCut).toFixed(4));
      } else {
        const gPurePay = (invoice.payments || [])
          .filter((p) => p.payment_mode === 'GOLD' && Number(p.amount || 0) === 0)
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const sPurePay = (invoice.payments || [])
          .filter((p) => p.payment_mode === 'SILVER' && Number(p.amount || 0) === 0)
          .reduce((s, p) => s + Number(p.metal_weight || 0), 0);
        const gOldSettled = hasGoldCut ? gCut - (gSale - gEx) : 0;
        const sOldSettled = hasSilverCut ? sCut - (sSale - sEx) : 0;
        closing_gold_balance = Number((previous_gold_balance - gPurePay - gOldSettled).toFixed(4));
        closing_silver_balance = Number((previous_silver_balance - sPurePay - sOldSettled).toFixed(4));
      }
    }

    return {
      ...invoice,
      exchange,
      previous_balance,
      closing_balance,
      previous_gold_balance,
      closing_gold_balance,
      previous_silver_balance,
      closing_silver_balance,
    };
  }

  listInvoices(params: SalesQueryParams): PaginatedResult<SalesInvoiceRecord> {
    return salesRepository.find(params);
  }

  getCustomerInvoices(customerId: string): SalesInvoiceRecord[] {
    const customer = customerRepository.findById(customerId);
    if (!customer) throw new NotFoundError(`Customer with ID '${customerId}' not found`);
    return salesRepository.find({ customer_id: customerId, pageSize: 100 }).items;
  }

  /**
   * Recalculates authoritative aggregate totals from items, exchange deduction, and payments
   */
  private recalculateInvoiceTotals(invoiceId: string): void {
    const invoice = salesRepository.findSummaryById(invoiceId);
    if (!invoice) return;

    const items = salesRepository.getItemsByInvoiceId(invoiceId);
    const payments = salesRepository.getPaymentsByInvoiceId(invoiceId);

    // Get linked exchange total if any
    const linkedExchange = exchangeRepository.findByInvoiceId(invoiceId);
    const exchangeAmount = linkedExchange ? linkedExchange.total_exchange_value : invoice.exchange_amount || 0;

    const totals = calculateSalesTotals({
      items,
      discount_amount: invoice.discount_amount,
      gst_rate: invoice.gst_rate,
      exchange_amount: exchangeAmount,
      rate_cut_adjustment: invoice.rate_cut_adjustment || 0,
      payments,
    });

    salesRepository.updateTotals(invoiceId, totals);
  }
}

export const salesService = new SalesService();
