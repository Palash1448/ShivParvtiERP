'use client';

import React, { useMemo, useState } from 'react';
import { Paperclip, Plus, Receipt, Search } from 'lucide-react';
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
  Select,
  Textarea,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { createExpenseRecord, uploadReceiptWithFallback } from '@/lib/firestore-service';
import { formatINR, formatIndianDate, parseNumInput, todayIST, type NumInput } from '@/lib/format';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_MODES,
  type ExpenseCategory,
  type PaymentMode,
} from '@/types/erp';

const PAGE_SIZE = 10;

export default function ExpensesPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { branches, scopedExpenses, settings, activeBranchFilter } = useData();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  const [form, setForm] = useState({
    branchId: activeBranchFilter !== 'all' ? activeBranchFilter : profile?.branchId || 'branch-1',
    title: '',
    category: 'Raw Materials' as ExpenseCategory,
    amount: '' as NumInput,
    date: todayIST(0),
    paymentMethod: 'Cash' as PaymentMode,
    description: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedExpenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (q) {
        return (
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.addedByName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [scopedExpenses, catFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totalAmount = useMemo(
    () => filtered.reduce((s, e) => s + e.amount, 0),
    [filtered]
  );
  const todayAmount = useMemo(() => {
    const t = todayIST(0);
    return scopedExpenses.filter((e) => e.date === t).reduce((s, e) => s + e.amount, 0);
  }, [scopedExpenses]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const targetBranchId = isSuperAdmin ? form.branchId : profile.branchId || 'branch-1';
      const branchName =
        branches.find((b) => b.id === targetBranchId)?.name || targetBranchId;

      let receiptUrl = '';
      let receiptName = '';
      if (receiptFile) {
        const uploaded = await uploadReceiptWithFallback(targetBranchId, receiptFile);
        receiptUrl = uploaded.receiptUrl;
        receiptName = uploaded.receiptName;
      }

      await createExpenseRecord(
        {
          branchId: targetBranchId,
          branchName,
          title: form.title.trim(),
          category: form.category,
          amount: Number(form.amount) || 0,
          date: form.date,
          paymentMethod: form.paymentMethod,
          description: form.description.trim(),
          receiptUrl,
          receiptName,
          addedById: profile.uid,
          addedByName: profile.name,
        },
        settings.highExpenseThreshold || 5000,
        profile
      );

      setModalOpen(false);
      setReceiptFile(null);
      setForm({
        branchId: targetBranchId,
        title: '',
        category: 'Raw Materials',
        amount: '',
        date: todayIST(0),
        paymentMethod: 'Cash',
        description: '',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Expense Management"
      subtitle="Record daily outlet expenses with category tracking and receipts"
      actions={
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Expense
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total Filtered Expenses"
          value={formatINR(totalAmount)}
          hint={`${filtered.length} entries`}
          icon={<Receipt className="h-5 w-5" />}
          tone="amber"
        />
        <KpiCard
          label="Today's Expenses"
          value={formatINR(todayAmount)}
          hint={formatIndianDate(todayIST(0))}
          icon={<Receipt className="h-5 w-5" />}
          tone="red"
        />
        <KpiCard
          label="High-Value Alert Threshold"
          value={formatINR(settings.highExpenseThreshold || 5000)}
          hint="Auto-notifies Super Admin"
          icon={<Receipt className="h-5 w-5" />}
          tone="slate"
        />
      </div>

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
              placeholder="Search expense title, description, or employee..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card>
        {paginated.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No expenses recorded"
              description="Log daily outlet expenses such as raw materials, electricity, rent, or maintenance."
              action={
                <Button size="sm" onClick={() => setModalOpen(true)}>
                  Record Expense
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
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Expense Title</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-medium">Branch</th>}
                    <th className="px-4 py-3 font-medium">Mode</th>
                    <th className="px-4 py-3 font-medium">Added By</th>
                    <th className="px-4 py-3 font-medium">Receipt</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {paginated.map((ex) => (
                    <tr key={ex.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 text-xs text-[#64748B] whitespace-nowrap">
                        {formatIndianDate(ex.date)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E293B]">{ex.title}</p>
                        {ex.description && (
                          <p className="text-xs text-[#64748B] truncate max-w-[240px]">
                            {ex.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="slate">{ex.category}</Badge>
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-xs text-[#64748B]">{ex.branchName}</td>
                      )}
                      <td className="px-4 py-3 text-xs text-[#475569]">{ex.paymentMethod}</td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">{ex.addedByName}</td>
                      <td className="px-4 py-3 text-xs">
                        {ex.receiptUrl ? (
                          <a
                            href={ex.receiptUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                            View
                          </a>
                        ) : ex.receiptName ? (
                          <span className="text-[#64748B]">{ex.receiptName}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#DC2626] whitespace-nowrap">
                        {formatINR(ex.amount)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record New Expense">
        <form onSubmit={handleSave} className="space-y-4">
          {isSuperAdmin && (
            <Select
              label="Branch"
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
          <Input
            label="Expense Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. A4 Paper Bundle or Electricity Bill"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input
              label="Amount (₹) *"
              type="number"
              step="0.01"
              min={1}
              placeholder="0.00"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: parseNumInput(e.target.value, 0) })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Date *"
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              required
            />
            <Select
              label="Payment Method"
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMode })}
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
          <Textarea
            label="Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[#1E293B]">
              Receipt Attachment (Image or PDF, optional)
            </span>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#64748B] file:mr-3 file:rounded-lg file:border file:border-[#E2E8F0] file:bg-[#F8FAFC] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#1E293B]"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
