'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Search, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { SummaryQtyControl } from '@/components/SummaryQtyControls';
import { Button, Card, CardHeader, Input, Select, Textarea } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import {
  createOpenJob,
  createOrderWithSideEffects,
  saveCustomer,
  uid,
} from '@/lib/firestore-service';
import { calculateOrderTotals, formatINR, parseNumInput, todayIST, type NumInput } from '@/lib/format';
import {
  getCatalogProductsByGroup,
  getEffectiveServiceRate,
  ORDER_STATUSES,
  PAYMENT_MODES,
  SERVICE_CATEGORIES,
  type OrderStatus,
  type PaymentMode,
  type ServiceGroup,
} from '@/types/erp';

export default function NewOrderPage() {
  const router = useRouter();
  const { profile, isSuperAdmin } = useAuth();
  const { branches, customers, employees, inventory, settings, activeBranchFilter } = useData();

  const initialBranchId = isSuperAdmin
    ? activeBranchFilter !== 'all'
      ? activeBranchFilter
      : branches[0]?.id || 'branch-1'
    : profile?.branchId || 'branch-1';

  const [selectedBranchId, setBranchId] = useState(initialBranchId);
  const branchId = isSuperAdmin ? selectedBranchId : profile?.branchId || selectedBranchId;
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [quickNewCustomer, setQuickNewCustomer] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '',
    phone: '',
    companyName: '',
    email: '',
    address: '',
  });

  const [serviceGroup, setServiceGroup] = useState<ServiceGroup>('Printing Services');
  const [productName, setProductName] = useState<string>(SERVICE_CATEGORIES['Printing Services'][0]);
  const [quantity, setQuantity] = useState<NumInput>('');
  const [printSide, setPrintSide] = useState<'single' | 'both'>('single');
  const [unitPrice, setUnitPrice] = useState<NumInput>('');
  const [discount, setDiscount] = useState<NumInput>('');
  const [customGstRate, setCustomGstRate] = useState<NumInput | null>(null);
  const gstInputValue: NumInput = customGstRate !== null ? customGstRate : (settings.defaultGstRate ?? 18);
  const effectiveGstRate = settings.gstEnabled
    ? Math.max(0, Number(gstInputValue) || 0)
    : 0;
  const [advancePayment, setAdvancePayment] = useState<NumInput>('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');

  const [specifications, setSpecifications] = useState('');
  const [materialDetails, setMaterialDetails] = useState('350 GSM Art Card Matte');
  const [printingDetails, setPrintingDetails] = useState('CMYK Digital / Offset');
  const [designRequirements, setDesignRequirements] = useState('');
  const [orderDate, setOrderDate] = useState(todayIST(0));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(todayIST(2));
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('New Order');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryConsumeQty, setInventoryConsumeQty] = useState<NumInput>('');
  const [internalNotes, setInternalNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const matchedPreset = useMemo(
    () => settings.productPricing?.find((p) => p.productName === productName),
    [settings.productPricing, productName]
  );
  const resolvedCatalogRate = useMemo(() => {
    if (!matchedPreset) return 0;
    return getEffectiveServiceRate(
      selectedCustomer,
      productName,
      matchedPreset.defaultUnitPrice
    ).rate;
  }, [matchedPreset, selectedCustomer, productName]);

  const priceLocked = !isSuperAdmin && resolvedCatalogRate > 0;
  const effectiveUnitPrice: NumInput = priceLocked ? resolvedCatalogRate : unitPrice;

  const totals = useMemo(
    () =>
      calculateOrderTotals({
        quantity,
        unitPrice: effectiveUnitPrice,
        discount,
        gstRate: effectiveGstRate,
        advancePayment,
      }),
    [quantity, effectiveUnitPrice, discount, effectiveGstRate, advancePayment]
  );

  const handleGroupChange = (group: ServiceGroup) => {
    setServiceGroup(group);
    const firstProd = getCatalogProductsByGroup(settings.productPricing, group)[0];
    setProductName(firstProd);
    const preset = settings.productPricing?.find((p) => p.productName === firstProd);
    const baseRate = preset ? preset.defaultUnitPrice : Math.max(0, Number(unitPrice) || 0);
    const { rate } = getEffectiveServiceRate(selectedCustomer, firstProd, baseRate);
    setUnitPrice(rate > 0 ? rate : '');
    if (preset) setMaterialDetails(preset.defaultMaterial);
  };

  const handleProductChange = (prod: string) => {
    setProductName(prod);
    const preset = settings.productPricing?.find((p) => p.productName === prod);
    const baseRate = preset ? preset.defaultUnitPrice : Math.max(0, Number(unitPrice) || 0);
    const { rate } = getEffectiveServiceRate(selectedCustomer, prod, baseRate);
    setUnitPrice(rate > 0 ? rate : '');
    if (preset) setMaterialDetails(preset.defaultMaterial);
  };

  const submitOrder = async (mode: 'job' | 'direct_bill') => {
    if (!profile) return;
    const qty = Number(quantity) || 0;
    if (qty < 1) {
      setError('Enter quantity (minimum 1).');
      return;
    }
    if (effectiveUnitPrice === '') {
      setError('Enter unit price.');
      return;
    }
    const price = Math.max(0, Number(effectiveUnitPrice) || 0);
    const disc = Math.max(0, Number(discount) || 0);
    const adv = Math.max(0, Number(advancePayment) || 0);
    const stockQty = inventoryItemId ? Math.max(1, Number(inventoryConsumeQty) || 1) : undefined;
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

      if (!quickNewCustomer && !custId) {
        throw new Error('Select an existing customer or click Quick Add Customer for walk-in.');
      }

      if (quickNewCustomer) {
        custName = newCust.name.trim() || 'Walk-in Customer';
        custPhone = newCust.phone.trim();
        custCompany = newCust.companyName.trim();
        custAddress = newCust.address.trim();

        if (newCust.name.trim() || custPhone || custCompany) {
          custId = await saveCustomer({
            branchId,
            name: custName,
            phone: custPhone,
            email: newCust.email.trim(),
            companyName: custCompany,
            address: custAddress,
            totalOrders: 0,
            totalPurchaseAmount: 0,
            outstandingBalance: 0,
          });
        } else {
          custId = 'walk-in';
        }
      }

      const emp =
        branchEmployees.find((e) => e.id === assignedEmployeeId) || branchEmployees[0];
      const finalPrintingDetails =
        printSide === 'both'
          ? `${printingDetails} · Both Side (counted as 1 page)`
          : printingDetails;

      if (mode === 'direct_bill') {
        await createOrderWithSideEffects({
          branchId,
          branchName,
          customerId: custId,
          customerName: custName,
          customerPhone: custPhone,
          customerCompany: custCompany,
          customerAddress: custAddress,
          serviceGroup,
          productName,
          quantity: qty,
          specifications,
          materialDetails,
          printingDetails: finalPrintingDetails,
          designRequirements,
          unitPrice: price,
          discount: disc,
          gstRate: effectiveGstRate,
          advancePayment: adv,
          paymentMode,
          orderDate,
          expectedDeliveryDate,
          assignedEmployeeId: emp?.id || '',
          assignedEmployeeName: emp?.name || profile.name,
          orderStatus,
          inventoryItemId: inventoryItemId || undefined,
          inventoryConsumeQty: stockQty,
          internalNotes,
          orderPrefix: settings.orderPrefix || 'ORD',
          invoicePrefix: settings.invoicePrefix || 'INV',
          actor: profile,
        });
        router.push('/orders');
      } else {
        const created = await createOpenJob({
          branchId,
          branchName,
          customerId: custId,
          customerName: custName,
          customerPhone: custPhone,
          customerCompany: custCompany,
          customerAddress: custAddress,
          item: {
            id: uid('item'),
            serviceGroup,
            productName,
            quantity: qty,
            unitPrice: price,
            lineTotal: Math.round(qty * price * 100) / 100,
            specifications,
            materialDetails,
            printingDetails: finalPrintingDetails,
          },
          discount: disc,
          gstRate: effectiveGstRate,
          assignedEmployeeId: emp?.id || '',
          assignedEmployeeName: emp?.name || profile.name,
          inventoryItemId: inventoryItemId || undefined,
          inventoryConsumeQty: stockQty,
          internalNotes,
          orderPrefix: settings.orderPrefix || 'ORD',
          actor: profile,
        });
        router.push(`/services/give?jobId=${encodeURIComponent(created.orderId)}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOrder('job');
  };

  return (
    <AppShell
      title="Create New Order"
      subtitle="Fast counter order booking with instant invoice & balance calculation"
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
        <div className="space-y-6 lg:col-span-2">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#DC2626]">
              {error}
            </div>
          )}

          {/* Step 1: Branch & Customer */}
          <Card>
            <CardHeader
              title="1. Customer Details"
              subtitle="Search by mobile number or name, or add a walk-in customer inline"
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
                  <UserPlus className="h-3.5 w-3.5" />
                  {quickNewCustomer ? 'Select Existing' : 'Quick Add Customer'}
                </Button>
              }
            />
            <div className="p-5 space-y-4">
              {isSuperAdmin && (
                <Select
                  label="Outlet / Branch"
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
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Type customer name or 10-digit mobile..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <Select
                    label="Select Customer *"
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCustomerId(nextId);
                      const nextCust = customers.find((c) => c.id === nextId);
                      const preset = settings.productPricing?.find((p) => p.productName === productName);
                      const baseRate = preset ? preset.defaultUnitPrice : Math.max(0, Number(unitPrice) || 0);
                      const { rate } = getEffectiveServiceRate(nextCust, productName, baseRate);
                      setUnitPrice(rate > 0 ? rate : '');
                    }}
                    required={!quickNewCustomer}
                  >
                    <option value="">-- Choose customer ({branchCustomers.length} found) --</option>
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
                    label="Customer Name (Optional)"
                    value={newCust.name}
                    onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                    placeholder="Walk-in Customer"
                  />
                  <Input
                    label="Mobile Number (Optional)"
                    value={newCust.phone}
                    onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                    placeholder="98XXXXXXXX"
                  />
                  <Input
                    label="Company Name (Optional)"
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

          {/* Step 2: Product & Printing Specs */}
          <Card>
            <CardHeader
              title="2. Product / Service Specifications"
              subtitle="Choose service category and item — pricing auto-fills from catalogue"
            />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Service Category *"
                  value={serviceGroup}
                  onChange={(e) => handleGroupChange(e.target.value as ServiceGroup)}
                >
                  {(Object.keys(SERVICE_CATEGORIES) as ServiceGroup[]).map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </Select>

                <Select
                  label="Product / Service *"
                  value={productName}
                  onChange={(e) => handleProductChange(e.target.value)}
                >
                  {getCatalogProductsByGroup(settings.productPricing, serviceGroup).map((prod) => (
                    <option key={prod} value={prod}>
                      {prod}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#1E293B]">Print / Xerox Side</span>
                  <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPrintSide('single')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        printSide === 'single'
                          ? 'bg-white text-[#2563EB] shadow-xs'
                          : 'text-[#64748B] hover:text-[#1E293B]'
                      }`}
                    >
                      Single Side
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintSide('both')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        printSide === 'both'
                          ? 'bg-white text-[#2563EB] shadow-xs'
                          : 'text-[#64748B] hover:text-[#1E293B]'
                      }`}
                    >
                      Both Side (1 Page Count)
                    </button>
                  </div>
                </div>
                {printSide === 'both' && (
                  <p className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs text-[#1E293B]">
                    Both-side print/Xerox is counted as <strong>1 page</strong> (not 2 pages).
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="Quantity *"
                  type="number"
                  min={1}
                  placeholder="Enter qty"
                  value={quantity}
                  onChange={(e) => setQuantity(parseNumInput(e.target.value, 0))}
                  required
                />
                <Input
                  label={priceLocked ? 'Unit Price (₹) — Fixed by Super Admin' : 'Unit Price (₹) *'}
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="0.00"
                  disabled={priceLocked}
                  value={effectiveUnitPrice}
                  onChange={(e) => {
                    if (priceLocked) return;
                    setUnitPrice(parseNumInput(e.target.value, 0));
                  }}
                  required
                />
                <Input
                  label="Discount (₹)"
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="0.00"
                  value={discount}
                  onChange={(e) => setDiscount(parseNumInput(e.target.value, 0))}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Size / Specifications"
                  value={specifications}
                  onChange={(e) => setSpecifications(e.target.value)}
                  placeholder="e.g. A4 Back-to-Back, 3.5x2 in"
                />
                <Input
                  label="Paper / Material Details"
                  value={materialDetails}
                  onChange={(e) => setMaterialDetails(e.target.value)}
                  placeholder="e.g. 350 GSM Art Card Matte"
                />
                <Input
                  label="Printing Details"
                  value={printingDetails}
                  onChange={(e) => setPrintingDetails(e.target.value)}
                  placeholder="e.g. CMYK Double Side, Gloss Lamination"
                />
                <Input
                  label="Design Requirements"
                  value={designRequirements}
                  onChange={(e) => setDesignRequirements(e.target.value)}
                  placeholder="e.g. Customer artwork on WhatsApp / Needs design"
                />
              </div>
            </div>
          </Card>

          {/* Step 3: Schedule, Inventory Link & Assignment */}
          <Card>
            <CardHeader
              title="3. Delivery, Staff & Stock Deduction"
              subtitle="Optionally link raw material to automatically deduct inventory"
            />
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="Order Date"
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  required
                />
                <Input
                  label="Expected Delivery Date *"
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  required
                />
                <Select
                  label="Initial Order Status"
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Select
                  label="Assigned Employee"
                  value={assignedEmployeeId}
                  onChange={(e) => setAssignedEmployeeId(e.target.value)}
                >
                  <option value="">Auto ({branchEmployees[0]?.name || profile?.name})</option>
                  {branchEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </Select>

                <Select
                  label="Consume Inventory Item (Optional)"
                  value={inventoryItemId}
                  onChange={(e) => setInventoryItemId(e.target.value)}
                >
                  <option value="">None (No auto stock deduction)</option>
                  {branchInventory.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.name} ({inv.quantity} {inv.unit})
                    </option>
                  ))}
                </Select>

                <Input
                  label="Stock Qty to Deduct"
                  type="number"
                  min={1}
                  disabled={!inventoryItemId}
                  placeholder="1"
                  value={inventoryConsumeQty}
                  onChange={(e) => setInventoryConsumeQty(parseNumInput(e.target.value, 0))}
                />
              </div>

              <Textarea
                label="Internal Notes"
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Instructions for designer or press operator..."
              />
            </div>
          </Card>
        </div>

        {/* Sticky Billing Summary */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5 space-y-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <h3 className="text-base font-semibold text-[#1E293B] border-b border-[#E2E8F0] pb-3">
              Order & Payment Summary
            </h3>

            <div className="space-y-3">
              <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
                <SummaryQtyControl
                  label="Quantity"
                  value={quantity}
                  onChange={setQuantity}
                  disabled={submitting}
                />
              </div>
              <div className={settings.gstEnabled ? 'grid grid-cols-2 gap-3' : 'space-y-3'}>
                {settings.gstEnabled && (
                  <Input
                    label="GST (%)"
                    type="number"
                    min={0}
                    max={28}
                    placeholder="0"
                    value={gstInputValue}
                    onChange={(e) => setCustomGstRate(parseNumInput(e.target.value, 0))}
                  />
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
              </div>

              <Input
                label="Advance Payment Received (₹)"
                type="number"
                step="0.01"
                min={0}
                max={totals.totalAmount}
                placeholder="0.00"
                value={advancePayment}
                onChange={(e) => setAdvancePayment(parseNumInput(e.target.value, 0))}
              />

              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setAdvancePayment(Math.round(totals.totalAmount * 0.5))}
                >
                  50% Advance
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setAdvancePayment(totals.totalAmount)}
                >
                  Full Paid
                </Button>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E2E8F0] pt-3 text-sm">
              <div className="flex justify-between text-[#64748B]">
                <span>Subtotal ({Number(quantity) || 0} x {formatINR(Math.max(0, Number(effectiveUnitPrice) || 0))})</span>
                <span>{formatINR(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Discount</span>
                <span>- {formatINR(totals.discount)}</span>
              </div>
              {settings.gstEnabled && (
                <div className="flex justify-between text-[#64748B]">
                  <span>GST ({effectiveGstRate}%)</span>
                  <span>{formatINR(totals.gstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-base font-bold text-[#1E293B]">
                <span>Total Payable</span>
                <span>{formatINR(totals.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-[#16A34A] text-xs font-medium">
                <span>Advance Paid</span>
                <span>{formatINR(totals.advancePayment)}</span>
              </div>
              <div className="flex justify-between text-[#DC2626] text-sm font-semibold">
                <span>Remaining Balance</span>
                <span>{formatINR(totals.remainingBalance)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? 'Creating Job...' : 'Create Job (Add More / Create Bill Next)'}
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                className="w-full"
                disabled={submitting}
                onClick={() => submitOrder('direct_bill')}
              >
                {submitting ? 'Saving...' : 'Direct Bill (Order & Invoice Now)'}
              </Button>
            </div>
          </Card>
        </div>
      </form>
    </AppShell>
  );
}
