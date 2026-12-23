'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookmarkPlus,
  CheckCircle2,
  FileDown,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { JobItemsSummaryList, SummaryQtyControl } from '@/components/SummaryQtyControls';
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
import { calculateOrderTotals, formatINR, parseNumInput, todayIST, type NumInput } from '@/lib/format';
import {
  getEffectiveServiceRate,
  ORDER_STATUSES,
  PAYMENT_MODES,
  type OrderLineItem,
  type OrderStatus,
  type PaymentMode,
  type ProductPricingConfig,
} from '@/types/erp';

const JUMBO_PAGE_TYPES = [
  { id: 'bw', label: 'B/W', rate: 15, material: 'B/W Jumbo' },
  { id: 'color_print', label: 'Color Print', rate: 25, material: 'Color Print Jumbo' },
  { id: 'color_xerox', label: 'Color Xerox', rate: 35, material: 'Color Xerox Jumbo' },
  { id: 'lamination', label: 'Lamination', rate: 50, material: 'Jumbo Lamination' },
  { id: 'norvay_120', label: 'Norvay 120GSM', rate: 50, material: 'Norvay 120GSM' },
  { id: 'photo_240', label: '240GSM Photopaper', rate: 80, material: '240GSM Photopaper' },
  { id: 'canvay', label: 'Canvay', rate: 200, material: 'Canvay' },
] as const;

const DEFAULT_JUMBO_PRESETS = [
  { label: '24" × 36" (2×3 ft)', width: 24, height: 36 },
  { label: '36" × 24" (3×2 ft)', width: 36, height: 24 },
  { label: '36" × 48" (3×4 ft)', width: 36, height: 48 },
  { label: '48" × 72" (4×6 ft)', width: 48, height: 72 },
];

const roundToSlabOf5 = (val: number): number => {
  const paiseRounded = Math.round(Math.max(0, val) * 100) / 100;
  if (paiseRounded <= 0) return 0;
  return Math.ceil(paiseRounded / 5) * 5;
};

export default function JumboPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { branches, customers, employees, inventory, invoices, orders, settings, activeBranchFilter } =
    useData();

  const initialBranchId = isSuperAdmin
    ? activeBranchFilter !== 'all'
      ? activeBranchFilter
      : branches[0]?.id || 'branch-1'
    : profile?.branchId || 'branch-1';

  const [selectedBranchId, setBranchId] = useState(initialBranchId);
  const branchId = isSuperAdmin ? selectedBranchId : profile?.branchId || selectedBranchId;
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [quickNewCustomer, setQuickNewCustomer] = useState(true);
  const [newCust, setNewCust] = useState({ name: '', phone: '', companyName: '', address: '' });

  const [selectedPageTypeId, setSelectedPageTypeId] = useState<string>('color_print');
  const [printName, setPrintName] = useState('Jumbo Color Print');
  const [widthInches, setWidthInches] = useState<NumInput>('');
  const [heightInches, setHeightInches] = useState<NumInput>('');
  const [ratePerSqFt, setRatePerSqFt] = useState<NumInput>(25);
  const [manualUnitPrice, setManualUnitPrice] = useState<number | null>(null);
  const [materialDetails, setMaterialDetails] = useState('Color Print Jumbo');
  const [notes, setNotes] = useState('');

  const [quantity, setQuantity] = useState<NumInput>('');
  const [discount, setDiscount] = useState<NumInput>('');
  const [customGstRate, setCustomGstRate] = useState<NumInput | null>(null);
  const gstInputValue: NumInput =
    customGstRate !== null ? customGstRate : (settings.defaultGstRate ?? 18);
  const effectiveGstRate = settings.gstEnabled
    ? Math.max(0, Number(gstInputValue) || 0)
    : 0;
  const [instantPaid, setInstantPaid] = useState(true);
  const [customPaidAmount, setCustomPaidAmount] = useState<NumInput>('');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Delivered');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryConsumeQty, setInventoryConsumeQty] = useState<NumInput>('');

  const [activeJobId, setActiveJobId] = useState('');
  const [billDiscount, setBillDiscount] = useState<NumInput | null>(null);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, NumInput>>({});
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

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
  const activeCustomer = activeJob
    ? customers.find((c) => c.id === activeJob.customerId)
    : selectedCustomer;

  const selectedPageType = useMemo(
    () => JUMBO_PAGE_TYPES.find((p) => p.id === selectedPageTypeId) || JUMBO_PAGE_TYPES[1],
    [selectedPageTypeId]
  );
  const authoritativeJumboRate = useMemo(
    () =>
      getEffectiveServiceRate(
        activeCustomer,
        `Jumbo ${selectedPageType.label}`,
        selectedPageType.rate
      ).rate,
    [activeCustomer, selectedPageType]
  );
  const effectiveRatePerSqFt: NumInput = isSuperAdmin ? ratePerSqFt : authoritativeJumboRate;

  const hasSize = sqFtPerPiece > 0;
  const numericRatePerSqFt = Math.max(0, Number(effectiveRatePerSqFt) || 0);
  const numericQty = Math.max(0, Number(quantity) || 0);
  const roundedSqFt = Math.round(sqFtPerPiece * 1000) / 1000;
  const exactUnitPrice = Math.round(sqFtPerPiece * numericRatePerSqFt * 100) / 100;
  const computedUnitPrice = roundToSlabOf5(exactUnitPrice);
  const unitPrice = isSuperAdmin && manualUnitPrice !== null ? manualUnitPrice : computedUnitPrice;
  const totalSqFt = Math.round(sqFtPerPiece * numericQty * 1000) / 1000;

  const catalog = useMemo(() => settings.productPricing || [], [settings.productPricing]);
  const savedJumboPresets = useMemo(
    () =>
      catalog.filter(
        (item) =>
          (item.productName.toLowerCase().includes('jumbo') || item.productName.toLowerCase().includes('jambo')) ||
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

  const applyJumboCustomerRate = (
    nextCust: typeof activeCustomer,
    pageTypeId = selectedPageTypeId
  ) => {
    const pt = JUMBO_PAGE_TYPES.find((p) => p.id === pageTypeId);
    if (!pt) return;
    const { rate } = getEffectiveServiceRate(nextCust, `Jumbo ${pt.label}`, pt.rate);
    setRatePerSqFt(rate);
    setManualUnitPrice(null);
  };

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
    const baseName = printName.trim() || 'Jumbo Print';
    const fullName = baseName.includes('"') ? baseName : `${baseName} (${widthInches}" × ${heightInches}")`;

    const newItem: ProductPricingConfig = {
      id: uid('jmb'),
      serviceGroup: 'Printing Services',
      productName: fullName,
      defaultUnitPrice: unitPrice,
      unitLabel: `per piece (${roundedSqFt} sq.ft)`,
      defaultMaterial: `${materialDetails.trim() || 'Custom Jumbo'} · ${sizeLabel} @ ${formatINR(numericRatePerSqFt)}/sq.ft`,
    };

    setSavingPreset(true);
    try {
      await saveServiceCatalog([...catalog, newItem]);
      setPresetMsg(`Saved "${fullName}" (${formatINR(unitPrice)}) to Service Catalogue`);
      setTimeout(() => setPresetMsg(null), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save Jumbo preset';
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

  const effectiveJobItems = useMemo(
    () =>
      activeJobItems.map((item) => {
        const draft = qtyDrafts[item.id];
        if (draft === undefined) return item;
        const qty = Math.max(0, Number(draft) || 0);
        return {
          ...item,
          quantity: qty,
          lineTotal: Math.round(qty * item.unitPrice * 100) / 100,
        };
      }),
    [activeJobItems, qtyDrafts]
  );

  const billDiscountInput: NumInput =
    billDiscount !== null ? billDiscount : activeJob ? (activeJob.discount > 0 ? activeJob.discount : '') : discount;
  const effectiveBillDiscount = Math.max(0, Number(billDiscountInput) || 0);

  const activeJobSubtotal = useMemo(
    () => Math.round(effectiveJobItems.reduce((s, item) => s + item.lineTotal, 0) * 100) / 100,
    [effectiveJobItems]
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
    const qty = Number(quantity) || 0;
    if (qty < 1) {
      setError('Enter quantity (minimum 1).');
      return;
    }
    const disc = Math.max(0, Number(discount) || 0);
    const stockQty = inventoryItemId ? Math.max(1, Number(inventoryConsumeQty) || 1) : undefined;

    setError(null);
    setJobNotice(null);
    setSubmitting(true);

    try {
      const baseTitle = printName.trim() || 'Jumbo Print';
      const productLabel = `${baseTitle} (${widthInches}" × ${heightInches}")`;
      const sizeSpec = `${widthInches}" × ${heightInches}" = ${roundedSqFt} sq.ft/pc (Total ${totalSqFt} sq.ft @ ₹${numericRatePerSqFt}/sq.ft)${
        notes.trim() ? ` · ${notes.trim()}` : ''
      }`;
      const lineTotal = Math.round(qty * Math.max(0, unitPrice) * 100) / 100;

      const newItem: OrderLineItem = {
        id: uid('item'),
        serviceGroup: 'Printing Services',
        productName: productLabel,
        quantity: qty,
        unitPrice: Math.max(0, unitPrice),
        lineTotal,
        specifications: sizeSpec,
        materialDetails,
        printingDetails: `Jumbo Custom Size (${roundedSqFt} sq.ft)`,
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
          discount: disc,
          gstRate: effectiveGstRate,
          assignedEmployeeId: emp?.id || '',
          assignedEmployeeName: emp?.name || profile.name,
          inventoryItemId: inventoryItemId || undefined,
          inventoryConsumeQty: stockQty,
          internalNotes: 'Created via Jumbo Print Calculator (open job)',
          orderPrefix: settings.orderPrefix || 'ORD',
          actor: profile,
        });

        setActiveJobId(created.orderId);
        setBillDiscount(disc > 0 ? disc : '');
        setCompletedResult(null);
        setJobNotice(
          `Job ${created.orderNumber} created! Add more items if needed, then click Create Bill.`
        );
      }

      setQuantity('');
      setDiscount('');
      setNotes('');
      setNewCust({ name: '', phone: '', companyName: '', address: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Jumbo job');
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
    const qty = Number(quantity) || 0;
    if (qty < 1) {
      setError('Enter quantity (minimum 1).');
      return;
    }
    const disc = Math.max(0, Number(discount) || 0);
    const paidNow = Math.max(0, Number(customPaidAmount) || 0);
    const stockQty = inventoryItemId ? Math.max(1, Number(inventoryConsumeQty) || 1) : undefined;

    setError(null);
    setJobNotice(null);
    setBilling(true);

    try {
      const branch = branches.find((b) => b.id === branchId);
      const branchName = branch?.name || branchId;
      const cust = await resolveCustomer(branchId);
      const emp = branchEmployees[0];
      const today = todayIST(0);
      const baseTitle = printName.trim() || 'Jumbo Print';
      const productLabel = `${baseTitle} (${widthInches}" × ${heightInches}")`;
      const sizeSpec = `${widthInches}" × ${heightInches}" = ${roundedSqFt} sq.ft/pc (Total ${totalSqFt} sq.ft @ ₹${numericRatePerSqFt}/sq.ft)${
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
        quantity: qty,
        specifications: sizeSpec,
        materialDetails,
        printingDetails: `Jumbo Custom Size (${roundedSqFt} sq.ft)`,
        designRequirements: '',
        unitPrice: Math.max(0, unitPrice),
        discount: disc,
        gstRate: effectiveGstRate,
        advancePayment: instantPaid ? previewTotals.totalAmount : paidNow,
        paymentMode,
        orderDate: today,
        expectedDeliveryDate: today,
        assignedEmployeeId: emp?.id || '',
        assignedEmployeeName: emp?.name || profile.name,
        orderStatus: instantPaid ? 'Delivered' : orderStatus,
        inventoryItemId: inventoryItemId || undefined,
        inventoryConsumeQty: stockQty,
        internalNotes: 'Direct Bill via Jumbo Print Calculator',
        orderPrefix: settings.orderPrefix || 'ORD',
        invoicePrefix: settings.invoicePrefix || 'INV',
        actor: profile,
      });

      setCompletedResult({
        orderNumber: res.orderNumber,
        invoiceId: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        customerName: cust.custName,
        label: `${productLabel} × ${qty} (${totalSqFt} sq.ft)`,
        totalAmount: previewTotals.totalAmount,
      });
      setQuantity('');
      setDiscount('');
      setNotes('');
      setCustomPaidAmount('');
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

  const handleCommitJobItemQty = async (itemId: string, nextQty: number) => {
    setQtyDrafts((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    if (!activeJob) return;
    const target = activeJobItems.find((i) => i.id === itemId);
    const safeQty = Math.max(1, Math.round(nextQty));
    if (!target || target.quantity === safeQty) return;
    setError(null);
    setSubmitting(true);
    try {
      const nextItems = activeJobItems.map((item) =>
        item.id === itemId
          ? {
              ...item,
              quantity: safeQty,
              lineTotal: Math.round(safeQty * item.unitPrice * 100) / 100,
            }
          : item
      );
      await updateOpenJobItems({
        job: activeJob,
        items: nextItems,
        discount: effectiveBillDiscount,
        gstRate: effectiveGstRate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quantity');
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
      const finalizedItems = activeJobItems.map((item) => {
        const draft = qtyDrafts[item.id];
        if (draft === undefined) return item;
        const safeQty = Math.max(1, Number(draft) || item.quantity);
        return {
          ...item,
          quantity: safeQty,
          lineTotal: Math.round(safeQty * item.unitPrice * 100) / 100,
        };
      });
      const res = await createBillForJob({
        job: { ...activeJob, items: finalizedItems },
        discount: effectiveBillDiscount,
        gstRate: effectiveGstRate,
        paidAmount: instantPaid ? billTotals.totalAmount : Math.max(0, Number(customPaidAmount) || 0),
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
        label: `${finalizedItems.length} item(s)`,
        totalAmount: res.totalAmount,
      });
      setActiveJobId('');
      setBillDiscount(null);
      setQtyDrafts({});
      setCustomPaidAmount('');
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
      title="Jumbo Print Size & Pricing"
      subtitle="Enter custom print dimensions in inches, convert to sq.ft automatically, set rate, and bill"
    >
      {completedResult && (
        <Card className="border-green-200 bg-green-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-[#15803D]">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
              <div className="text-xs space-y-0.5">
                <p className="font-semibold text-sm">
                  Jumbo Print Recorded — {completedResult.orderNumber} ({completedResult.invoiceNumber})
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
                New Jumbo Job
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
                setQtyDrafts({});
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
                    setBillDiscount(job.discount > 0 ? job.discount : '');
                    setQtyDrafts({});
                    setJobNotice(null);
                    const jobCust = customers.find((c) => c.id === job.customerId);
                    applyJumboCustomerRate(jobCust);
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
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
              {/* Page / Media Type (rate stays hidden until size is selected) */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#1E293B]">Page / Print Type</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {JUMBO_PAGE_TYPES.map((pt) => {
                    const active = selectedPageTypeId === pt.id;
                    const { rate, isSpecial } = getEffectiveServiceRate(
                      activeCustomer,
                      `Jumbo ${pt.label}`,
                      pt.rate
                    );
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          setSelectedPageTypeId(pt.id);
                          setPrintName(`Jumbo ${pt.label}`);
                          setRatePerSqFt(rate);
                          setMaterialDetails(pt.material);
                          setManualUnitPrice(null);
                        }}
                        className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB]'
                            : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[#1E293B] truncate">{pt.label}</p>
                        {isSpecial && (
                          <p className="mt-0.5 text-[10px] font-medium text-[#2563EB]">
                            ★ Special Rate
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick standard inch presets */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#64748B]">Quick Sizes:</span>
                {DEFAULT_JUMBO_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setWidthInches(p.width);
                      setHeightInches(p.height);
                      setManualUnitPrice(null);
                    }}
                    className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#1E293B] cursor-pointer hover:border-[#2563EB] hover:text-[#2563EB]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  label="Print Name / Type"
                  value={printName}
                  onChange={(e) => setPrintName(e.target.value)}
                  placeholder="e.g. Jumbo Flex Print"
                />
                <Input
                  label="Width (Inches) *"
                  type="number"
                  step="0.01"
                  min={0.1}
                  placeholder="Width in inches"
                  value={widthInches}
                  onChange={(e) => {
                    setWidthInches(parseNumInput(e.target.value, 0));
                    setManualUnitPrice(null);
                  }}
                  required
                />
                <Input
                  label="Height (Inches) *"
                  type="number"
                  step="0.01"
                  min={0.1}
                  placeholder="Height in inches"
                  value={heightInches}
                  onChange={(e) => {
                    setHeightInches(parseNumInput(e.target.value, 0));
                    setManualUnitPrice(null);
                  }}
                  required
                />
              </div>

              {hasSize ? (
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:grid-cols-3 items-end">
                  <Input
                    label={isSuperAdmin ? 'Price per Sq.Ft (₹) *' : 'Price per Sq.Ft (₹) — Fixed Rate'}
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    disabled={!isSuperAdmin}
                    value={effectiveRatePerSqFt}
                    onChange={(e) => {
                      if (!isSuperAdmin) return;
                      setRatePerSqFt(parseNumInput(e.target.value, 0));
                      setManualUnitPrice(null);
                    }}
                    required
                  />
                  <div>
                    <p className="text-xs font-medium text-[#64748B]">Converted Area / Piece</p>
                    <p className="mt-1 text-sm font-bold text-[#1E293B]">
                      {roundedSqFt} sq.ft{' '}
                      <span className="font-normal text-xs text-[#64748B]">
                        ({widthInches}&quot; × {heightInches}&quot; ÷ 144)
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#64748B]">Rate per Piece (₹5 Slab)</p>
                    <p className="mt-1 text-base font-bold text-[#2563EB]">
                      {formatINR(unitPrice)}
                      {exactUnitPrice !== unitPrice && (
                        <span className="ml-1.5 text-[11px] font-normal text-[#64748B]">
                          (exact {formatINR(exactUnitPrice)})
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]">
                  Select a Quick Size above or enter Width and Height in inches to reveal the sq.ft rate and ₹5 slab price.
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Input
                  label="Quantity (Pieces) *"
                  type="number"
                  min={1}
                  placeholder="Enter qty"
                  value={quantity}
                  onChange={(e) => setQuantity(parseNumInput(e.target.value, 0))}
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
                {settings.gstEnabled && (
                  <Input
                    label="GST (%)"
                    type="number"
                    step="0.5"
                    min={0}
                    max={28}
                    placeholder="0"
                    value={gstInputValue}
                    onChange={(e) => setCustomGstRate(parseNumInput(e.target.value, 0))}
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
                      placeholder="1"
                      value={inventoryConsumeQty}
                      onChange={(e) => setInventoryConsumeQty(parseNumInput(e.target.value, 0))}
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
                  ? 'Adding this Jumbo print to the selected open job'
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
                  {submitting ? 'Adding...' : 'Add Jumbo to Job'}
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
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCustomerId(nextId);
                      const nextCust = customers.find((c) => c.id === nextId);
                      applyJumboCustomerRate(nextCust);
                    }}
                    required={!quickNewCustomer}
                  >
                    <option value="">-- Select customer ({branchCustomers.length}) --</option>
                    {branchCustomers.map((c) => {
                      const specialCount = Object.keys(c.specialRates || {}).length;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.phone} {c.companyName ? `(${c.companyName})` : ''}
                          {specialCount > 0 ? ` ★ Special (${specialCount})` : ''}
                        </option>
                      );
                    })}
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

          {/* Saved Jumbo & Sq.Ft Presets */}
          {savedJumboPresets.length > 0 && (
            <Card>
              <CardHeader
                title={`Saved Sq.Ft & Jumbo Rates (${savedJumboPresets.length})`}
                subtitle="Click any saved item to load its dimensions or rate"
              />
              <div className="divide-y divide-[#E2E8F0] px-5">
                {savedJumboPresets.map((item) => (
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
                            setManualUnitPrice(isSuperAdmin ? item.defaultUnitPrice : null);
                          } else {
                            if (isSuperAdmin) setRatePerSqFt(item.defaultUnitPrice);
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
        <div className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <Card className="lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <CardHeader
              title={activeJob ? `Job ${activeJob.orderNumber}` : 'Jumbo Job Summary'}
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
                    <JobItemsSummaryList
                      items={activeJobItems}
                      qtyDrafts={qtyDrafts}
                      disabled={submitting || billing}
                      onDraftChange={(id, val) => setQtyDrafts((prev) => ({ ...prev, [id]: val }))}
                      onCommitQty={handleCommitJobItemQty}
                      onRemoveItem={handleRemoveJobItem}
                    />
                  </div>

                  <Input
                    label="Bill Discount (₹)"
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="0.00"
                    value={billDiscountInput}
                    onChange={(e) => setBillDiscount(parseNumInput(e.target.value, 0))}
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
                        placeholder="0.00"
                        value={customPaidAmount}
                        onChange={(e) => setCustomPaidAmount(parseNumInput(e.target.value, 0))}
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
                      {widthInches !== '' && heightInches !== ''
                        ? `${widthInches}" × ${heightInches}" = ${roundedSqFt} sq.ft / pc`
                        : 'Enter width & height in inches'}
                    </p>
                    <p className="text-[#64748B] pt-1">Customer</p>
                    <p className="font-semibold text-[#1E293B]">
                      {quickNewCustomer
                        ? newCust.name || 'Walk-in Customer'
                        : selectedCustomer?.name || 'Not selected'}
                    </p>
                    <p className="text-[#64748B] pt-1">Total Area</p>
                    <p className="font-semibold text-[#2563EB]">
                      {totalSqFt} sq.ft ({numericQty} × {formatINR(unitPrice)})
                    </p>
                    <div className="pt-2 border-t border-[#E2E8F0]">
                      <SummaryQtyControl
                        label="Quantity (Pieces)"
                        value={quantity}
                        onChange={setQuantity}
                        disabled={submitting || billing}
                      />
                    </div>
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
                        placeholder="0.00"
                        value={customPaidAmount}
                        onChange={(e) => setCustomPaidAmount(parseNumInput(e.target.value, 0))}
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
