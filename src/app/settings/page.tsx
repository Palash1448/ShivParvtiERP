'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Plus, Save, Search, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SpecialRatesEditor } from '@/components/SpecialRatesEditor';
import { Badge, Button, Card, CardHeader, Input, Select, Textarea } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { exportToExcel } from '@/lib/exports';
import { saveBusinessSettings, uid } from '@/lib/firestore-service';
import { parseNumInput, type NumInput } from '@/lib/format';
import {
  getCatalogProductsByGroup,
  ROLE_LABELS,
  SERVICE_CATEGORIES,
  type BusinessSettings,
  type ProductPricingConfig,
  type ServiceGroup,
  type UserRole,
} from '@/types/erp';

export default function SettingsPage() {
  const { isSuperAdmin } = useAuth();
  const {
    settings,
    branches,
    employees,
    customers,
    inventory,
    orders,
    invoices,
    payments,
    expenses,
  } = useData();

  type ProductPricingDraft = Omit<ProductPricingConfig, 'defaultUnitPrice'> & {
    defaultUnitPrice: NumInput;
  };
  type SettingsDraft = Omit<
    BusinessSettings,
    'defaultGstRate' | 'highExpenseThreshold' | 'deliveryReminderDays' | 'productPricing'
  > & {
    defaultGstRate: NumInput;
    highExpenseThreshold: NumInput;
    deliveryReminderDays: NumInput;
    productPricing: ProductPricingDraft[];
  };

  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const form: SettingsDraft = draft ?? settings;
  const setForm = (
    updater: SettingsDraft | ((prev: SettingsDraft) => SettingsDraft)
  ) => {
    setDraft((prev) => {
      const base = prev ?? settings;
      return typeof updater === 'function' ? updater(base) : updater;
    });
  };
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [specialCustSearch, setSpecialCustSearch] = useState('');
  const [selectedSpecialCustomerId, setSelectedSpecialCustomerId] = useState('');

  const filteredSpecialCustomers = useMemo(() => {
    const q = specialCustSearch.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.companyName.toLowerCase().includes(q)
    );
  }, [customers, specialCustSearch]);

  const specialCustomers = useMemo(
    () =>
      customers.filter(
        (c) => c.specialRates && Object.keys(c.specialRates).length > 0
      ),
    [customers]
  );

  const selectedSpecialCustomer =
    customers.find((c) => c.id === selectedSpecialCustomerId) ||
    filteredSpecialCustomers[0];

  if (!isSuperAdmin) {
    return (
      <AppShell title="Settings">
        <Card className="p-8 text-center text-sm text-[#64748B]">
          System settings, pricing configuration, and database backups are restricted to the Super Admin.
        </Card>
      </AppShell>
    );
  }

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, logoDataUrl: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    try {
      const normalized: BusinessSettings = {
        ...form,
        defaultGstRate: Math.max(0, Number(form.defaultGstRate) || 0),
        highExpenseThreshold: Math.max(0, Number(form.highExpenseThreshold) || 0),
        deliveryReminderDays: Math.max(1, Number(form.deliveryReminderDays) || 1),
        productPricing: (form.productPricing || []).map((row) => ({
          ...row,
          defaultUnitPrice: Math.max(0, Number(row.defaultUnitPrice) || 0),
        })),
      };
      await saveBusinessSettings(normalized);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const addPricingRow = () => {
    const newRow: ProductPricingDraft = {
      id: uid('pp'),
      serviceGroup: 'Printing Services',
      productName: 'Business Cards',
      defaultUnitPrice: '',
      unitLabel: 'per unit',
      defaultMaterial: '',
    };
    setForm((prev) => ({
      ...prev,
      productPricing: [...(prev.productPricing || []), newRow],
    }));
  };

  const updatePricingRow = (id: string, patch: Partial<ProductPricingConfig>) => {
    setForm((prev) => ({
      ...prev,
      productPricing: (prev.productPricing || []).map((row) =>
        row.id === id ? { ...row, ...patch } : row
      ),
    }));
  };

  const removePricingRow = (id: string) => {
    setForm((prev) => ({
      ...prev,
      productPricing: (prev.productPricing || []).filter((row) => row.id !== id),
    }));
  };

  const handleDownloadBackupJSON = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      branches,
      employees,
      customers,
      inventory,
      orders,
      invoices,
      payments,
      expenses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiv-parvati-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportOrdersExcel = () => {
    exportToExcel(
      `all-orders-backup-${new Date().toISOString().slice(0, 10)}`,
      'Orders',
      orders.map((o) => ({
        OrderNumber: o.orderNumber,
        Branch: o.branchName,
        Customer: o.customerName,
        Phone: o.customerPhone,
        Product: o.productName,
        Qty: o.quantity,
        Total: o.totalAmount,
        Paid: o.paidAmount,
        Balance: o.remainingBalance,
        Status: o.orderStatus,
        OrderDate: o.orderDate,
      }))
    );
  };

  return (
    <AppShell
      title="Business Settings"
      subtitle="Configure company profile, GST, invoice templates, pricing catalogue, and backups"
    >
      <form onSubmit={handleSave} className="space-y-6">
        {savedBanner && (
          <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-[#16A34A]">
            <CheckCircle2 className="h-4 w-4" />
            Settings saved to Firestore!
          </div>
        )}

        {/* Business Profile & GST */}
        <Card>
          <CardHeader title="Business Profile & GST Configuration" />
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Business Name"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                required
              />
              <Input
                label="Tagline"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
              <Input
                label="Contact Phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                label="Contact Email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <Input
                label="GSTIN"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              />
              <Input
                label="Default GST Rate (%)"
                type="number"
                min={0}
                max={28}
                disabled={!form.gstEnabled}
                placeholder="0"
                value={form.defaultGstRate}
                onChange={(e) =>
                  setForm({ ...form, defaultGstRate: parseNumInput(e.target.value, 0) })
                }
              />
            </div>

            <label className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.gstEnabled)}
                onChange={(e) => setForm({ ...form, gstEnabled: e.target.checked })}
                className="size-4 rounded"
              />
              <span>
                Include GST across all branches{' '}
                <span className="font-normal text-[#64748B]">
                  ({form.gstEnabled ? `Active at ${form.defaultGstRate}%` : 'Currently OFF for all branches'})
                </span>
              </span>
            </label>

            <Input
              label="Registered Office Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />

            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={form.logoDataUrl || '/logo.png'}
                alt="Company Logo"
                className="h-14 w-14 rounded-lg border border-[#E2E8F0] object-contain p-1"
              />
              <label className="space-y-1 text-xs">
                <span className="block font-medium text-[#1E293B]">Company Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="block text-xs text-[#64748B]"
                />
              </label>
            </div>
          </div>
        </Card>

        {/* Invoice & Alert Settings */}
        <Card>
          <CardHeader title="Invoice Customization & Alert Thresholds" />
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <Input
                label="Order ID Prefix"
                value={form.orderPrefix}
                onChange={(e) => setForm({ ...form, orderPrefix: e.target.value })}
              />
              <Input
                label="Invoice Prefix"
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              />
              <Input
                label="High Expense Alert (₹)"
                type="number"
                min={0}
                placeholder="0"
                value={form.highExpenseThreshold}
                onChange={(e) =>
                  setForm({
                    ...form,
                    highExpenseThreshold: parseNumInput(e.target.value, 0),
                  })
                }
              />
              <Input
                label="Delivery Reminder (Days)"
                type="number"
                min={1}
                placeholder="1"
                value={form.deliveryReminderDays}
                onChange={(e) =>
                  setForm({
                    ...form,
                    deliveryReminderDays: parseNumInput(e.target.value, 0),
                  })
                }
              />
            </div>
            <Textarea
              label="Invoice Footer Note"
              rows={2}
              value={form.invoiceFooterNote}
              onChange={(e) => setForm({ ...form, invoiceFooterNote: e.target.value })}
            />
            <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={form.lowStockAlertsEnabled}
                onChange={(e) => setForm({ ...form, lowStockAlertsEnabled: e.target.checked })}
                className="h-4 w-4 rounded"
              />
              Enable automatic low-stock notifications across all branches
            </label>
          </div>
        </Card>

        {/* Product Pricing Configuration */}
        <Card>
          <CardHeader
            title="Product & Service Pricing Configuration"
            subtitle="Default prices auto-fill when staff create a new order"
            action={
              <Button type="button" size="sm" variant="outline" onClick={addPricingRow}>
                <Plus className="h-3.5 w-3.5" />
                Add Pricing Preset
              </Button>
            }
          />
          <div className="p-5 space-y-3">
            {(form.productPricing || []).map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:grid-cols-12 items-end"
              >
                <div className="sm:col-span-3">
                  <Select
                    label="Category"
                    value={row.serviceGroup}
                    onChange={(e) => {
                      const grp = e.target.value as ServiceGroup;
                      updatePricingRow(row.id, {
                        serviceGroup: grp,
                        productName: SERVICE_CATEGORIES[grp][0],
                      });
                    }}
                  >
                    {(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[]).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Select
                    label="Product"
                    value={row.productName}
                    onChange={(e) => updatePricingRow(row.id, { productName: e.target.value })}
                  >
                    {getCatalogProductsByGroup(settings.productPricing, row.serviceGroup).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Unit Price (₹)"
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    value={row.defaultUnitPrice}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        productPricing: (prev.productPricing || []).map((r) =>
                          r.id === row.id
                            ? { ...r, defaultUnitPrice: parseNumInput(e.target.value, 0) }
                            : r
                        ),
                      }))
                    }
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    label="Default Material"
                    value={row.defaultMaterial}
                    onChange={(e) =>
                      updatePricingRow(row.id, { defaultMaterial: e.target.value })
                    }
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => removePricingRow(row.id)}
                  >
                    <Trash2 className="h-4 w-4 text-[#DC2626]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving Settings...' : 'Save All Settings'}
          </Button>
        </div>
      </form>

      {/* Special Customer Rates (Super Admin Only) */}
      <Card>
        <CardHeader
          title="Special Customer Rates"
          subtitle="Set custom per-service or per-sq.ft rates for VIP / contract / corporate customers across all branches"
        />
        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
              <input
                type="text"
                value={specialCustSearch}
                onChange={(e) => setSpecialCustSearch(e.target.value)}
                placeholder="Search customer by name, phone, or company..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <Select
              value={selectedSpecialCustomer?.id || ''}
              onChange={(e) => setSelectedSpecialCustomerId(e.target.value)}
            >
              <option value="">
                -- Select customer ({filteredSpecialCustomers.length}) --
              </option>
              {filteredSpecialCustomers.map((c) => {
                const count = Object.keys(c.specialRates || {}).length;
                const branchName = branches.find((b) => b.id === c.branchId)?.name || c.branchId;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.phone} ({branchName})
                    {count > 0 ? ` [${count} special]` : ''}
                  </option>
                );
              })}
            </Select>
          </div>

          {selectedSpecialCustomer && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#1E293B]">
                    {selectedSpecialCustomer.name}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {selectedSpecialCustomer.phone}
                    {selectedSpecialCustomer.companyName
                      ? ` · ${selectedSpecialCustomer.companyName}`
                      : ''}
                  </p>
                </div>
                <Badge tone="blue">
                  {branches.find((b) => b.id === selectedSpecialCustomer.branchId)?.name ||
                    selectedSpecialCustomer.branchId}
                </Badge>
              </div>
              <SpecialRatesEditor
                customer={selectedSpecialCustomer}
                services={settings.productPricing || []}
              />
            </div>
          )}

          {specialCustomers.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Customers with Special Rates ({specialCustomers.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {specialCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedSpecialCustomerId(c.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                      selectedSpecialCustomer?.id === c.id
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB] font-semibold'
                        : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:border-[#94A3B8]'
                    }`}
                  >
                    {c.name} ({Object.keys(c.specialRates || {}).length} rates)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Role Reference & Backup */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Access Levels & Roles" subtitle="4-tier role isolation enforced by Firestore Rules" />
          <div className="p-5 space-y-2 text-xs text-[#475569]">
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <div key={r} className="rounded-lg border border-[#E2E8F0] p-3">
                <p className="font-semibold text-[#1E293B]">{ROLE_LABELS[r]}</p>
                <p className="mt-0.5 text-[#64748B]">
                  {r === 'super_admin'
                    ? 'Full access to all 3 branches, stock transfers, employee credentials, analytics & settings.'
                    : r === 'branch_manager'
                    ? 'Full branch operations, inventory adjustments, stock transfer requests, expenses & branch reports.'
                    : r === 'branch_employee'
                    ? 'Daily order creation, status updates, customer lookup, inventory updates & branch expenses.'
                    : 'Counter order creation, customer billing, payment collection & daily cash expenses.'}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Backup & Data Export"
            subtitle="Download complete Firestore snapshots anytime"
          />
          <div className="p-5 space-y-4">
            <p className="text-xs text-[#64748B]">
              Current dataset: <strong>{branches.length}</strong> branches ·{' '}
              <strong>{orders.length}</strong> orders · <strong>{customers.length}</strong> customers ·{' '}
              <strong>{inventory.length}</strong> inventory items.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={handleDownloadBackupJSON}>
                <Download className="h-4 w-4" />
                Download Full JSON Backup
              </Button>
              <Button variant="outline" onClick={handleExportOrdersExcel}>
                <Download className="h-4 w-4" />
                Export All Orders (Excel)
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
