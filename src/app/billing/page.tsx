'use client';

import React, { useMemo, useState } from 'react';
import { CreditCard, FileDown, IndianRupee, Printer, ReceiptText, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  KpiCard,
  Modal,
  Pagination,
  PaymentStatusBadge,
  Select,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { downloadInvoicePDF } from '@/lib/exports';
import { recordOrderPayment } from '@/lib/firestore-service';
import { formatINR, formatIndianDate, formatIndianDateTime, parseNumInput, type NumInput } from '@/lib/format';
import { PAYMENT_MODES, type Invoice, type PaymentMode } from '@/types/erp';

const PAGE_SIZE = 10;

export default function BillingPage() {
  const { profile, isSuperAdmin } = useAuth();
  const {
    branches,
    scopedInvoices,
    scopedOrders,
    scopedPayments,
    settings,
  } = useData();

  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [collectInvoice, setCollectInvoice] = useState<Invoice | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState<NumInput>('');
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedInvoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.paymentStatus !== statusFilter) return false;
      if (q) {
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.orderNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerPhone.includes(q)
        );
      }
      return true;
    });
  }, [scopedInvoices, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const paginatedInvoices = filteredInvoices.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const stats = useMemo(() => {
    const billed = scopedInvoices.reduce((s, i) => s + i.totalAmount, 0);
    const collected = scopedInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const pending = scopedInvoices.reduce((s, i) => s + i.remainingBalance, 0);
    return { billed, collected, pending };
  }, [scopedInvoices]);

  const openCollectModal = (inv: Invoice) => {
    setErr(null);
    setCollectInvoice(inv);
    setPayAmount('');
    setPayMode('UPI');
    setPayRef('');
    setPayNotes('');
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !collectInvoice) return;
    const numericAmount = Number(payAmount) || 0;
    if (numericAmount <= 0) {
      setErr('Enter a payment amount greater than 0.');
      return;
    }
    const order = scopedOrders.find((o) => o.id === collectInvoice.orderId);
    if (!order) {
      setErr('Matching order record not found.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await recordOrderPayment({
        order,
        invoice: collectInvoice,
        amount: numericAmount,
        mode: payMode,
        referenceNo: payRef.trim(),
        notes: payNotes.trim(),
        actor: profile,
      });
      setCollectInvoice(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Payments & Billing"
      subtitle="Manage GST invoices, collect partial or full payments, and download PDF bills"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total Invoiced"
          value={formatINR(stats.billed)}
          hint={`${scopedInvoices.length} invoices`}
          icon={<ReceiptText className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Total Collected"
          value={formatINR(stats.collected)}
          hint={`${scopedPayments.length} payment receipts`}
          icon={<IndianRupee className="h-5 w-5" />}
          tone="green"
        />
        <KpiCard
          label="Pending Receivables"
          value={formatINR(stats.pending)}
          hint="Outstanding customer dues"
          icon={<CreditCard className="h-5 w-5" />}
          tone={stats.pending > 0 ? 'red' : 'slate'}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={tab === 'invoices' ? 'primary' : 'outline'}
            onClick={() => setTab('invoices')}
          >
            Invoices ({filteredInvoices.length})
          </Button>
          <Button
            size="sm"
            variant={tab === 'payments' ? 'primary' : 'outline'}
            onClick={() => setTab('payments')}
          >
            Payment History ({scopedPayments.length})
          </Button>
        </div>
      </div>

      {tab === 'invoices' ? (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-55">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search invoice #, order #, customer name, or mobile..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
              >
                <option value="all">All Payment Statuses</option>
                <option value="paid">Paid</option>
                <option value="partially_paid">Partially Paid</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>
          </Card>

          <Card>
            {paginatedInvoices.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No invoices found"
                  description="Invoices are automatically generated whenever a new order is booked."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Invoice #</th>
                        <th className="px-4 py-3 font-medium">Customer</th>
                        <th className="px-4 py-3 font-medium">Item</th>
                        {isSuperAdmin && <th className="px-4 py-3 font-medium">Branch</th>}
                        <th className="px-4 py-3 font-medium">Total</th>
                        <th className="px-4 py-3 font-medium">Paid / Due</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {paginatedInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-[#F8FAFC]">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#2563EB]">{inv.invoiceNumber}</p>
                            <p className="text-xs text-[#64748B]">
                              {inv.orderNumber} · {formatIndianDate(inv.issuedAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#1E293B]">{inv.customerName}</p>
                            <p className="text-xs text-[#64748B]">{inv.customerPhone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#475569]">
                            {inv.productName} ({inv.quantity})
                          </td>
                          {isSuperAdmin && (
                            <td className="px-4 py-3 text-xs text-[#64748B]">{inv.branchName}</td>
                          )}
                          <td className="px-4 py-3 font-semibold text-[#1E293B] whitespace-nowrap">
                            {formatINR(inv.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <p className="text-[#16A34A]">Paid: {formatINR(inv.paidAmount)}</p>
                            {inv.remainingBalance > 0 && (
                              <p className="font-semibold text-[#DC2626]">
                                Due: {formatINR(inv.remainingBalance)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <PaymentStatusBadge status={inv.paymentStatus} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {inv.remainingBalance > 0 && (
                                <Button size="sm" onClick={() => openCollectModal(inv)}>
                                  Collect
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setPreviewInvoice(inv)}
                                title="Print Preview"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const br = branches.find((b) => b.id === inv.branchId);
                                  downloadInvoicePDF(inv, settings, br);
                                }}
                                title="Download PDF"
                              >
                                <FileDown className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={filteredInvoices.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>
        </>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3 font-medium">Date & Time</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Order / Invoice</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Received By</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {scopedPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC] text-xs">
                    <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                      {formatIndianDateTime(p.paidAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#1E293B]">{p.customerName}</td>
                    <td className="px-4 py-3 text-[#2563EB]">
                      {p.orderNumber} {p.invoiceNumber ? `· ${p.invoiceNumber}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="blue">{p.mode}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">{p.referenceNo || '—'}</td>
                    <td className="px-4 py-3 text-[#64748B]">{p.receivedByName}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#16A34A]">
                      + {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(collectInvoice)}
        onClose={() => setCollectInvoice(null)}
        title={collectInvoice ? `Record Payment — ${collectInvoice.invoiceNumber}` : ''}
        subtitle={
          collectInvoice
            ? `${collectInvoice.customerName} · Pending Due: ${formatINR(collectInvoice.remainingBalance)}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {collectInvoice && (
          <form onSubmit={handleCollectPayment} className="space-y-4">
            {err && <p className="text-xs text-[#DC2626]">{err}</p>}
            <Input
              label="Payment Amount (₹) *"
              type="number"
              step="0.01"
              min={1}
              max={collectInvoice.remainingBalance}
              placeholder={`Max ${collectInvoice.remainingBalance}`}
              value={payAmount}
              onChange={(e) => setPayAmount(parseNumInput(e.target.value, 0))}
              required
            />
            <Select
              label="Payment Mode"
              value={payMode}
              onChange={(e) => setPayMode(e.target.value as PaymentMode)}
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
            <Input
              label="Transaction / UPI Reference (Optional)"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. UPI41239800"
            />
            <Input
              label="Notes"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCollectInvoice(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Recording...' : 'Confirm Payment'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={`Invoice ${previewInvoice?.invoiceNumber || ''}`}
        maxWidth="max-w-2xl"
      >
        {previewInvoice && (
          <div className="space-y-5 text-sm">
            <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#1E293B]">{settings.businessName}</h2>
                <p className="text-xs text-[#64748B]">{previewInvoice.branchName}</p>
                <p className="text-xs text-[#64748B]">GSTIN: {settings.gstin}</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-[#2563EB] text-sm">{previewInvoice.invoiceNumber}</p>
                <p>Order: {previewInvoice.orderNumber}</p>
                <p>Date: {formatIndianDate(previewInvoice.issuedAt)}</p>
              </div>
            </div>

            <div className="flex justify-between text-xs">
              <div>
                <p className="text-[#64748B] uppercase font-semibold">Billed To</p>
                <p className="font-semibold text-[#1E293B] text-sm mt-0.5">
                  {previewInvoice.customerName}
                </p>
                {previewInvoice.customerCompany && <p>{previewInvoice.customerCompany}</p>}
                <p>{previewInvoice.customerPhone}</p>
                {previewInvoice.customerAddress && <p>{previewInvoice.customerAddress}</p>}
              </div>
              <div>
                <PaymentStatusBadge status={previewInvoice.paymentStatus} />
              </div>
            </div>

            <table className="w-full text-left text-xs border border-[#E2E8F0]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr>
                  <th className="p-2.5">Item</th>
                  <th className="p-2.5">Category</th>
                  <th className="p-2.5">Qty</th>
                  <th className="p-2.5">Rate</th>
                  <th className="p-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {previewInvoice.items && previewInvoice.items.length > 0 ? (
                  previewInvoice.items.map((item) => (
                    <tr key={item.id} className="border-t border-[#E2E8F0]">
                      <td className="p-2.5 font-medium">{item.productName}</td>
                      <td className="p-2.5 text-[#64748B]">{item.serviceGroup}</td>
                      <td className="p-2.5">{item.quantity}</td>
                      <td className="p-2.5">{formatINR(item.unitPrice)}</td>
                      <td className="p-2.5 text-right font-medium">{formatINR(item.lineTotal)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="p-2.5 font-medium">{previewInvoice.productName}</td>
                    <td className="p-2.5 text-[#64748B]">{previewInvoice.serviceGroup}</td>
                    <td className="p-2.5">{previewInvoice.quantity}</td>
                    <td className="p-2.5">{formatINR(previewInvoice.unitPrice)}</td>
                    <td className="p-2.5 text-right font-medium">
                      {formatINR(previewInvoice.subtotal)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="ml-auto max-w-xs space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Discount</span>
                <span>- {formatINR(previewInvoice.discount)}</span>
              </div>
              {(previewInvoice.gstAmount > 0 || previewInvoice.gstRate > 0) && (
                <div className="flex justify-between">
                  <span className="text-[#64748B]">GST ({previewInvoice.gstRate}%)</span>
                  <span>{formatINR(previewInvoice.gstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5 text-sm font-bold">
                <span>Total</span>
                <span>{formatINR(previewInvoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-[#16A34A]">
                <span>Paid</span>
                <span>{formatINR(previewInvoice.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-[#DC2626] font-semibold">
                <span>Balance Due</span>
                <span>{formatINR(previewInvoice.remainingBalance)}</span>
              </div>
            </div>

            <div className="no-print flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const br = branches.find((b) => b.id === previewInvoice.branchId);
                  downloadInvoicePDF(previewInvoice, settings, br);
                }}
              >
                <FileDown className="h-4 w-4" />
                Download PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
