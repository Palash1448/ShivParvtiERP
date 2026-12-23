import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { DatePreset, Invoice, Order, PaymentStatus } from '../types/erp';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

/** Format ISO or YYYY-MM-DD into Indian DD/MM/YYYY in Asia/Kolkata timezone */
export function formatIndianDate(input?: string | Date | null): string {
  if (!input) return '—';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatIndianDateTime(input?: string | Date | null): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/** Current YYYY-MM-DD in Asia/Kolkata */
export function todayIST(offsetDays = 0): string {
  const now = new Date();
  // Convert to IST parts safely via sv-SE locale which outputs YYYY-MM-DD
  const istMs = now.getTime() + offsetDays * 86_400_000;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(istMs));
}

export type NumInput = number | '';

export function parseNumInput(val: string, min?: number): NumInput {
  if (val.trim() === '') return '';
  const num = Number(val);
  if (Number.isNaN(num)) return '';
  return min !== undefined ? Math.max(min, num) : num;
}

export function orderToInvoice(order: Order, invoicePrefix = 'INV'): Invoice {
  const invoiceNumber =
    order.invoiceNumber ||
    (order.orderNumber.startsWith('ORD')
      ? order.orderNumber.replace(/^ORD/, invoicePrefix)
      : `${invoicePrefix}-${order.orderNumber}`);

  return {
    id: order.id,
    invoiceNumber,
    orderId: order.id,
    orderNumber: order.orderNumber,
    branchId: order.branchId,
    branchName: order.branchName,
    customerId: order.customerId,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerCompany: order.customerCompany || '',
    customerAddress: order.customerAddress || '',
    productName: order.productName,
    serviceGroup: order.serviceGroup,
    items: order.items,
    quantity: order.quantity,
    unitPrice: order.unitPrice,
    subtotal: order.subtotal,
    discount: order.discount,
    gstRate: order.gstRate,
    gstAmount: order.gstAmount,
    totalAmount: order.totalAmount,
    paidAmount: order.paidAmount,
    remainingBalance: order.remainingBalance,
    paymentStatus: order.paymentStatus,
    issuedAt: order.orderDate,
    createdByName: order.createdByName,
  };
}

export function derivePaymentStatus(totalAmount: number, paidAmount: number): PaymentStatus {
  const total = Math.max(0, Math.round(totalAmount * 100) / 100);
  const paid = Math.max(0, Math.round(paidAmount * 100) / 100);
  if (total === 0 || paid >= total) return 'paid';
  if (paid > 0) return 'partially_paid';
  return 'unpaid';
}

export function calculateOrderTotals(params: {
  quantity: NumInput;
  unitPrice: NumInput;
  subtotalOverride?: number;
  discount: NumInput;
  gstRate: NumInput;
  advancePayment: NumInput;
}) {
  const quantity = Math.max(1, Number(params.quantity) || 1);
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const rawSubtotal =
    params.subtotalOverride !== undefined
      ? Math.max(0, Math.round(params.subtotalOverride * 100) / 100)
      : Math.round(quantity * unitPrice * 100) / 100;
  const discount = Math.min(rawSubtotal, Math.max(0, Number(params.discount) || 0));
  const taxable = Math.max(0, Math.round((rawSubtotal - discount) * 100) / 100);
  const gstRate = Math.max(0, Number(params.gstRate) || 0);
  const gstAmount = Math.round(((taxable * gstRate) / 100) * 100) / 100;
  const totalAmount = Math.round((taxable + gstAmount) * 100) / 100;
  const advancePayment = Math.min(totalAmount, Math.max(0, Number(params.advancePayment) || 0));
  const remainingBalance = Math.max(0, Math.round((totalAmount - advancePayment) * 100) / 100);
  const paymentStatus = derivePaymentStatus(totalAmount, advancePayment);

  return {
    subtotal: rawSubtotal,
    discount,
    gstRate,
    gstAmount,
    totalAmount,
    advancePayment,
    paidAmount: advancePayment,
    remainingBalance,
    paymentStatus,
  };
}

export function getDateRangeBounds(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string,
  referenceDate?: string
): { start: string; end: string } {
  const today = referenceDate || todayIST(0);
  const [y, m, d] = today.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));

  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  const addDays = (dt: Date, days: number) => {
    const copy = new Date(dt);
    copy.setUTCDate(copy.getUTCDate() + days);
    return copy;
  };

  switch (preset) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const yest = fmt(addDays(base, -1));
      return { start: yest, end: yest };
    }
    case 'last_7_days':
      return { start: fmt(addDays(base, -6)), end: today };
    case 'last_30_days':
      return { start: fmt(addDays(base, -29)), end: today };
    case 'this_month': {
      const first = new Date(Date.UTC(y, m - 1, 1));
      return { start: fmt(first), end: today };
    }
    case 'previous_month': {
      const first = new Date(Date.UTC(y, m - 2, 1));
      const last = new Date(Date.UTC(y, m - 1, 0));
      return { start: fmt(first), end: fmt(last) };
    }
    case 'custom':
      return {
        start: customStart || fmt(addDays(base, -29)),
        end: customEnd || today,
      };
  }
}

export function isDateInRange(dateStr: string, start: string, end: string): boolean {
  const normalized = dateStr.slice(0, 10);
  return normalized >= start && normalized <= end;
}
