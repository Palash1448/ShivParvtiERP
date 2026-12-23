'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Edit3, Eye, Plus, Printer, Search, Tag } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SpecialRatesEditor } from '@/components/SpecialRatesEditor';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  OrderStatusBadge,
  Pagination,
  Select,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { saveCustomer } from '@/lib/firestore-service';
import { formatINR, formatIndianDate } from '@/lib/format';
import type { Customer } from '@/types/erp';

const PAGE_SIZE = 10;

export default function CustomersPage() {
  const { profile, isSuperAdmin } = useAuth();
  const {
    branches,
    scopedCustomers,
    scopedOrders,
    scopedPayments,
    settings,
    activeBranchFilter,
  } = useData();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [inspectCust, setInspectCust] = useState<Customer | null>(null);
  const [ratesCustId, setRatesCustId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    branchId: activeBranchFilter !== 'all' ? activeBranchFilter : profile?.branchId || 'branch-1',
    name: '',
    phone: '',
    email: '',
    companyName: '',
    gstin: '',
    address: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCustomers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.companyName.toLowerCase().includes(q)
    );
  }, [scopedCustomers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openModal = (cust?: Customer) => {
    if (cust) {
      setEditing(cust);
      setForm({
        branchId: cust.branchId,
        name: cust.name,
        phone: cust.phone,
        email: cust.email,
        companyName: cust.companyName,
        gstin: cust.gstin || '',
        address: cust.address,
      });
    } else {
      setEditing(null);
      setForm({
        branchId:
          activeBranchFilter !== 'all' ? activeBranchFilter : profile?.branchId || 'branch-1',
        name: '',
        phone: '',
        email: '',
        companyName: '',
        gstin: '',
        address: '',
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCustomer(
        {
          branchId: isSuperAdmin ? form.branchId : profile?.branchId || form.branchId,
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          companyName: form.companyName.trim(),
          gstin: form.gstin.trim(),
          address: form.address.trim(),
          ...(editing?.isSpecialCustomer !== undefined
            ? { isSpecialCustomer: editing.isSpecialCustomer }
            : {}),
          ...(editing?.specialRates ? { specialRates: editing.specialRates } : {}),
          totalOrders: editing?.totalOrders || 0,
          totalPurchaseAmount: editing?.totalPurchaseAmount || 0,
          outstandingBalance: editing?.outstandingBalance || 0,
        },
        editing?.id
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const inspectOrders = useMemo(
    () => (inspectCust ? scopedOrders.filter((o) => o.customerId === inspectCust.id) : []),
    [inspectCust, scopedOrders]
  );

  const inspectPayments = useMemo(
    () => (inspectCust ? scopedPayments.filter((p) => p.customerId === inspectCust.id) : []),
    [inspectCust, scopedPayments]
  );

  return (
    <AppShell
      title="Customer Database"
      subtitle="Quickly look up customers by name or mobile number and check balances"
      actions={
        <Button size="sm" onClick={() => openModal()}>
          <Plus className="size-4" />
          Add Customer
        </Button>
      }
    >
      <Card className="p-4">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Find customer by name, mobile number, or company..."
            className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
          />
        </div>
      </Card>

      <Card>
        {paginated.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No customers found"
              description="Add your first customer or adjust your search query."
              action={
                <Button size="sm" onClick={() => openModal()}>
                  Add Customer
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Mobile / Email</th>
                    <th className="px-4 py-3 font-medium">Company</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-medium">Branch</th>}
                    <th className="px-4 py-3 font-medium">Orders</th>
                    <th className="px-4 py-3 font-medium">Total Purchased</th>
                    <th className="px-4 py-3 font-medium">Outstanding</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {paginated.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-medium text-[#1E293B]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{c.name}</span>
                          {c.specialRates && Object.keys(c.specialRates).length > 0 && (
                            <Badge tone="blue">
                              Special ({Object.keys(c.specialRates).length})
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs font-normal text-[#64748B] truncate max-w-50">
                          {c.address || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#1E293B]">{c.phone}</p>
                        <p className="text-xs text-[#64748B]">{c.email || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{c.companyName || 'Walk-in'}</td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-xs text-[#64748B]">
                          {branches.find((b) => b.id === c.branchId)?.name || c.branchId}
                        </td>
                      )}
                      <td className="px-4 py-3 text-[#1E293B]">{c.totalOrders}</td>
                      <td className="px-4 py-3 font-semibold text-[#1E293B]">
                        {formatINR(c.totalPurchaseAmount)}
                      </td>
                      <td className="px-4 py-3">
                        {c.outstandingBalance > 0 ? (
                          <Badge tone="red">{formatINR(c.outstandingBalance)}</Badge>
                        ) : (
                          <Badge tone="green">Settled</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          {isSuperAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setRatesCustId(c.id)}
                              title="Special Rates"
                            >
                              <Tag className="size-4 text-[#2563EB]" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setInspectCust(c)}
                            title="History"
                          >
                            <Eye className="size-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openModal(c)}
                            title="Edit"
                          >
                            <Edit3 className="size-4" />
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
              totalItems={filtered.length}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>

      {/* Add/Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add New Customer'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {isSuperAdmin && (
            <Select
              label="Assigned Branch"
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Full Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Input
              label="Mobile Number *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              label="Company Name"
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
            />
          </div>
          <Input
            label="Customer GSTIN (Optional)"
            value={form.gstin}
            onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
          />
          <Input
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer History Modal */}
      <Modal
        open={Boolean(inspectCust)}
        onClose={() => setInspectCust(null)}
        title={inspectCust?.name || ''}
        subtitle={
          inspectCust
            ? `${inspectCust.phone} · ${inspectCust.companyName || 'Individual'}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {inspectCust && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3 rounded-lg bg-[#F8FAFC] p-4 border border-[#E2E8F0] text-xs">
              <div>
                <p className="text-[#64748B]">Previous Orders</p>
                <p className="text-base font-bold text-[#1E293B] mt-0.5">
                  {inspectOrders.length}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Total Purchase</p>
                <p className="text-base font-bold text-[#1E293B] mt-0.5">
                  {formatINR(inspectCust.totalPurchaseAmount)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Outstanding Balance</p>
                <p className="text-base font-bold text-[#DC2626] mt-0.5">
                  {formatINR(inspectCust.outstandingBalance)}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">Order History</h4>
              <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] max-h-48 overflow-y-auto">
                {inspectOrders.length === 0 ? (
                  <p className="p-3 text-xs text-[#64748B]">No orders recorded yet.</p>
                ) : (
                  inspectOrders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-[#2563EB]">{o.orderNumber}</span> ·{' '}
                        <span className="font-medium text-[#1E293B]">
                          {o.productName} ({o.quantity})
                        </span>
                        <p className="text-[#64748B]">{formatIndianDate(o.orderDate)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{formatINR(o.totalAmount)}</span>
                        <OrderStatusBadge status={o.orderStatus} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">
                Payment Transactions
              </h4>
              <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] max-h-40 overflow-y-auto">
                {inspectPayments.length === 0 ? (
                  <p className="p-3 text-xs text-[#64748B]">No payments yet.</p>
                ) : (
                  inspectPayments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <span className="font-medium text-[#1E293B]">{p.orderNumber}</span> ·{' '}
                        <span className="text-[#64748B]">{p.mode}</span>
                        <p className="text-[#64748B]">{formatIndianDate(p.paidAt)}</p>
                      </div>
                      <span className="font-semibold text-[#16A34A]">
                        + {formatINR(p.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <Link href={`/services/give?customerId=${encodeURIComponent(inspectCust.id)}`}>
                <Button size="sm">
                  <Printer className="size-4" />
                  Give Service to Customer
                </Button>
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* Super Admin Special Customer Rates Modal */}
      {isSuperAdmin && (
        <Modal
          open={Boolean(ratesCustId)}
          onClose={() => setRatesCustId(null)}
          title={`Special Rates — ${scopedCustomers.find((c) => c.id === ratesCustId)?.name || ''}`}
          subtitle="Custom rates override standard prices automatically across all branches"
          maxWidth="max-w-xl"
        >
          {(() => {
            const target = scopedCustomers.find((c) => c.id === ratesCustId);
            return target ? (
              <SpecialRatesEditor customer={target} services={settings.productPricing || []} />
            ) : null;
          })()}
        </Modal>
      )}
    </AppShell>
  );
}
