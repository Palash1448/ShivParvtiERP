'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, FileDown, ListPlus, Plus, Search, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, Input, Select } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { downloadInvoicePDF } from '@/lib/exports';
import { createOrderWithSideEffects, saveCustomer } from '@/lib/firestore-service';
import { calculateOrderTotals, formatINR, todayIST } from '@/lib/format';
import {
  ORDER_STATUSES,
  PAYMENT_MODES,
  SERVICE_CATEGORIES,
  type OrderStatus,
  type PaymentMode,
  type ProductPricingConfig,
  type ServiceGroup,
} from '@/types/erp';

function GiveServiceContent() {
  const searchParams = useSearchParams();
  const initialServiceId = searchParams.get('service') || '';
  const initialCustomerId = searchParams.get('customerId') || '';

  const { profile, isSuperAdmin } = useAuth();
  const { branches, customers, employees, inventory, invoices, settings, activeBranchFilter } =
    useData();

  const servicesCatalog = useMemo(() => settings.productPricing || [], [settings.productPricing]);

  const initialService = useMemo(() => {
    if (initialServiceId) {
      const found = servicesCatalog.find((s) => s.id === initialServiceId);
      if (found) return found;
    }
    return (
      servicesCatalog.find((s) => s.productName.toLowerCase().includes('xerox')) ||
      servicesCatalog[0]
    );
  }, [initialServiceId, servicesCatalog]);

  const initialBranchId = isSuperAdmin
    ? activeBranchFilter !== 'all'
      ? activeBranchFilter
      : branches[0]?.id || 'branch-1'
    : profile?.branchId || 'branch-1';

  const [branchId, setBranchId] = useState(initialBranchId);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [quickNewCustomer, setQuickNewCustomer] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', phone: '', companyName: '', address: '' });

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [serviceSearch, setServiceSearch] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>(initialService?.id || '');
  const [customMode, setCustomMode] = useState(false);
  const [serviceGroup, setServiceGroup] = useState<ServiceGroup>(
    initialService?.serviceGroup || 'Xerox & Other Services'
  );
  const [serviceName, setServiceName] = useState<string>(
    initialService?.productName || 'Black & White Xerox'
  );
  const [unitLabel, setUnitLabel] = useState<string>(initialService?.unitLabel || 'per page');
  const [unitPrice, setUnitPrice] = useState<number>(initialService?.defaultUnitPrice ?? 1.5);
  const [materialDetails, setMaterialDetails] = useState<string>(
    initialService?.defaultMaterial || '75 GSM A4 Bond Paper'
  );

  const [quantity, setQuantity] = useState<number>(1);
  const [discount, setDiscount] = useState<number>(0);
  const [gstRate, setGstRate] = useState<number>(settings.defaultGstRate ?? 18);
  const [specifications, setSpecifications] = useState('');
  const [instantPaid, setInstantPaid] = useState(true);
  const [customPaidAmount, setCustomPaidAmount] = useState<number>(0);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Delivered');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryConsumeQty, setInventoryConsumeQty] = useState<number>(1);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    orderNumber: string;
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    serviceLabel: string;
    totalAmount: number;
  } | null>(null);

  const branchCustomers = useMemo(() => {
    const list = customers.filter((c) => c.branchId === branchId);
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.companyName.toLowerCase().includes(q)
    );
  }, [customers, branchId, customerSearch]);

  const branchEmployees = useMemo(
    () => employees.filter((e) => e.branchId === branchId && e.active),
    [employees, branchId]
  );

  const branchInventory = useMemo(
    () => inventory.filter((i) => i.branchId === branchId),
    [inventory, branchId]
  );

  const visibleServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return servicesCatalog.filter((svc) => {
      if (categoryFilter !== 'all' && svc.serviceGroup !== categoryFilter) return false;
      if (q) {
        return (
          svc.productName.toLowerCase().includes(q) ||
          svc.serviceGroup.toLowerCase().includes(q) ||
          svc.defaultMaterial.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [servicesCatalog, categoryFilter, serviceSearch]);

  const previewTotals = useMemo(
    () =>
      calculateOrderTotals({
        quantity,
        unitPrice,
        discount,
        gstRate,
        advancePayment: instantPaid ? Number.MAX_SAFE_INTEGER : customPaidAmount,
      }),
    [quantity, unitPrice, discount, gstRate, instantPaid, customPaidAmount]
  );

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const selectService = (svc: ProductPricingConfig) => {
    setCustomMode(false);
    setSelectedServiceId(svc.id);
    setServiceGroup(svc.serviceGroup);
    setServiceName(svc.productName);
    setUnitPrice(svc.defaultUnitPrice);
    setUnitLabel(svc.unitLabel || 'per unit');
    setMaterialDetails(svc.defaultMaterial || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!serviceName.trim()) {
      setError('Select a service or enter a custom service name.');
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const branch = branches.find((b) => b.id === branchId);
      const branchName = branch?.name || branchId;

      let custId = selectedCustomerId;
      let custName = selectedCustomer?.name || '';
      let custPhone = selectedCustomer?.phone || '';
      let custCompany = selectedCustomer?.companyName || '';
      let custAddress = selectedCustomer?.address || '';

      if (quickNewCustomer || !custId) {
        if (!newCust.name.trim() || !newCust.phone.trim()) {
          throw new Error('Select a customer or enter walk-in customer name & mobile number.');
        }
        custId = await saveCustomer({
          branchId,
          name: newCust.name.trim(),
          phone: newCust.phone.trim(),
          email: '',
          companyName: newCust.companyName.trim(),
          address: newCust.address.trim(),
          totalOrders: 0,
          totalPurchaseAmount: 0,
          outstandingBalance: 0,
        });
        custName = newCust.name.trim();
        custPhone = newCust.phone.trim();
        custCompany = newCust.companyName.trim();
        custAddress = newCust.address.trim();
      }

      const emp = branchEmployees[0];
      const today = todayIST(0);

      const res = await createOrderWithSideEffects({
        branchId,
        branchName,
        customerId: custId,
        customerName: custName,
        customerPhone: custPhone,
        customerCompany: custCompany,
        customerAddress: custAddress,
        serviceGroup,
        productName: serviceName.trim(),
        quantity,
        specifications,
        materialDetails,
        printingDetails: `Counter Service (${unitLabel})`,
        designRequirements: '',
        unitPrice,
        discount,
        gstRate,
        advancePayment: instantPaid ? previewTotals.totalAmount : customPaidAmount,
        paymentMode,
        orderDate: today,
        expectedDeliveryDate: today,
        assignedEmployeeId: emp?.id || profile.uid,
        assignedEmployeeName: emp?.name || profile.name,
        orderStatus: instantPaid ? 'Delivered' : orderStatus,
        inventoryItemId: inventoryItemId || undefined,
        inventoryConsumeQty: inventoryItemId ? inventoryConsumeQty : undefined,
        internalNotes: 'Recorded via Give Service',
        orderPrefix: settings.orderPrefix || 'ORD',
        invoicePrefix: settings.invoicePrefix || 'INV',
        actor: profile,
      });

      setCompletedResult({
        orderNumber: res.orderNumber,
        invoiceId: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        customerName: custName,
        serviceLabel: `${serviceName.trim()} × ${quantity}`,
        totalAmount: previewTotals.totalAmount,
      });
      setQuantity(1);
      setDiscount(0);
      setSpecifications('');
      setCustomPaidAmount(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record service');
    } finally {
      setSubmitting(false);
    }
  };

  const completedInvoice = completedResult
    ? invoices.find((inv) => inv.id === completedResult.invoiceId)
    : null;

  return (
    <AppShell
      title="Give Service"
      subtitle="Select a customer and provide Xerox, printing, lamination, or custom services"
      actions={
        <Link href="/services">
          <Button size="sm" variant="outline">
            <ListPlus className="size-4" />
            Add Services
          </Button>
        </Link>
      }
    >
      {completedResult && (
        <Card className="border-green-200 bg-green-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-[#15803D]">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
              <div className="text-xs space-y-0.5">
                <p className="font-semibold text-sm">
                  Service Recorded — {completedResult.orderNumber} ({completedResult.invoiceNumber})
                </p>
                <p>
                  {completedResult.customerName} · {completedResult.serviceLabel} ·{' '}
                  <strong>{formatINR(completedResult.totalAmount)}</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {completedInvoice && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadInvoicePDF(
                      completedInvoice,
                      settings,
                      branches.find((b) => b.id === completedInvoice.branchId)
                    )
                  }
                >
                  <FileDown className="size-4" />
                  Download Invoice
                </Button>
              )}
              <Link href="/orders">
                <Button type="button" size="sm" variant="secondary">
                  View Orders
                </Button>
              </Link>
              <Button type="button" size="sm" onClick={() => setCompletedResult(null)}>
                <Plus className="size-4" />
                Give Another Service
              </Button>
            </div>
          </div>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#DC2626]">
              {error}
            </div>
          )}

          {/* 1. Select Customer */}
          <Card>
            <CardHeader
              title="1. Select Customer"
              subtitle="Pick an existing customer or add a walk-in customer inline"
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuickNewCustomer(!quickNewCustomer);
                    if (!quickNewCustomer) setSelectedCustomerId('');
                  }}
                >
                  <UserPlus className="size-3.5" />
                  {quickNewCustomer ? 'Select Existing' : 'Walk-in / New Customer'}
                </Button>
              }
            />
            <div className="p-5 space-y-4">
              {isSuperAdmin && (
                <Select
                  label="Branch"
                  value={branchId}
                  onChange={(e) => {
                    setBranchId(e.target.value);
                    setSelectedCustomerId('');
                    setInventoryItemId('');
                  }}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.city})
                    </option>
                  ))}
                </Select>
              )}

              {!quickNewCustomer ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search customer by name, mobile, or company..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <Select
                    label="Customer *"
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    required={!quickNewCustomer}
                  >
                    <option value="">-- Select customer ({branchCustomers.length}) --</option>
                    {branchCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.phone} {c.companyName ? `(${c.companyName})` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Customer Name *"
                    value={newCust.name}
                    onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                    required
                  />
                  <Input
                    label="Mobile Number *"
                    value={newCust.phone}
                    onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                    placeholder="98XXXXXXXX"
                    required
                  />
                  <Input
                    label="Company (Optional)"
                    value={newCust.companyName}
                    onChange={(e) => setNewCust({ ...newCust, companyName: e.target.value })}
                  />
                  <Input
                    label="Address / Area"
                    value={newCust.address}
                    onChange={(e) => setNewCust({ ...newCust, address: e.target.value })}
                  />
                </div>
              )}
            </div>
          </Card>

          {/* 2. Select Service */}
          <Card>
            <CardHeader
              title="2. Choose Service"
              subtitle="Click any service (e.g. Black & White Xerox) or enter a custom one"
              action={
                <Button
                  type="button"
                  size="sm"
                  variant={customMode ? 'primary' : 'outline'}
                  onClick={() => {
                    setCustomMode(!customMode);
                    if (!customMode) setSelectedServiceId('');
                  }}
                >
                  {customMode ? 'Pick from Catalogue' : 'Custom Service'}
                </Button>
              }
            />
            <div className="p-5 space-y-4">
              {!customMode && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {(['all', ...(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[])] as const).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                            categoryFilter === cat
                              ? 'border-[#2563EB] bg-[#2563EB] text-white'
                              : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#1E293B]'
                          }`}
                        >
                          {cat === 'all' ? 'All Services' : cat}
                        </button>
                      )
                    )}
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
                    <input
                      type="text"
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Filter services (e.g. Xerox, Binding, Lamination)..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                    {visibleServices.map((svc) => {
                      const active = selectedServiceId === svc.id;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => selectService(svc)}
                          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB]'
                              : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-[#1E293B]">{svc.productName}</p>
                            <Badge tone={active ? 'blue' : 'slate'}>
                              {formatINR(svc.defaultUnitPrice)}
                            </Badge>
                          </div>
                          <p className="mt-1 text-[11px] text-[#64748B]">
                            {svc.unitLabel || 'per unit'} · {svc.serviceGroup}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {customMode && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Select
                    label="Service Category *"
                    value={serviceGroup}
                    onChange={(e) => setServiceGroup(e.target.value as ServiceGroup)}
                  >
                    {(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[]).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Service Name *"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    placeholder="e.g. B/W Xerox, Document Scan"
                    required
                  />
                </div>
              )}

              {/* Quantity & Rate details */}
              <div className="grid grid-cols-1 gap-4 border-t border-[#E2E8F0] pt-4 sm:grid-cols-4">
                <Input
                  label={`Quantity (${unitLabel}) *`}
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                  required
                />
                <Input
                  label="Rate (₹) *"
                  type="number"
                  step="0.01"
                  min={0}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Math.max(0, Number(e.target.value)))}
                  required
                />
                <Input
                  label="Discount (₹)"
                  type="number"
                  step="0.01"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                />
                <Input
                  label="GST (%)"
                  type="number"
                  step="0.5"
                  min={0}
                  max={28}
                  value={gstRate}
                  onChange={(e) => setGstRate(Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Job / Page Notes"
                  value={specifications}
                  onChange={(e) => setSpecifications(e.target.value)}
                  placeholder="e.g. A4 Back-to-Back, 2 sets"
                />
                <Input
                  label="Material / Paper"
                  value={materialDetails}
                  onChange={(e) => setMaterialDetails(e.target.value)}
                />
              </div>

              {branchInventory.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Select
                    label="Deduct Stock Item (Optional)"
                    value={inventoryItemId}
                    onChange={(e) => setInventoryItemId(e.target.value)}
                  >
                    <option value="">-- No automatic stock deduction --</option>
                    {branchInventory.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.quantity} {item.unit})
                      </option>
                    ))}
                  </Select>
                  {inventoryItemId && (
                    <Input
                      label="Stock Qty to Deduct"
                      type="number"
                      min={1}
                      value={inventoryConsumeQty}
                      onChange={(e) => setInventoryConsumeQty(Math.max(1, Number(e.target.value)))}
                    />
                  )}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Right Column: Live Service Summary & Billing */}
        <div className="space-y-6">
          <Card className="sticky top-20">
            <CardHeader title="Service Billing Summary" />
            <div className="p-5 space-y-4 text-sm">
              <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0] space-y-1 text-xs">
                <p className="text-[#64748B]">Customer</p>
                <p className="font-semibold text-[#1E293B]">
                  {quickNewCustomer
                    ? newCust.name || 'New Walk-in Customer'
                    : selectedCustomer?.name || 'Not selected'}
                </p>
                <p className="text-[#64748B] pt-1">Selected Service</p>
                <p className="font-semibold text-[#2563EB]">
                  {serviceName || 'None'} × {quantity}
                </p>
              </div>

              <div className="space-y-2 text-xs border-b border-[#E2E8F0] pb-3">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Subtotal</span>
                  <span className="font-medium">{formatINR(previewTotals.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Discount</span>
                  <span className="font-medium">-{formatINR(previewTotals.discount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">GST ({gstRate}%)</span>
                  <span className="font-medium">{formatINR(previewTotals.gstAmount)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-[#1E293B] pt-1">
                  <span>Total Payable</span>
                  <span>{formatINR(previewTotals.totalAmount)}</span>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={instantPaid}
                  onChange={(e) => setInstantPaid(e.target.checked)}
                  className="size-4 rounded"
                />
                Counter service — completed & paid in full
              </label>

              {!instantPaid && (
                <div className="space-y-3">
                  <Input
                    label="Amount Paid Now (₹)"
                    type="number"
                    min={0}
                    step="0.01"
                    value={customPaidAmount}
                    onChange={(e) => setCustomPaidAmount(Math.max(0, Number(e.target.value)))}
                  />
                  <Select
                    label="Job Status"
                    value={orderStatus}
                    onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                  >
                    {ORDER_STATUSES.filter((s) => s !== 'Cancelled').map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <Select
                label="Payment Mode"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>

              <div className="flex justify-between rounded-lg bg-blue-50 px-3 py-2 text-xs">
                <span className="font-medium text-[#1E293B]">Remaining Balance</span>
                <span className="font-bold text-[#2563EB]">
                  {formatINR(previewTotals.remainingBalance)}
                </span>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Recording Service...' : 'Confirm & Record Service'}
              </Button>
            </div>
          </Card>
        </div>
      </form>
    </AppShell>
  );
}

export default function GiveServicePage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Give Service">
          <div className="p-8 text-center text-sm text-[#64748B]">Loading service desk...</div>
        </AppShell>
      }
    >
      <GiveServiceContent />
    </Suspense>
  );
}
