'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input, Select } from '@/components/ui';
import { saveCustomer } from '@/lib/firestore-service';
import { formatINR, parseNumInput, type NumInput } from '@/lib/format';
import type { Customer, ProductPricingConfig } from '@/types/erp';

const JUMBO_RATE_OPTIONS = [
  { name: 'Jumbo B/W', defaultRate: 15, unitLabel: 'per sq.ft' },
  { name: 'Jumbo Color Print', defaultRate: 25, unitLabel: 'per sq.ft' },
  { name: 'Jumbo Color Xerox', defaultRate: 35, unitLabel: 'per sq.ft' },
  { name: 'Jumbo Lamination', defaultRate: 50, unitLabel: 'per sq.ft' },
  { name: 'Jumbo Norvay 120GSM', defaultRate: 50, unitLabel: 'per sq.ft' },
  { name: 'Jumbo 240GSM Photopaper', defaultRate: 80, unitLabel: 'per sq.ft' },
  { name: 'Jumbo Canvay', defaultRate: 200, unitLabel: 'per sq.ft' },
];

export function SpecialRatesEditor({
  customer,
  services,
}: {
  customer: Customer;
  services: ProductPricingConfig[];
}) {
  const serviceOptions = useMemo(() => {
    const map = new Map<string, { name: string; defaultRate: number; unitLabel: string; code?: string }>();
    for (const s of services) {
      map.set(s.productName, {
        name: s.productName,
        defaultRate: s.defaultUnitPrice,
        unitLabel: s.unitLabel || 'per unit',
        code: s.code,
      });
    }
    for (const j of JUMBO_RATE_OPTIONS) {
      if (!map.has(j.name)) map.set(j.name, j);
    }
    return Array.from(map.values());
  }, [services]);

  const [selectedService, setSelectedService] = useState(serviceOptions[0]?.name || '');
  const [rateInput, setRateInput] = useState<NumInput>('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const currentRates = customer.specialRates || {};
  const entries = Object.entries(currentRates);

  const persistRates = async (nextRates: Record<string, number>, message: string) => {
    setErr(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await saveCustomer(
        {
          branchId: customer.branchId,
          name: customer.name,
          phone: customer.phone,
          email: customer.email,
          companyName: customer.companyName,
          gstin: customer.gstin || '',
          address: customer.address,
          isSpecialCustomer: Object.keys(nextRates).length > 0,
          specialRates: nextRates,
          totalOrders: customer.totalOrders || 0,
          totalPurchaseAmount: customer.totalPurchaseAmount || 0,
          outstandingBalance: customer.outstandingBalance || 0,
        },
        customer.id
      );
      setSavedMsg(message);
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save special rate');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = selectedService.trim();
    if (!cleanName || rateInput === '') return;
    const nextRates = {
      ...currentRates,
      [cleanName]: Math.max(0, Number(rateInput) || 0),
    };
    await persistRates(nextRates, `Saved special rate for ${cleanName}`);
    setRateInput('');
  };

  const handleRemoveRate = async (serviceName: string) => {
    const nextRates = { ...currentRates };
    delete nextRates[serviceName];
    await persistRates(nextRates, `Removed special rate for ${serviceName}`);
  };

  return (
    <div className="space-y-4">
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
          {err}
        </div>
      )}
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs font-medium text-[#16A34A]">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleAddRate} className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
        <div className="sm:col-span-7">
          <Select
            label="Service / Print Type"
            value={selectedService}
            onChange={(e) => {
              const name = e.target.value;
              setSelectedService(name);
              const existing = currentRates[name];
              setRateInput(existing !== undefined ? existing : '');
            }}
          >
            {serviceOptions.map((opt) => (
              <option key={opt.name} value={opt.name}>
                {opt.code ? `#${opt.code} · ` : ''}
                {opt.name} (Std: {opt.defaultRate > 0 ? formatINR(opt.defaultRate) : 'Custom'})
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-3">
          <Input
            label="Special Rate (₹)"
            type="number"
            step="0.01"
            min={0}
            placeholder="Enter rate"
            value={rateInput}
            onChange={(e) => setRateInput(parseNumInput(e.target.value, 0))}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" className="w-full" disabled={saving}>
            <Plus className="size-4" />
            {saving ? '...' : 'Set'}
          </Button>
        </div>
      </form>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
          Active Special Rates ({entries.length})
        </p>
        {entries.length === 0 ? (
          <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
            No custom rates set yet for {customer.name}. Standard catalogue rates apply.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] max-h-60 overflow-y-auto">
            {entries.map(([serviceName, rate]) => {
              const std = serviceOptions.find((o) => o.name === serviceName);
              return (
                <div
                  key={serviceName}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1E293B] truncate">{serviceName}</p>
                    {std && std.defaultRate > 0 && (
                      <p className="text-[11px] text-[#64748B]">
                        Standard: {formatINR(std.defaultRate)} / {std.unitLabel}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone="blue">{formatINR(rate)}</Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => handleRemoveRate(serviceName)}
                      aria-label={`Remove ${serviceName}`}
                    >
                      <Trash2 className="size-3.5 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
