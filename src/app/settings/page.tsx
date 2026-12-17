'use client';

import React, { useState } from 'react';
import { CheckCircle2, Download, Plus, Save, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, Input, Select, Textarea } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { exportToExcel } from '@/lib/exports';
import { saveBusinessSettings, uid } from '@/lib/firestore-service';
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

  const [draft, setDraft] = useState<BusinessSettings | null>(null);
  const form = draft ?? settings;
  const setForm = (
    updater: BusinessSettings | ((prev: BusinessSettings) => BusinessSettings)
  ) => {
    setDraft((prev) => {
      const base = prev ?? settings;
      return typeof updater === 'function' ? updater(base) : updater;
    });
  };
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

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
      await saveBusinessSettings(form);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const addPricingRow = () => {
    const newRow: ProductPricingConfig = {
      id: uid('pp'),
      serviceGroup: 'Printing Services',
      productName: 'Business Cards',
      defaultUnitPrice: 2.5,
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
                value={form.defaultGstRate}
                onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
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
                value={form.highExpenseThreshold}
                onChange={(e) =>
                  setForm({ ...form, highExpenseThreshold: Number(e.target.value) })
                }
              />
              <Input
                label="Delivery Reminder (Days)"
                type="number"
                min={1}
                value={form.deliveryReminderDays}
                onChange={(e) =>
                  setForm({ ...form, deliveryReminderDays: Number(e.target.value) })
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
                    {getCatalogProductsByGroup(form.productPricing, row.serviceGroup).map((p) => (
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
                    value={row.defaultUnitPrice}
                    onChange={(e) =>
                      updatePricingRow(row.id, { defaultUnitPrice: Number(e.target.value) })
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
