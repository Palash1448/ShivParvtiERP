'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select } from '@/components/ui';
import { useData } from '@/context/DataContext';
import { saveServiceCatalog, uid } from '@/lib/firestore-service';
import { formatINR } from '@/lib/format';
import {
  SERVICE_CATEGORIES,
  type ProductPricingConfig,
  type ServiceGroup,
} from '@/types/erp';

export default function AddServicesPage() {
  const { settings } = useData();
  const catalog = useMemo(() => settings.productPricing || [], [settings.productPricing]);

  const [serviceGroup, setServiceGroup] = useState<ServiceGroup>('Xerox & Other Services');
  const [productName, setProductName] = useState('');
  const [defaultUnitPrice, setDefaultUnitPrice] = useState<number>(1.5);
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
      serviceGroup,
      productName: cleanName,
      defaultUnitPrice: Math.max(0, Number(defaultUnitPrice) || 0),
      unitLabel: unitLabel.trim() || 'per unit',
      defaultMaterial: defaultMaterial.trim(),
    };

    await persistCatalog([...catalog, newService], `Added service "${cleanName}"`);
    setProductName('');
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (filterGroup !== 'all' && item.serviceGroup !== filterGroup) return false;
      if (q) {
        return (
          item.productName.toLowerCase().includes(q) ||
          item.serviceGroup.toLowerCase().includes(q) ||
          item.defaultMaterial.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [catalog, filterGroup, search]);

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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Select
              label="Service Category *"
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
                placeholder="e.g. B/W Xerox, Passport Photo"
                required
              />
              <datalist id="service-name-suggestions">
                {SERVICE_CATEGORIES[serviceGroup].map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <Input
              label="Rate / Unit Price (₹) *"
              type="number"
              step="0.01"
              min={0}
              value={defaultUnitPrice}
              onChange={(e) => setDefaultUnitPrice(Math.max(0, Number(e.target.value)))}
              required
            />

            <Input
              label="Unit Label"
              value={unitLabel}
              onChange={(e) => setUnitLabel(e.target.value)}
              placeholder="e.g. per page, per copy"
            />

            <Input
              label="Default Material / Specs"
              value={defaultMaterial}
              onChange={(e) => setDefaultMaterial(e.target.value)}
              placeholder="e.g. 75 GSM A4 Bond"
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
                placeholder="Search service name, category, material..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
            >
              <option value="all">All Categories</option>
              {(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[]).map((grp) => (
                <option key={grp} value={grp}>
                  {grp}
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
  const [price, setPrice] = useState(service.defaultUnitPrice);
  const [unit, setUnit] = useState(service.unitLabel);
  const [material, setMaterial] = useState(service.defaultMaterial);
  const dirty =
    price !== service.defaultUnitPrice ||
    unit !== service.unitLabel ||
    material !== service.defaultMaterial;

  return (
    <tr className="hover:bg-[#F8FAFC]">
      <td className="py-3 pr-4 font-medium text-[#1E293B]">
        <div>{service.productName}</div>
        <div className="text-[11px] text-[#64748B]">
          {formatINR(service.defaultUnitPrice)} / {service.unitLabel || 'unit'}
        </div>
      </td>
      <td className="py-3 pr-4">
        <Badge tone="blue">{service.serviceGroup}</Badge>
      </td>
      <td className="py-3 pr-4 w-28">
        <input
          type="number"
          step="0.01"
          min={0}
          value={price}
          onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))}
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
                  { defaultUnitPrice: price, unitLabel: unit, defaultMaterial: material },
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
