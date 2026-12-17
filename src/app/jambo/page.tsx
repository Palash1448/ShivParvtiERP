'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookmarkPlus,
  CheckCircle2,
  FileDown,
  Maximize2,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, Input, Select } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { downloadInvoicePDF } from '@/lib/exports';
import {
  createBillForJob,
  createOpenJob,
  createOrderWithSideEffects,
  getJobItems,
  saveCustomer,
  saveServiceCatalog,
  uid,
  updateOpenJobItems,
} from '@/lib/firestore-service';
import { calculateOrderTotals, formatINR, todayIST } from '@/lib/format';
import {
  ORDER_STATUSES,
  PAYMENT_MODES,
  type OrderLineItem,
  type OrderStatus,
  type PaymentMode,
  type ProductPricingConfig,
} from '@/types/erp';

const DEFAULT_JAMBO_PRESETS = [
  { label: '24" × 36" (2×3 ft)', width: 24, height: 36, rate: 25 },
  { label: '36" × 24" (3×2 ft)', width: 36, height: 24, rate: 25 },
  { label: '36" × 48" (3×4 ft)', width: 36, height: 48, rate: 25 },
  { label: '48" × 72" (4×6 ft)', width: 48, height: 72, rate: 25 },
];

export default function JamboPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { branches, customers, employees, inventory, invoices, orders, settings, activeBranchFilter } =
    useData();

  const initialBranchId = isSuperAdmin
    ? activeBranchFilter !== 'all'
      ? activeBranchFilter
      : branches[0]?.id || 'branch-1'
    : profile?.branchId || 'branch-1';

  const [branchId, setBranchId] = useState(initialBranchId);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [quickNewCustomer, setQuickNewCustomer] = useState(true);
  const [newCust, setNewCust] = useState({ name: '', phone: '', companyName: '', address: '' });

  const [printName, setPrintName] = useState('Jambo Print');
  const [widthInches, setWidthInches] = useState<number>(36);
  const [heightInches, setHeightInches] = useState<number>(24);
  const [ratePerSqFt, setRatePerSqFt] = useState<number>(25);
  const [manualUnitPrice, setManualUnitPrice] = useState<number | null>(null);
  const [materialDetails, setMaterialDetails] = useState('Star Flex 440 GSM');
  const [notes, setNotes] = useState('');

  const [quantity, setQuantity] = useState<number>(1);
  const [discount, setDiscount] = useState<number>(0);
  const [customGstRate, setCustomGstRate] = useState<number | null>(null);
  const effectiveGstRate = settings.gstEnabled
    ? (customGstRate ?? settings.defaultGstRate ?? 18)
    : 0;
  const [instantPaid, setInstantPaid] = useState(true);
  const [customPaidAmount, setCustomPaidAmount] = useState<number>(0);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Delivered');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryConsumeQty, setInventoryConsumeQty] = useState<number>(1);

  const [activeJobId, setActiveJobId] = useState('');
  const [billDiscount, setBillDiscount] = useState<number | null>(null);
  const [savingPreset, setSavingPreset] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [billing, setBilling] = useState(false);
  const [jobNotice, setJobNotice] = useState<string | null>(null);
  const [presetMsg, setPresetMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    orderNumber: string;
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    label: string;
    totalAmount: number;
  } | null>(null);

  const sqFtPerPiece = useMemo(() => {
    const w = Math.max(0, Number(widthInches) || 0);
    const h = Math.max(0, Number(heightInches) || 0);
    return (w * h) / 144;
  }, [widthInches, heightInches]);

  const roundedSqFt = Math.round(sqFtPerPiece * 1000) / 1000;
  const computedUnitPrice = Math.round(sqFtPerPiece * Math.max(0, ratePerSqFt) * 100) / 100;
  const unitPrice = manualUnitPrice !== null ? manualUnitPrice : computedUnitPrice;
  const totalSqFt = Math.round(sqFtPerPiece * quantity * 1000) / 1000;

  const catalog = useMemo(() => settings.productPricing || [], [settings.productPricing]);
  const savedJamboPresets = useMemo(
    () =>
      catalog.filter(
        (item) =>
          item.productName.toLowerCase().includes('jambo') ||
          item.productName.toLowerCase().startsWith('jmb ') ||
          item.unitLabel.toLowerCase().includes('sq.ft')
      ),
    [catalog]
  );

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

  const previewTotals = useMemo(
    () =>
      calculateOrderTotals({
        quantity,
        unitPrice,
        discount,
        gstRate: effectiveGstRate,
        advancePayment: instantPaid ? Number.MAX_SAFE_INTEGER : customPaidAmount,
      }),
    [quantity, unitPrice, discount, effectiveGstRate, instantPaid, customPaidAmount]
  );

  const handleSavePreset = async () => {
    setError(null);
    setPresetMsg(null);
    if (sqFtPerPiece <= 0) {
      setError('Enter valid width and height in inches before saving.');
      return;
    }
    const sizeLabel = `${widthInches}" × ${heightInches}" (${roundedSqFt} sq.ft)`;
    const baseName = printName.trim() || 'Jambo Print';
    const fullName = baseName.includes('"') ? baseName : `${baseName} (${widthInches}" × ${heightInches}")`;

    const newItem: ProductPricingConfig = {
      id: uid('jmb'),
      serviceGroup: 'Printing Services',
      productName: fullName,
      defaultUnitPrice: unitPrice,
      unitLabel: `per piece (${roundedSqFt} sq.ft)`,
      defaultMaterial: `${materialDetails.trim() || 'Custom Jambo'} · ${sizeLabel} @ ${formatINR(ratePerSqFt)}/sq.ft`,
    };

    setSavingPreset(true);
    try {
      await saveServiceCatalog([...catalog, newItem]);
      setPresetMsg(`Saved "${fullName}" (${formatINR(unitPrice)}) to Service Catalogue`);
      setTimeout(() => setPresetMsg(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save Jambo preset';
      setError(
        msg.toLowerCase().includes('permission')
          ? 'Permission denied saving preset. Deploy updated firestore.rules or save as Super Admin.'
          : msg
      );
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (id: string) => {
    setError(null);
    setSavingPreset(true);
    try {
      await saveServiceCatalog(catalog.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete preset');
    } finally {
      setSavingPreset(false);
    }
  };

  const openJobs = useMemo(
    () =>
      orders.filter(
        (o) => o.branchId === branchId && o.billed === false && o.orderStatus !== 'Cancelled'
      ),
    [orders, branchId]
  );

  const activeJob = useMemo(
    () => openJobs.find((j) => j.id === activeJobId) || null,
    [openJobs, activeJobId]
  );

  const activeJobItems = useMemo(() => (activeJob ? getJobItems(activeJob) : []), [activeJob]);

  const effectiveBillDiscount =
    billDiscount !== null ? billDiscount : activeJob ? activeJob.discount : discount;

  const activeJobSubtotal = useMemo(
    () => Math.round(activeJobItems.reduce((s, item) => s + item.lineTotal, 0) * 100) / 100,
    [activeJobItems]
  );

  const billTotals = useMemo(
    () =>
      calculateOrderTotals({
        quantity: 1,
        unitPrice: 0,
        subtotalOverride: activeJobSubtotal,
        discount: effectiveBillDiscount,
        gstRate: effectiveGstRate,
        advancePayment: instantPaid ? Number.MAX_SAFE_INTEGER : customPaidAmount,
      }),
    [activeJobSubtotal, effectiveBillDiscount, effectiveGstRate, instantPaid, customPaidAmount]
  );

  const resolveCustomer = async (branchIdVal: string) => {
    let custId = selectedCustomerId;
    let custName = selectedCustomer?.name || '';
    let custPhone = selectedCustomer?.phone || '';
    let custCompany = selectedCustomer?.companyName || '';
    let custAddress = selectedCustomer?.address || '';

    if (!quickNewCustomer && !custId) {
      throw new Error('Select an existing customer or switch to Walk-in / New Customer.');
    }

    if (quickNewCustomer) {
      custName = newCust.name.trim() || 'Walk-in Customer';
      custPhone = newCust.phone.trim();
      custCompany = newCust.companyName.trim();
      custAddress = newCust.address.trim();

      if (newCust.name.trim() || custPhone || custCompany) {
        custId = await saveCustomer({
          branchId: branchIdVal,
          name: custName,
          phone: custPhone,
          email: '',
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

    return { custId, custName, custPhone, custCompany, custAddress };
  };

  const handleAddToJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (sqFtPerPiece <= 0) {
      setError('Enter width and height in inches greater than 0.');
      return;
    }

    setError(null);
    setJobNotice(null);
    setSubmitting(true);

    try {
      const baseTitle = printName.trim() || 'Jambo Print';
      const productLabel = `${baseTitle} (${widthInches}" × ${heightInches}")`;
      const sizeSpec = `${widthInches}" × ${heightInches}" = ${roundedSqFt} sq.ft/pc (Total ${totalSqFt} sq.ft @ ₹${ratePerSqFt}/sq.ft)${
        notes.trim() ? ` · ${notes.trim()}` : ''
      }`;
      const lineTotal = Math.round(Math.max(1, quantity) * Math.max(0, unitPrice) * 100) / 100;

      const newItem: OrderLineItem = {
        id: uid('item'),
        serviceGroup: 'Printing Services',
        productName: productLabel,
        quantity: Math.max(1, quantity),
        unitPrice: Math.max(0, unitPrice),
        lineTotal,
        specifications: sizeSpec,
        materialDetails,
        printingDetails: `Jambo Custom Size (${roundedSqFt} sq.ft)`,
      };

      if (activeJob) {
        await updateOpenJobItems({
          job: activeJob,
          items: [...activeJobItems, newItem],
          discount: effectiveBillDiscount,
          gstRate: effectiveGstRate,
        });
        setJobNotice(`Added "${productLabel}" to Job ${activeJob.orderNumber}.`);
      } else {
        const branch = branches.find((b) => b.id === branchId);
        const branchName = branch?.name || branchId;
        const cust = await resolveCustomer(branchId);

        const emp = branchEmployees[0];
        const created = await createOpenJob({
          branchId,
          branchName,
          customerId: cust.custId,
          customerName: cust.custName,
          customerPhone: cust.custPhone,
          customerCompany: cust.custCompany,
          customerAddress: cust.custAddress,
          item: newItem,
          discount,
          gstRate: effectiveGstRate,
          assignedEmployeeId: emp?.id || profile.uid,
          assignedEmployeeName: emp?.name || profile.name,
          inventoryItemId: inventoryItemId || undefined,
          inventoryConsumeQty: inventoryItemId ? inventoryConsumeQty : undefined,
          internalNotes: 'Created via Jambo Print Calculator (open job)',
          orderPrefix: settings.orderPrefix || 'ORD',
          actor: profile,
        });

        setActiveJobId(created.orderId);
        setBillDiscount(discount);
        setCompletedResult(null);
        setJobNotice(
          `Job ${created.orderNumber} created! Add more items if needed, then click Create Bill.`
        );
      }

      setQuantity(1);
      setDiscount(0);
      setNotes('');
      setNewCust({ name: '', phone: '', companyName: '', address: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Jambo job');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectBill = async () => {
    if (!profile) return;
    if (sqFtPerPiece <= 0) {
      setError('Enter width and height in inches greater than 0.');
      return;
    }

    setError(null);
    setJobNotice(null);
    setBilling(true);

    try {
      const branch = branches.find((b) => b.id === branchId);
      const branchName = branch?.name || branchId;
      const cust = await resolveCustomer(branchId);
      const emp = branchEmployees[0];
      const today = todayIST(0);
      const baseTitle = printName.trim() || 'Jambo Print';
      const productLabel = `${baseTitle} (${widthInches}" × ${heightInches}")`;
      const sizeSpec = `${widthInches}" × ${heightInches}" = ${roundedSqFt} sq.ft/pc (Total ${totalSqFt} sq.ft @ ₹${ratePerSqFt}/sq.ft)${
        notes.trim() ? ` · ${notes.trim()}` : ''
      }`;

      const res = await createOrderWithSideEffects({
        branchId,
        branchName,
        customerId: cust.custId,
        customerName: cust.custName,
        customerPhone: cust.custPhone,
        customerCompany: cust.custCompany,
        customerAddress: cust.custAddress,
        serviceGroup: 'Printing Services',
        productName: productLabel,
        quantity: Math.max(1, quantity),
        specifications: sizeSpec,
        materialDetails,
        printingDetails: `Jambo Custom Size (${roundedSqFt} sq.ft)`,
        designRequirements: '',
        unitPrice: Math.max(0, unitPrice),
        discount,
        gstRate: effectiveGstRate,
        advancePayment: instantPaid ? previewTotals.totalAmount : customPaidAmount,
        paymentMode,
        orderDate: today,
        expectedDeliveryDate: today,
        assignedEmployeeId: emp?.id || profile.uid,
        assignedEmployeeName: emp?.name || profile.name,
        orderStatus: instantPaid ? 'Delivered' : orderStatus,
        inventoryItemId: inventoryItemId || undefined,
        inventoryConsumeQty: inventoryItemId ? inventoryConsumeQty : undefined,
        internalNotes: 'Direct Bill via Jambo Print Calculator',
        orderPrefix: settings.orderPrefix || 'ORD',
        invoicePrefix: settings.invoicePrefix || 'INV',
        actor: profile,
      });

      setCompletedResult({
        orderNumber: res.orderNumber,
        invoiceId: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        customerName: cust.custName,
        label: `${productLabel} × ${quantity} (${totalSqFt} sq.ft)`,
        totalAmount: previewTotals.totalAmount,
      });
      setQuantity(1);
      setDiscount(0);
      setNotes('');
      setCustomPaidAmount(0);
      setNewCust({ name: '', phone: '', companyName: '', address: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create direct bill');
    } finally {
      setBilling(false);
    }
  };

  const handleRemoveJobItem = async (itemId: string) => {
    if (!activeJob || activeJobItems.length <= 1) return;
    setError(null);
    setSubmitting(true);
    try {
      const nextItems = activeJobItems.filter((i) => i.id !== itemId);
      await updateOpenJobItems({
        job: activeJob,
        items: nextItems,
        discount: effectiveBillDiscount,
        gstRate: effectiveGstRate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateBill = async () => {
    if (!profile || !activeJob) return;
    setError(null);
    setJobNotice(null);
    setBilling(true);
    try {
      const res = await createBillForJob({
        job: activeJob,
        discount: effectiveBillDiscount,
        gstRate: effectiveGstRate,
        paidAmount: instantPaid ? billTotals.totalAmount : customPaidAmount,
        paymentMode,
        orderStatus: instantPaid ? 'Delivered' : orderStatus,
        invoicePrefix: settings.invoicePrefix || 'INV',
        actor: profile,
      });

      setCompletedResult({
        orderNumber: res.orderNumber,
        invoiceId: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        customerName: activeJob.customerName,
        label: `${activeJobItems.length} item(s)`,
        totalAmount: res.totalAmount,
      });
      setActiveJobId('');
      setBillDiscount(null);
      setCustomPaidAmount(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bill');
    } finally {
      setBilling(false);
    }
  };

  const completedInvoice = completedResult
    ? invoices.find((inv) => inv.id === completedResult.invoiceId)
    : null;

  return (
    <AppShell
      title="Jambo Print Size & Pricing"
      subtitle="Enter custom print dimensions in inches, convert to sq.ft automatically, set rate, and bill"
    >
      {completedResult && (
        <Card className="border-green-200 bg-green-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-[#15803D]">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
              <div className="text-xs space-y-0.5">
                <p className="font-semibold text-sm">
                  Jambo Print Recorded — {completedResult.orderNumber} ({completedResult.invoiceNumber})
                </p>
                <p>
                  {completedResult.customerName} · {completedResult.label} ·{' '}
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
                New Jambo Job
              </Button>
            </div>
          </div>
        </Card>
      )}

      {openJobs.length > 0 && (
        <Card className="p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Open Jobs Waiting for Bill ({openJobs.length})
            </p>
            <Button
              type="button"
              size="sm"
              variant={activeJob ? 'outline' : 'primary'}
              onClick={() => {
                setActiveJobId('');
                setBillDiscount(null);
                setJobNotice(null);
              }}
            >
              <Plus className="size-3.5" />
              New Job
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {openJobs.map((job) => {
              const itemsCount = getJobItems(job).length;
              const isSelected = activeJob?.id === job.id;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    setActiveJobId(job.id);
                    setBillDiscount(job.discount);
                    setJobNotice(null);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB] font-semibold'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#1E293B] hover:border-[#94A3B8]'
                  }`}
                >
                  <span>{job.orderNumber}</span> · <span>{job.customerName}</span>{' '}
                  <span className="text-[#64748B]">
                    ({itemsCount} {itemsCount === 1 ? 'item' : 'items'} · {formatINR(job.totalAmount)})
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form onSubmit={handleAddToJob} className="space-y-6 lg:col-span-2">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#DC2626]">
              {error}
            </div>
          )}
          {jobNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs font-medium text-[#1E293B]">
              <CheckCircle2 className="size-4 shrink-0 text-[#2563EB]" />
              <span>{jobNotice}</span>
            </div>
          )}
          {presetMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs font-medium text-[#16A34A]">
              <CheckCircle2 className="size-4 shrink-0" />
              {presetMsg}
            </div>
          )}

          {/* 1. Custom Print Size in Inches -> Sq.Ft & Price */}
          <Card>
            <CardHeader
              title="1. Custom Print Size (Inches → Sq.Ft) & Price"
              subtitle="1 sq.ft = 144 sq.inches (Width × Height ÷ 144)"
              action={
                isSuperAdmin ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingPreset}
                    onClick={handleSavePreset}
                  >
                    <BookmarkPlus className="size-4" />
                    {savingPreset ? 'Saving...' : 'Save Size & Price'}
                  </Button>
                ) : undefined
              }
            />
            <div className="p-5 space-y-4">
              {/* Quick standard inch presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#64748B]">Quick Sizes:</span>
                {DEFAULT_JAMBO_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setWidthInches(p.width);
                      setHeightInches(p.height);
                      setRatePerSqFt(p.rate);
                      setManualUnitPrice(null);
                    }}
                    className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#1E293B] cursor-pointer hover:border-[#2563EB] hover:text-[#2563EB]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Input
                  label="Print Name / Type"
                  value={printName}
                  onChange={(e) => setPrintName(e.target.value)}
                  placeholder="e.g. Jambo Flex Print"
                />
                <Input
                  label="Width (Inches) *"
                  type="number"
                  step="0.01"
                  min={0.1}
                  value={widthInches}
                  onChange={(e) => {
                    setWidthInches(Math.max(0, Number(e.target.value)));
                    setManualUnitPrice(null);
                  }}
                  required
                />
                <Input
                  label="Height (Inches) *"
                  type="number"
                  step="0.01"
                  min={0.1}
                  value={heightInches}
                  onChange={(e) => {
                    setHeightInches(Math.max(0, Number(e.target.value)));
                    setManualUnitPrice(null);
                  }}
                  required
                />
                <Input
                  label="Price per Sq.Ft (₹) *"
                  type="number"
                  step="0.01"
                  min={0}
                  value={ratePerSqFt}
                  onChange={(e) => {
                    setRatePerSqFt(Math.max(0, Number(e.target.value)));
                    setManualUnitPrice(null);
                  }}
                  required
                />
              </div>

              {/* Live Conversion Banner */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-medium uppercase text-[#64748B]">
                    Converted Area / Piece
                  </p>
                  <p className="text-lg font-bold text-[#2563EB] flex items-center gap-1.5 mt-0.5">
                    <Maximize2 className="size-4" />
                    {roundedSqFt} sq.ft
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    ({widthInches}&quot; × {heightInches}&quot; ÷ 144)
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium uppercase text-[#64748B]">
                    Total Area ({quantity} {quantity === 1 ? 'pc' : 'pcs'})
                  </p>
                  <p className="text-lg font-bold text-[#1E293B] mt-0.5">{totalSqFt} sq.ft</p>
                  <p className="text-[11px] text-[#64748B]">Rate: {formatINR(ratePerSqFt)} / sq.ft</p>
                </div>
                <div>
                  <Input
                    label="Price per Piece (₹)"
                    type="number"
                    step="0.01"
                    min={0}
                    value={unitPrice}
                    onChange={(e) => setManualUnitPrice(Math.max(0, Number(e.target.value)))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Input
                  label="Quantity (Pieces) *"
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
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
                {settings.gstEnabled && (
                  <Input
                    label="GST (%)"
                    type="number"
                    step="0.5"
                    min={0}
                    max={28}
                    value={effectiveGstRate}
                    onChange={(e) => setCustomGstRate(Math.max(0, Number(e.target.value)))}
                  />
                )}
                <Input
                  label="Media / Material"
                  value={materialDetails}
                  onChange={(e) => setMaterialDetails(e.target.value)}
                  placeholder="e.g. Star Flex / Vinyl"
                />
              </div>

              <Input
                label="Print Notes / Finishing"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Eyelets on corners, matte lamination, urgent"
              />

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

          {/* 2. Customer Details */}
          <Card>
            <CardHeader
              title={activeJob ? `2. Job Customer (${activeJob.orderNumber})` : '2. Customer Details'}
              subtitle={
                activeJob
                  ? 'Adding this Jambo print to the selected open job'
                  : 'Walk-in customer name and phone are optional'
              }
              action={
                !activeJob ? (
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
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActiveJobId('');
                      setBillDiscount(null);
                    }}
                  >
                    Switch / New Job
                  </Button>
                )
              }
            />
            {activeJob ? (
              <div className="p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-[#1E293B]">{activeJob.customerName}</p>
                  {activeJob.customerPhone && (
                    <p className="text-xs text-[#64748B]">{activeJob.customerPhone}</p>
                  )}
                </div>
                <Button type="submit" disabled={submitting}>
                  <Plus className="size-4" />
                  {submitting ? 'Adding...' : 'Add Jambo to Job'}
                </Button>
              </div>
            ) : (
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
                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting || billing}
                    onClick={handleDirectBill}
                  >
                    <Receipt className="size-4" />
                    {billing ? 'Creating Direct Bill...' : 'Direct Bill'}
                  </Button>
                  <Button type="submit" disabled={submitting || billing}>
                    <Plus className="size-4" />
                    {submitting ? 'Creating Job...' : 'Create Job (Add More Before Bill)'}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Saved Jambo & Sq.Ft Presets */}
          {savedJamboPresets.length > 0 && (
            <Card>
              <CardHeader
                title={`Saved Sq.Ft & Jambo Rates (${savedJamboPresets.length})`}
                subtitle="Click any saved item to load its dimensions or rate"
              />
              <div className="divide-y divide-[#E2E8F0] px-5">
                {savedJamboPresets.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#1E293B]">{item.productName}</p>
                      <p className="text-[#64748B]">
                        {item.unitLabel} · {item.defaultMaterial}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="blue">{formatINR(item.defaultUnitPrice)}</Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPrintName(item.productName);
                          setMaterialDetails(item.defaultMaterial);
                          const match = item.productName.match(/(\d+(?:\.\d+)?)\s*"\s*[×x]\s*(\d+(?:\.\d+)?)\s*"/i);
                          if (match) {
                            setWidthInches(Number(match[1]));
                            setHeightInches(Number(match[2]));
                            setManualUnitPrice(item.defaultUnitPrice);
                          } else {
                            setRatePerSqFt(item.defaultUnitPrice);
                            setManualUnitPrice(null);
                          }
                        }}
                      >
                        Use
                      </Button>
                      {isSuperAdmin && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={savingPreset}
                          onClick={() => handleDeletePreset(item.id)}
                          aria-label={`Delete ${item.productName}`}
                        >
                          <Trash2 className="size-4 text-[#DC2626]" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </form>

        {/* Right Column: Job & Bill Summary */}
        <div className="space-y-6">
          <Card className="sticky top-20">
            <CardHeader
              title={activeJob ? `Job ${activeJob.orderNumber}` : 'Jambo Job Summary'}
              subtitle={
                activeJob
                  ? 'Add more items or click Create Bill'
                  : 'Create the job first, then click Create Bill'
              }
            />
            <div className="p-5 space-y-4 text-sm">
              {activeJob ? (
                <>
                  <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0] space-y-1 text-xs">
                    <p className="text-[#64748B]">Customer</p>
                    <p className="font-semibold text-[#1E293B]">{activeJob.customerName}</p>
                    {activeJob.customerPhone && (
                      <p className="text-[#64748B]">{activeJob.customerPhone}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                      Job Items ({activeJobItems.length})
                    </p>
                    <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] max-h-56 overflow-y-auto">
                      {activeJobItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#1E293B] truncate">
                              {item.productName}
                            </p>
                            <p className="text-[#64748B]">
                              {item.quantity} × {formatINR(item.unitPrice)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-semibold text-[#1E293B]">
                              {formatINR(item.lineTotal)}
                            </span>
                            {activeJobItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveJobItem(item.id)}
                                disabled={submitting || billing}
                                className="text-[#DC2626] hover:bg-red-50 rounded p-0.5 cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <Input
                    label="Bill Discount (₹)"
                    type="number"
                    min={0}
                    step="0.01"
                    value={effectiveBillDiscount}
                    onChange={(e) => setBillDiscount(Math.max(0, Number(e.target.value)))}
                  />

                  <div className="space-y-2 text-xs border-b border-[#E2E8F0] pb-3">
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Subtotal</span>
                      <span className="font-medium">{formatINR(billTotals.subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Discount</span>
                      <span className="font-medium">-{formatINR(billTotals.discount)}</span>
                    </div>
                    {settings.gstEnabled && (
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">GST ({effectiveGstRate}%)</span>
                        <span className="font-medium">{formatINR(billTotals.gstAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold text-[#1E293B] pt-1">
                      <span>Total Bill</span>
                      <span>{formatINR(billTotals.totalAmount)}</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={instantPaid}
                      onChange={(e) => setInstantPaid(e.target.checked)}
                      className="size-4 rounded"
                    />
                    Counter job — completed & paid in full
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
                      {formatINR(billTotals.remainingBalance)}
                    </span>
                  </div>

                  <Button
                    type="button"
                    className="w-full"
                    disabled={billing || submitting}
                    onClick={handleCreateBill}
                  >
                    <Receipt className="size-4" />
                    {billing ? 'Creating Bill...' : 'Create Bill'}
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0] space-y-1 text-xs">
                    <p className="text-[#64748B]">Size & Area</p>
                    <p className="font-semibold text-[#1E293B]">
                      {widthInches}&quot; × {heightInches}&quot; = {roundedSqFt} sq.ft / pc
                    </p>
                    <p className="text-[#64748B] pt-1">Customer</p>
                    <p className="font-semibold text-[#1E293B]">
                      {quickNewCustomer
                        ? newCust.name || 'Walk-in Customer'
                        : selectedCustomer?.name || 'Not selected'}
                    </p>
                    <p className="text-[#64748B] pt-1">Total Area</p>
                    <p className="font-semibold text-[#2563EB]">
                      {totalSqFt} sq.ft ({quantity} × {formatINR(unitPrice)})
                    </p>
                  </div>

                  <div className="space-y-2 text-xs border-b border-[#E2E8F0] pb-3">
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Item Estimate</span>
                      <span className="font-medium">{formatINR(previewTotals.subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Discount</span>
                      <span className="font-medium">-{formatINR(previewTotals.discount)}</span>
                    </div>
                    {settings.gstEnabled && (
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">GST ({effectiveGstRate}%)</span>
                        <span className="font-medium">{formatINR(previewTotals.gstAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold text-[#1E293B] pt-1">
                      <span>Estimated Total</span>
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
                    Counter job — completed & paid in full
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

                  <Button
                    type="button"
                    className="w-full"
                    disabled={billing || submitting}
                    onClick={handleDirectBill}
                  >
                    <Receipt className="size-4" />
                    {billing ? 'Creating Direct Bill...' : 'Direct Bill'}
                  </Button>

                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Click <strong>Create Job</strong> if more items will be added, or click{' '}
                    <strong>Direct Bill</strong> to bill immediately.
                  </p>
                </>
              )}
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
