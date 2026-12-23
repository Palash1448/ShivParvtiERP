'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { saveServiceCatalog, uid } from '@/lib/firestore-service';
import { formatINR, parseNumInput, type NumInput } from '@/lib/format';
import { RATE_CARD_CATEGORIES } from '@/lib/seed-data';
import {
  SERVICE_CATEGORIES,
  type ProductPricingConfig,
  type ServiceGroup,
} from '@/types/erp';

export default function AddServicesPage() {
  const { isSuperAdmin } = useAuth();
  const { settings } = useData();
  const catalog = useMemo(() => settings.productPricing || [], [settings.productPricing]);

  const [serviceCode, setServiceCode] = useState('');
  const [categoryName, setCategoryName] = useState('Xerox B/W');
  const [serviceGroup, setServiceGroup] = useState<ServiceGroup>('Xerox & Other Services');
  const [productName, setProductName] = useState('');
  const [defaultUnitPrice, setDefaultUnitPrice] = useState<NumInput>('');
  const [unitLabel, setUnitLabel] = useState('per page');
  const [defaultMaterial, setDefaultMaterial] = useState('');

  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const persistCatalog = async (next: ProductPricingConfig[], message: string) => {
    setError(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      await saveServiceCatalog(next);
      setStatusMsg(message);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save service catalogue';
      setError(
        msg.toLowerCase().includes('permission')
          ? 'Permission denied updating service catalogue. Deploy updated firestore.rules or ask Super Admin to add this service.'
          : msg
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = productName.trim();
    if (!cleanName) {
      setError('Enter a service name (e.g. B/W Xerox, Spiral Binding).');
      return;
    }

    const duplicate = catalog.some(
      (s) =>
        s.serviceGroup === serviceGroup &&
        s.productName.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setError(`"${cleanName}" already exists under ${serviceGroup}. Edit its rate below instead.`);
      return;
    }

    const newService: ProductPricingConfig = {
      id: uid('svc'),
      ...(serviceCode.trim() ? { code: serviceCode.trim() } : {}),
      category: categoryName.trim() || serviceGroup,
      serviceGroup,
      productName: cleanName,
      defaultUnitPrice: Math.max(0, Number(defaultUnitPrice) || 0),
      unitLabel: unitLabel.trim() || 'per unit',
      defaultMaterial: defaultMaterial.trim() || categoryName.trim(),
    };

    await persistCatalog([...catalog, newService], `Added service "${cleanName}"`);
    setServiceCode('');
    setProductName('');
    setDefaultUnitPrice('');
    setDefaultMaterial('');
  };

  const handleUpdateField = async (
    id: string,
    patch: Partial<ProductPricingConfig>,
    label = 'Service updated'
  ) => {
    const next = catalog.map((s) => (s.id === id ? { ...s, ...patch } : s));
    await persistCatalog(next, label);
  };

  const handleDelete = async (service: ProductPricingConfig) => {
    const next = catalog.filter((s) => s.id !== service.id);
    await persistCatalog(next, `Removed "${service.productName}"`);
  };

  const categoryOptions = useMemo(() => {
    const present = new Set(catalog.map((s) => s.category || s.serviceGroup));
    const ordered: string[] = RATE_CARD_CATEGORIES.filter((c) => present.has(c));
    for (const c of present) {
      if (!ordered.includes(c)) ordered.push(c);
    }
    return ordered;
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      const cat = item.category || item.serviceGroup;
      if (filterGroup !== 'all' && cat !== filterGroup) return false;
      if (q) {
        return (
          (item.code || '').toLowerCase().includes(q) ||
          item.productName.toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          item.defaultMaterial.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [catalog, filterGroup, search]);

  if (!isSuperAdmin) {
    return (
      <AppShell title="Add & Manage Services">
        <Card className="p-8 text-center text-sm text-[#64748B]">
          Only the Super Admin can add services or modify service rates.
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Add & Manage Services"
      subtitle="Configure Xerox, printing, lamination, binding, and custom counter services"
      actions={
        <Link href="/services/give">
          <Button size="sm">
            Give Service
            <ArrowRight className="size-4" />
          </Button>
        </Link>
      }
    >
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-xs font-medium text-[#16A34A]">
          <CheckCircle2 className="size-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {/* Add Service Form */}
      <Card>
        <CardHeader
          title="Add New Service"
          subtitle="Added services appear immediately in Give Service and New Order for all branches"
        />
        <form onSubmit={handleAddService} className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <Input
              label="Code"
              value={serviceCode}
              onChange={(e) => setServiceCode(e.target.value)}
              placeholder="e.g. 89"
            />

            <div className="space-y-1">
              <Input
                label="Category *"
                list="rate-card-categories"
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="e.g. Xerox B/W, FILE"
                required
              />
              <datalist id="rate-card-categories">
                {RATE_CARD_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <Select
              label="Parent Group *"
              value={serviceGroup}
              onChange={(e) => setServiceGroup(e.target.value as ServiceGroup)}
            >
              {(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[]).map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </Select>

            <div className="space-y-1">
              <Input
                label="Service Name *"
                list="service-name-suggestions"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. ZX BW A4 REGULAR"
                required
              />
              <datalist id="service-name-suggestions">
                {SERVICE_CATEGORIES[serviceGroup].map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <Input
              label="Rate / Price (₹) *"
              type="number"
              step="0.01"
              min={0}
              placeholder="0.00"
              value={defaultUnitPrice}
              onChange={(e) => setDefaultUnitPrice(parseNumInput(e.target.value, 0))}
              required
            />

            <Input
              label="Unit Label"
              value={unitLabel}
              onChange={(e) => setUnitLabel(e.target.value)}
              placeholder="e.g. per page, per sheet"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              <Plus className="size-4" />
              {saving ? 'Saving...' : 'Add Service'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Catalogue List */}
      <Card>
        <CardHeader
          title={`Service Catalogue (${filtered.length})`}
          subtitle="Update rates inline or jump straight to giving a service to a customer"
        />
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-55">
              <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by code (1-88), service name, or category..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
            >
              <option value="all">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching services"
              description="Add a new service above or clear your search filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                    <th className="py-2.5 pr-3 w-16">Code</th>
                    <th className="py-2.5 pr-4">Service Name</th>
                    <th className="py-2.5 pr-4">Category</th>
                    <th className="py-2.5 pr-4">Rate (₹)</th>
                    <th className="py-2.5 pr-4">Unit</th>
                    <th className="py-2.5 pr-4">Material / Details</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filtered.map((svc) => (
                    <ServiceRow
                      key={svc.id}
                      service={svc}
                      disabled={saving}
                      onUpdate={handleUpdateField}
                      onDelete={handleDelete}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </AppShell>
  );
}

function ServiceRow({
  service,
  disabled,
  onUpdate,
  onDelete,
}: {
  service: ProductPricingConfig;
  disabled: boolean;
  onUpdate: (id: string, patch: Partial<ProductPricingConfig>, label?: string) => Promise<void>;
  onDelete: (service: ProductPricingConfig) => Promise<void>;
}) {
  const [price, setPrice] = useState<NumInput>(
    service.defaultUnitPrice > 0 ? service.defaultUnitPrice : ''
  );
  const [unit, setUnit] = useState(service.unitLabel);
  const [material, setMaterial] = useState(service.defaultMaterial);
  const numericPrice = Math.max(0, Number(price) || 0);
  const dirty =
    numericPrice !== service.defaultUnitPrice ||
    unit !== service.unitLabel ||
    material !== service.defaultMaterial;

  return (
    <tr className="hover:bg-[#F8FAFC]">
      <td className="py-3 pr-3 font-mono text-xs font-bold text-[#475569]">
        {service.code ? `#${service.code}` : '—'}
      </td>
      <td className="py-3 pr-4 font-medium text-[#1E293B]">
        <div>{service.productName}</div>
        <div className="text-[11px] text-[#64748B]">
          {service.defaultUnitPrice > 0
            ? `${formatINR(service.defaultUnitPrice)} / ${service.unitLabel || 'unit'}`
            : `Custom rate / ${service.unitLabel || 'unit'}`}
        </div>
      </td>
      <td className="py-3 pr-4">
        <Badge tone="blue">{service.category || service.serviceGroup}</Badge>
      </td>
      <td className="py-3 pr-4 w-28">
        <input
          type="number"
          step="0.01"
          min={0}
          placeholder="Custom"
          value={price}
          onChange={(e) => setPrice(parseNumInput(e.target.value, 0))}
          className="w-24 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#1E293B] focus:border-[#2563EB] focus:outline-none"
        />
      </td>
      <td className="py-3 pr-4 w-32">
        <input
          type="text"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          className="w-28 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#1E293B] focus:border-[#2563EB] focus:outline-none"
        />
      </td>
      <td className="py-3 pr-4">
        <input
          type="text"
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
          placeholder="Material / note"
          className="w-full min-w-40 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#1E293B] focus:border-[#2563EB] focus:outline-none"
        />
      </td>
      <td className="py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {dirty && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() =>
                onUpdate(
                  service.id,
                  { defaultUnitPrice: numericPrice, unitLabel: unit, defaultMaterial: material },
                  `Updated "${service.productName}"`
                )
              }
            >
              Save
            </Button>
          )}
          <Link href={`/services/give?service=${encodeURIComponent(service.id)}`}>
            <Button type="button" size="sm" variant="outline">
              Give
              <ArrowRight className="size-3.5" />
            </Button>
          </Link>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => onDelete(service)}
            aria-label={`Remove ${service.productName}`}
          >
            <Trash2 className="size-4 text-[#DC2626]" />
          </Button>
        </div>
      </td>
    </tr>
  );
}
