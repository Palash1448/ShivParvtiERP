'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Eye, FileDown, PlusCircle, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Modal,
  OrderStatusBadge,
  Pagination,
  PaymentStatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { downloadInvoicePDF } from '@/lib/exports';
import { getJobItems, updateOrderStatus } from '@/lib/firestore-service';
import { formatINR, formatIndianDate, orderToInvoice } from '@/lib/format';
import { ORDER_STATUSES, SERVICE_CATEGORIES, type Order, type OrderStatus } from '@/types/erp';

const PAGE_SIZE = 10;

export default function OrdersPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { scopedOrders, scopedInvoices, branches, settings } = useData();

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [inspectOrder, setInspectOrder] = useState<Order | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    order: Order;
    nextStatus: OrderStatus;
  } | null>(null);
  const [updating, setUpdating] = useState(false);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedOrders.filter((o) => {
      if (statusFilter !== 'all' && o.orderStatus !== statusFilter) return false;
      if (groupFilter !== 'all' && o.serviceGroup !== groupFilter) return false;
      if (q) {
        const hit =
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.includes(q) ||
          o.productName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [scopedOrders, statusFilter, groupFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const paginated = filteredOrders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const applyStatusUpdate = async (order: Order, nextStatus: OrderStatus) => {
    if (!profile) return;
    setUpdating(true);
    try {
      await updateOrderStatus(order, nextStatus, profile);
    } finally {
      setUpdating(false);
      setPendingStatusChange(null);
    }
  };

  const handleStatusSelect = (order: Order, nextStatus: OrderStatus) => {
    if (nextStatus === order.orderStatus) return;
    if (nextStatus === 'Delivered' || nextStatus === 'Cancelled') {
      setPendingStatusChange({ order, nextStatus });
    } else {
      void applyStatusUpdate(order, nextStatus);
    }
  };

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { all: scopedOrders.length };
    for (const s of ORDER_STATUSES) map[s] = 0;
    for (const o of scopedOrders) map[o.orderStatus] = (map[o.orderStatus] || 0) + 1;
    return map;
  }, [scopedOrders]);

  return (
    <AppShell
      title="Order Management"
      subtitle="Track printing, corporate gifting, and Xerox orders from intake to delivery"
      actions={
        <Link href="/orders/new">
          <Button size="sm">
            <PlusCircle className="h-4 w-4" />
            Add New Order
          </Button>
        </Link>
      }
    >
      {/* Status Tabs */}
      <div className="flex flex-wrap gap-2">
        {(['all', ...ORDER_STATUSES] as const).map((st) => (
          <button
            key={st}
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              statusFilter === st
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            {st === 'all' ? 'All Orders' : st} ({statusCounts[st] || 0})
          </button>
        ))}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by Order ID, Customer Name, Mobile, Product..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <select
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
          >
            <option value="all">All Service Categories</option>
            {Object.keys(SERVICE_CATEGORIES).map((grp) => (
              <option key={grp} value={grp}>
                {grp}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Orders Table */}
      <Card>
        {paginated.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching orders"
              description="Try clearing filters or book a new customer order."
              action={
                <Link href="/orders/new">
                  <Button size="sm">Create Order</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Product / Qty</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-medium">Branch</th>}
                    <th className="px-4 py-3 font-medium">Delivery</th>
                    <th className="px-4 py-3 font-medium">Total / Due</th>
                    <th className="px-4 py-3 font-medium">Payment</th>
                    <th className="px-4 py-3 font-medium">Update Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {paginated.map((o) => (
                    <tr key={o.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-semibold text-[#2563EB] whitespace-nowrap">
                        {o.orderNumber}
                        <p className="text-[11px] font-normal text-[#64748B]">
                          {formatIndianDate(o.orderDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E293B]">{o.customerName}</p>
                        <p className="text-xs text-[#64748B]">{o.customerPhone}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E293B]">{o.productName}</p>
                        <p className="text-xs text-[#64748B]">
                          Qty: {o.quantity} · {o.serviceGroup}
                        </p>
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-xs text-[#64748B] whitespace-nowrap">
                          {o.branchName}
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs text-[#1E293B] whitespace-nowrap">
                        {formatIndianDate(o.expectedDeliveryDate)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#1E293B]">{formatINR(o.totalAmount)}</p>
                        {o.remainingBalance > 0 && (
                          <p className="text-xs text-[#DC2626]">Due: {formatINR(o.remainingBalance)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {o.billed === false ? (
                          <Badge tone="amber">Open Job (Unbilled)</Badge>
                        ) : (
                          <PaymentStatusBadge status={o.paymentStatus} />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={o.orderStatus}
                          disabled={updating}
                          onChange={(e) => handleStatusSelect(o, e.target.value as OrderStatus)}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] focus:border-[#2563EB] focus:outline-none"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {o.billed === false && (
                            <Link href={`/services/give?jobId=${encodeURIComponent(o.id)}`}>
                              <Button size="sm" variant="outline">
                                Add / Bill
                              </Button>
                            </Link>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setInspectOrder(o)}
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {o.billed !== false && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Download Invoice PDF"
                              onClick={() => {
                                const inv =
                                  scopedInvoices.find((iv) => iv.orderId === o.id) ||
                                  orderToInvoice(o, settings.invoicePrefix);
                                const br = branches.find((b) => b.id === o.branchId);
                                downloadInvoicePDF(inv, settings, br);
                              }}
                            >
                              <FileDown className="h-4 w-4" />
                            </Button>
                          )}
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
              totalItems={filteredOrders.length}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Order Details Modal */}
      <Modal
        open={Boolean(inspectOrder)}
        onClose={() => setInspectOrder(null)}
        title={inspectOrder ? `Order ${inspectOrder.orderNumber}` : ''}
        subtitle={
          inspectOrder
            ? `${inspectOrder.branchName} · Booked ${formatIndianDate(inspectOrder.orderDate)}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {inspectOrder && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
              <div>
                <p className="font-semibold text-[#1E293B]">{inspectOrder.customerName}</p>
                <p className="text-xs text-[#64748B]">
                  {inspectOrder.customerPhone}
                  {inspectOrder.customerCompany ? ` · ${inspectOrder.customerCompany}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <OrderStatusBadge status={inspectOrder.orderStatus} />
                {inspectOrder.billed === false ? (
                  <Badge tone="amber">Open Job (Unbilled)</Badge>
                ) : (
                  <PaymentStatusBadge status={inspectOrder.paymentStatus} />
                )}
              </div>
            </div>

            {getJobItems(inspectOrder).length > 1 && (
              <div className="rounded-lg border border-[#E2E8F0] divide-y divide-[#E2E8F0] text-xs">
                {getJobItems(inspectOrder).map((it) => (
                  <div key={it.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-semibold text-[#1E293B]">{it.productName}</span>{' '}
                      <span className="text-[#64748B]">
                        ({it.quantity} × {formatINR(it.unitPrice)})
                      </span>
                    </div>
                    <span className="font-semibold text-[#1E293B]">{formatINR(it.lineTotal)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-[#E2E8F0] p-3">
                <p className="text-[#64748B]">Product & Category</p>
                <p className="font-semibold text-[#1E293B] mt-0.5">
                  {inspectOrder.productName} ({inspectOrder.quantity} qty)
                </p>
                <p className="text-[#64748B]">{inspectOrder.serviceGroup}</p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-3">
                <p className="text-[#64748B]">Delivery & Staff</p>
                <p className="font-semibold text-[#1E293B] mt-0.5">
                  Due: {formatIndianDate(inspectOrder.expectedDeliveryDate)}
                </p>
                <p className="text-[#64748B]">Assigned: {inspectOrder.assignedEmployeeName}</p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-3">
                <p className="text-[#64748B]">Specifications & Material</p>
                <p className="text-[#1E293B] mt-0.5">{inspectOrder.specifications || 'Standard'}</p>
                <p className="text-[#64748B]">{inspectOrder.materialDetails}</p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-3">
                <p className="text-[#64748B]">Printing & Design</p>
                <p className="text-[#1E293B] mt-0.5">{inspectOrder.printingDetails || 'Standard'}</p>
                <p className="text-[#64748B]">{inspectOrder.designRequirements || 'None'}</p>
              </div>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] p-4 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Subtotal</span>
                <span>{formatINR(inspectOrder.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Discount</span>
                <span>- {formatINR(inspectOrder.discount)}</span>
              </div>
              {(inspectOrder.gstAmount > 0 || inspectOrder.gstRate > 0) && (
                <div className="flex justify-between">
                  <span className="text-[#64748B]">GST ({inspectOrder.gstRate}%)</span>
                  <span>{formatINR(inspectOrder.gstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-sm font-bold">
                <span>Total Amount</span>
                <span>{formatINR(inspectOrder.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-[#16A34A]">
                <span>Paid</span>
                <span>{formatINR(inspectOrder.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-[#DC2626] font-semibold">
                <span>Balance Due</span>
                <span>{formatINR(inspectOrder.remainingBalance)}</span>
              </div>
            </div>

            {inspectOrder.internalNotes && (
              <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                <strong>Internal Notes:</strong> {inspectOrder.internalNotes}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Link href="/billing">
                <Button variant="outline" size="sm">
                  Go to Billing / Collect Payment
                </Button>
              </Link>
              <Button
                size="sm"
                onClick={() => {
                  const inv =
                    scopedInvoices.find((iv) => iv.orderId === inspectOrder.id) ||
                    orderToInvoice(inspectOrder, settings.invoicePrefix);
                  const br = branches.find((b) => b.id === inspectOrder.branchId);
                  downloadInvoicePDF(inv, settings, br);
                }}
              >
                <FileDown className="h-4 w-4" />
                Download Invoice PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingStatusChange)}
        title={`Mark Order as ${pendingStatusChange?.nextStatus}?`}
        message={
          pendingStatusChange?.nextStatus === 'Cancelled'
            ? `Are you sure you want to cancel ${pendingStatusChange.order.orderNumber}? Remaining balance will be cleared.`
            : `Confirm marking ${pendingStatusChange?.order.orderNumber} as Delivered? Linked inventory (if pending) will be deducted automatically.`
        }
        confirmLabel={`Confirm ${pendingStatusChange?.nextStatus}`}
        tone={pendingStatusChange?.nextStatus === 'Cancelled' ? 'danger' : 'primary'}
        loading={updating}
        onConfirm={() =>
          pendingStatusChange &&
          applyStatusUpdate(pendingStatusChange.order, pendingStatusChange.nextStatus)
        }
        onCancel={() => setPendingStatusChange(null)}
      />
    </AppShell>
  );
}
