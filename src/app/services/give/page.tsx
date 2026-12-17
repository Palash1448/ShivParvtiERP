'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, FileDown, ListPlus, Plus, Receipt, Search, Trash2, UserPlus } from 'lucide-react';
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
  uid,
  updateOpenJobItems,
} from '@/lib/firestore-service';
import { calculateOrderTotals, formatINR, todayIST } from '@/lib/format';
import { RATE_CARD_CATEGORIES } from '@/lib/seed-data';
import {
  ORDER_STATUSES,
  PAYMENT_MODES,
  SERVICE_CATEGORIES,
  type OrderLineItem,
  type OrderStatus,
  type PaymentMode,
  type ProductPricingConfig,
  type ServiceGroup,
} from '@/types/erp';

function GiveServiceContent() {
  const searchParams = useSearchParams();
  const initialServiceId = searchParams.get('service') || '';
  const initialCustomerId = searchParams.get('customerId') || '';
  const initialJobId = searchParams.get('jobId') || '';

  const { profile, isSuperAdmin } = useAuth();
  const { branches, customers, employees, inventory, invoices, orders, settings, activeBranchFilter } =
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
  const [printSide, setPrintSide] = useState<'single' | 'both'>('single');
  const [discount, setDiscount] = useState<number>(0);
  const [customGstRate, setCustomGstRate] = useState<number | null>(null);
  const effectiveGstRate = settings.gstEnabled
    ? (customGstRate ?? settings.defaultGstRate ?? 18)
    : 0;
  const [specifications, setSpecifications] = useState('');
  const [instantPaid, setInstantPaid] = useState(true);
  const [customPaidAmount, setCustomPaidAmount] = useState<number>(0);
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Delivered');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [inventoryConsumeQty, setInventoryConsumeQty] = useState<number>(1);

  const [activeJobId, setActiveJobId] = useState(initialJobId);
  const [billDiscount, setBillDiscount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [billing, setBilling] = useState(false);
  const [jobNotice, setJobNotice] = useState<string | null>(null);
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

  const categoryTabs = useMemo(() => {
    const present = new Set(
      servicesCatalog.map((s) => s.category || s.serviceGroup)
    );
    const ordered: string[] = RATE_CARD_CATEGORIES.filter((c) => present.has(c));
    for (const c of present) {
      if (!ordered.includes(c)) ordered.push(c);
    }
    return ordered;
  }, [servicesCatalog]);

  const visibleServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return servicesCatalog.filter((svc) => {
      const cat = svc.category || svc.serviceGroup;
      if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
      if (q) {
        return (
          (svc.code || '').toLowerCase() === q ||
          (svc.code || '').toLowerCase().includes(q) ||
          svc.productName.toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          svc.defaultMaterial.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [servicesCatalog, categoryFilter, serviceSearch]);

  const groupedServices = useMemo(() => {
    const groups = new Map<string, ProductPricingConfig[]>();
    for (const svc of visibleServices) {
      const cat = svc.category || svc.serviceGroup;
      const list = groups.get(cat) || [];
      list.push(svc);
      groups.set(cat, list);
    }
    return Array.from(groups.entries());
  }, [visibleServices]);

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
    if (!serviceName.trim()) {
      setError('Select a service or enter a custom service name.');
      return;
    }

    setError(null);
    setJobNotice(null);
    setSubmitting(true);

    try {
      const lineTotal = Math.round(Math.max(1, quantity) * Math.max(0, unitPrice) * 100) / 100;
      const newItem: OrderLineItem = {
        id: uid('item'),
        serviceGroup,
        productName: serviceName.trim(),
        quantity: Math.max(1, quantity),
        unitPrice: Math.max(0, unitPrice),
        lineTotal,
        specifications,
        materialDetails,
        printingDetails:
          printSide === 'both'
            ? `Both Side (counted as 1 page · ${unitLabel})`
            : `Single Side (${unitLabel})`,
      };

      if (activeJob) {
        await updateOpenJobItems({
          job: activeJob,
          items: [...activeJobItems, newItem],
          discount: effectiveBillDiscount,
          gstRate: effectiveGstRate,
        });
        setJobNotice(`Added "${newItem.productName}" to Job ${activeJob.orderNumber}.`);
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
          internalNotes: 'Created via Give Service (open job)',
          orderPrefix: settings.orderPrefix || 'ORD',
          actor: profile,
        });

        setActiveJobId(created.orderId);
        setBillDiscount(discount);
        setCompletedResult(null);
        setJobNotice(
          `Job ${created.orderNumber} created! Add more services if needed, then click Create Bill.`
        );
      }

      setQuantity(1);
      setPrintSide('single');
      setDiscount(0);
      setSpecifications('');
      setNewCust({ name: '', phone: '', companyName: '', address: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update job');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectBill = async () => {
    if (!profile) return;
    if (!serviceName.trim()) {
      setError('Select a service or enter a custom service name.');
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

      const res = await createOrderWithSideEffects({
        branchId,
        branchName,
        customerId: cust.custId,
        customerName: cust.custName,
        customerPhone: cust.custPhone,
        customerCompany: cust.custCompany,
        customerAddress: cust.custAddress,
        serviceGroup,
        productName: serviceName.trim(),
        quantity: Math.max(1, quantity),
        specifications,
        materialDetails,
        printingDetails:
          printSide === 'both'
            ? `Both Side (counted as 1 page · ${unitLabel})`
            : `Single Side (${unitLabel})`,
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
        internalNotes: 'Direct Bill via Give Service',
        orderPrefix: settings.orderPrefix || 'ORD',
        invoicePrefix: settings.invoicePrefix || 'INV',
        actor: profile,
      });

      setCompletedResult({
        orderNumber: res.orderNumber,
        invoiceId: res.invoiceId,
        invoiceNumber: res.invoiceNumber,
        customerName: cust.custName,
        serviceLabel: `${serviceName.trim()} × ${quantity}${printSide === 'both' ? ' (Both Side · 1 pg/sheet)' : ''}`,
        totalAmount: previewTotals.totalAmount,
      });
      setQuantity(1);
      setPrintSide('single');
      setDiscount(0);
      setSpecifications('');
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
        serviceLabel: `${activeJobItems.length} item(s)`,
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
      title="Give Service"
      subtitle="Select a customer and provide Xerox, printing, lamination, or custom services"
      actions={
        isSuperAdmin ? (
          <Link href="/services">
            <Button size="sm" variant="outline">
              <ListPlus className="size-4" />
              Add Services
            </Button>
          </Link>
        ) : undefined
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

          {/* 1. Select Customer */}
          <Card>
            <CardHeader
              title={activeJob ? `1. Job Customer (${activeJob.orderNumber})` : '1. Select Customer'}
              subtitle={
                activeJob
                  ? 'Adding more services to this customer’s open job'
                  : 'Pick an existing customer or add a walk-in customer inline'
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
              <div className="p-5 text-sm">
                <p className="font-semibold text-[#1E293B]">{activeJob.customerName}</p>
                {activeJob.customerPhone && (
                  <p className="text-xs text-[#64748B]">{activeJob.customerPhone}</p>
                )}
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
              </div>
            )}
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', ...categoryTabs] as const).map((cat) => (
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
                        {cat === 'all' ? `All (${servicesCatalog.length})` : cat}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 size-4 text-[#64748B]" />
                    <input
                      type="text"
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Search by code (e.g. 1, 41, 74) or name (e.g. ZX BW, Lamination)..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-5 max-h-125 overflow-y-auto pr-1">
                    {groupedServices.map(([categoryName, items]) => (
                      <div key={categoryName} className="space-y-2">
                        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1">
                          <h4 className="text-xs font-bold uppercase tracking-wide text-[#1E293B]">
                            {categoryName}
                          </h4>
                          <span className="text-[11px] text-[#64748B]">{items.length} items</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                          {items.map((svc) => {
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
                                  <div className="min-w-0">
                                    {svc.code && (
                                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-[#475569] mb-1">
                                        #{svc.code}
                                      </span>
                                    )}
                                    <p className="text-sm font-semibold text-[#1E293B] truncate">
                                      {svc.productName}
                                    </p>
                                  </div>
                                  <Badge tone={active ? 'blue' : 'slate'}>
                                    {svc.defaultUnitPrice > 0
                                      ? formatINR(svc.defaultUnitPrice)
                                      : 'Custom'}
                                  </Badge>
                                </div>
                                <p className="mt-1 text-[11px] text-[#64748B]">
                                  {svc.unitLabel || 'per unit'}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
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

              {/* Print Side + Quantity & Rate details */}
              <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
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
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {!activeJob && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting || billing}
                    onClick={handleDirectBill}
                  >
                    <Receipt className="size-4" />
                    {billing ? 'Creating Direct Bill...' : 'Direct Bill'}
                  </Button>
                )}
                <Button type="submit" disabled={submitting || billing}>
                  <Plus className="size-4" />
                  {submitting
                    ? 'Saving Job...'
                    : activeJob
                    ? 'Add Service to Job'
                    : 'Create Job (Add More Before Bill)'}
                </Button>
              </div>
            </div>
          </Card>
        </form>

        {/* Right Column: Active Job Items & Create Bill */}
        <div className="space-y-6">
          <Card className="sticky top-20">
            <CardHeader
              title={activeJob ? `Job ${activeJob.orderNumber}` : 'Job & Bill Summary'}
              subtitle={
                activeJob
                  ? 'Add more items on the left or click Create Bill when finished'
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
                              {item.printingDetails?.includes('Both Side') ? ' · Both Side (1 pg)' : ''}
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
                    <p className="text-[#64748B]">Customer</p>
                    <p className="font-semibold text-[#1E293B]">
                      {quickNewCustomer
                        ? newCust.name || 'Walk-in Customer'
                        : selectedCustomer?.name || 'Not selected'}
                    </p>
                    <p className="text-[#64748B] pt-1">Next Item to Add</p>
                    <p className="font-semibold text-[#2563EB]">
                      {serviceName || 'None'} × {quantity}
                      {printSide === 'both' ? ' (Both Side · 1 pg)' : ''}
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
                    Use <strong>Create Job</strong> if the customer may add more items, or click{' '}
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
