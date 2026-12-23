import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage, withSecondaryAuth } from './firebase';
import {
  DEFAULT_ROLE_PERMISSIONS,
  STOCK_DEDUCTING_STATUSES,
  toAuthEmail,
  type ActivityLog,
  type AppNotification,
  type Branch,
  type BusinessSettings,
  type Customer,
  type Employee,
  type Expense,
  type InventoryItem,
  type Invoice,
  type Order,
  type OrderLineItem,
  type OrderStatus,
  type Payment,
  type PaymentMode,
  type PermissionKey,
  type StockMovement,
  type StockMovementType,
  type StockTransfer,
  type UserProfile,
  type UserRole,
} from '@/types/erp';
import { calculateOrderTotals, derivePaymentStatus, todayIST } from './format';
import { buildDemoSeedDataset, DEFAULT_BRANCHES, DEFAULT_SETTINGS } from './seed-data';

function requireDb() {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  return db;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function subscribeBranchCollection<T extends { id: string }>(
  collectionName: string,
  isSuperAdmin: boolean,
  branchId: string | null,
  onData: (items: T[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, collectionName);
  const q = isSuperAdmin
    ? query(colRef)
    : query(colRef, where('branchId', '==', branchId || '__none__'));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export function subscribeStockTransfers(
  isSuperAdmin: boolean,
  branchId: string | null,
  onData: (items: StockTransfer[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, 'stock_transfers');
  if (isSuperAdmin) {
    return onSnapshot(
      colRef,
      (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as StockTransfer), id: d.id }))),
      (err) => onError?.(err)
    );
  }

  let outgoing: StockTransfer[] = [];
  let incoming: StockTransfer[] = [];
  const emit = () => {
    const merged = new Map<string, StockTransfer>();
    for (const t of [...outgoing, ...incoming]) merged.set(t.id, t);
    onData(Array.from(merged.values()));
  };

  const unsub1 = onSnapshot(
    query(colRef, where('fromBranchId', '==', branchId || '__none__')),
    (snap) => {
      outgoing = snap.docs.map((d) => ({ ...(d.data() as StockTransfer), id: d.id }));
      emit();
    },
    (err) => onError?.(err)
  );
  const unsub2 = onSnapshot(
    query(colRef, where('toBranchId', '==', branchId || '__none__')),
    (snap) => {
      incoming = snap.docs.map((d) => ({ ...(d.data() as StockTransfer), id: d.id }));
      emit();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export function subscribeNotifications(
  isSuperAdmin: boolean,
  branchId: string | null,
  onData: (items: AppNotification[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, 'notifications');
  const q = isSuperAdmin
    ? query(colRef)
    : query(colRef, where('branchId', 'in', ['all', branchId || '__none__']));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function logActivity(entry: Omit<ActivityLog, 'id' | 'createdAt'>) {
  const firestore = requireDb();
  const id = uid('act');
  await setDoc(doc(firestore, 'activity_logs', id), {
    ...entry,
    id,
    createdAt: new Date().toISOString(),
  });
}

export async function createNotification(entry: Omit<AppNotification, 'id' | 'createdAt' | 'readBy'>) {
  const firestore = requireDb();
  const id = uid('notif');
  await setDoc(doc(firestore, 'notifications', id), {
    ...entry,
    id,
    readBy: [],
    createdAt: new Date().toISOString(),
  });
}

export async function markNotificationRead(notificationId: string, userUid: string, currentReadBy: string[]) {
  if (currentReadBy.includes(userUid)) return;
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'notifications', notificationId), {
    readBy: [...currentReadBy, userUid],
  });
}

export async function markAllNotificationsRead(notifications: AppNotification[], userUid: string) {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  let count = 0;
  for (const n of notifications) {
    if (!n.readBy.includes(userUid)) {
      batch.update(doc(firestore, 'notifications', n.id), {
        readBy: [...n.readBy, userUid],
      });
      count++;
    }
  }
  if (count > 0) await batch.commit();
}

export async function saveCustomer(customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const id = existingId || uid('cust');
  if (existingId) {
    await updateDoc(doc(firestore, 'customers', id), {
      ...customer,
      updatedAt: now,
    });
    return id;
  }
  await setDoc(doc(firestore, 'customers', id), {
    ...customer,
    id,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export interface CreateOrderInput {
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerCompany?: string;
  customerAddress?: string;
  serviceGroup: Order['serviceGroup'];
  productName: string;
  quantity: number;
  specifications: string;
  materialDetails: string;
  printingDetails: string;
  designRequirements: string;
  unitPrice: number;
  discount: number;
  gstRate: number;
  advancePayment: number;
  paymentMode: PaymentMode;
  orderDate: string;
  expectedDeliveryDate: string;
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  orderStatus: OrderStatus;
  inventoryItemId?: string;
  inventoryConsumeQty?: number;
  internalNotes: string;
  orderPrefix: string;
  invoicePrefix: string;
  actor: UserProfile;
}

export async function createOrderWithSideEffects(input: CreateOrderInput) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const stamp = todayIST(0).replace(/-/g, '').slice(2);
  const rand = String(Math.floor(100 + Math.random() * 900));
  const orderId = uid('ord');
  const orderNumber = `${input.orderPrefix || 'ORD'}-${stamp}-${rand}`;
  const invoiceId = uid('invdoc');
  const invoiceNumber = `${input.invoicePrefix || 'INV'}-${stamp}-${rand}`;

  const totals = calculateOrderTotals({
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    discount: input.discount,
    gstRate: input.gstRate,
    advancePayment: input.advancePayment,
  });

  const shouldDeduct =
    Boolean(input.inventoryItemId) &&
    Number(input.inventoryConsumeQty) > 0 &&
    STOCK_DEDUCTING_STATUSES.includes(input.orderStatus);

  let lowStockTriggered: { itemName: string; newQty: number; minStock: number; unit: string } | null = null;

  await runTransaction(firestore, async (tx) => {
    const isRealCustomer = Boolean(input.customerId && input.customerId !== 'walk-in');
    const custRef = isRealCustomer ? doc(firestore, 'customers', input.customerId) : null;
    const custSnap = custRef ? await tx.get(custRef) : null;

    let invSnap = null;
    let invRef = null;
    if (shouldDeduct && input.inventoryItemId) {
      invRef = doc(firestore, 'inventory', input.inventoryItemId);
      invSnap = await tx.get(invRef);
    }

    const empRef =
      input.assignedEmployeeId && input.assignedEmployeeId.startsWith('emp')
        ? doc(firestore, 'employees', input.assignedEmployeeId)
        : null;
    const empSnap = empRef ? await tx.get(empRef) : null;

    const orderDoc: Order = {
      id: orderId,
      orderNumber,
      branchId: input.branchId,
      branchName: input.branchName,
      customerId: input.customerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerCompany: input.customerCompany || '',
      serviceGroup: input.serviceGroup,
      productCategory: input.serviceGroup,
      productName: input.productName,
      quantity: input.quantity,
      specifications: input.specifications,
      materialDetails: input.materialDetails,
      printingDetails: input.printingDetails,
      designRequirements: input.designRequirements,
      unitPrice: input.unitPrice,
      discount: totals.discount,
      gstRate: totals.gstRate,
      gstAmount: totals.gstAmount,
      subtotal: totals.subtotal,
      totalAmount: totals.totalAmount,
      advancePayment: totals.advancePayment,
      paidAmount: totals.paidAmount,
      remainingBalance: totals.remainingBalance,
      paymentStatus: totals.paymentStatus,
      orderStatus: input.orderStatus,
      orderDate: input.orderDate,
      expectedDeliveryDate: input.expectedDeliveryDate,
      assignedEmployeeId: input.assignedEmployeeId,
      assignedEmployeeName: input.assignedEmployeeName,
      inventoryItemId: input.inventoryItemId || '',
      inventoryConsumeQty: Number(input.inventoryConsumeQty) || 0,
      stockDeducted: shouldDeduct && Boolean(invSnap?.exists()),
      internalNotes: input.internalNotes,
      createdById: input.actor.uid,
      createdByName: input.actor.name,
      createdAt: now,
      updatedAt: now,
    };

    tx.set(doc(firestore, 'orders', orderId), orderDoc);

    const invoiceDoc: Invoice = {
      id: invoiceId,
      invoiceNumber,
      orderId,
      orderNumber,
      branchId: input.branchId,
      branchName: input.branchName,
      customerId: input.customerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerCompany: input.customerCompany || '',
      customerAddress: input.customerAddress || '',
      productName: input.productName,
      serviceGroup: input.serviceGroup,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      subtotal: totals.subtotal,
      discount: totals.discount,
      gstRate: totals.gstRate,
      gstAmount: totals.gstAmount,
      totalAmount: totals.totalAmount,
      paidAmount: totals.paidAmount,
      remainingBalance: totals.remainingBalance,
      paymentStatus: totals.paymentStatus,
      issuedAt: input.orderDate,
      createdByName: input.actor.name,
    };
    tx.set(doc(firestore, 'invoices', invoiceId), invoiceDoc);

    if (totals.advancePayment > 0) {
      const paymentId = uid('pay');
      const paymentDoc: Payment = {
        id: paymentId,
        branchId: input.branchId,
        orderId,
        orderNumber,
        invoiceId,
        invoiceNumber,
        customerId: input.customerId,
        customerName: input.customerName,
        amount: totals.advancePayment,
        mode: input.paymentMode,
        referenceNo: '',
        notes: 'Advance payment at order creation',
        receivedById: input.actor.uid,
        receivedByName: input.actor.name,
        paidAt: now,
      };
      tx.set(doc(firestore, 'payments', paymentId), paymentDoc);
    }

    if (custRef && custSnap?.exists()) {
      const c = custSnap.data() as Customer;
      tx.update(custRef, {
        totalOrders: (c.totalOrders || 0) + 1,
        totalPurchaseAmount: Math.round(((c.totalPurchaseAmount || 0) + totals.totalAmount) * 100) / 100,
        outstandingBalance: Math.round(((c.outstandingBalance || 0) + totals.remainingBalance) * 100) / 100,
        updatedAt: now,
      });
    }

    if (empRef && empSnap?.exists()) {
      const emp = empSnap.data() as Employee;
      tx.update(empRef, {
        salesHandledCount: (emp.salesHandledCount || 0) + 1,
        totalSalesAmount: Math.round(((emp.totalSalesAmount || 0) + totals.totalAmount) * 100) / 100,
        lastActiveAt: now,
      });
    }

    if (shouldDeduct && invRef && invSnap?.exists()) {
      const inv = invSnap.data() as InventoryItem;
      const consumeQty = Number(input.inventoryConsumeQty) || 0;
      const newQty = Math.max(0, inv.quantity - consumeQty);
      tx.update(invRef, {
        quantity: newQty,
        updatedAt: now,
        updatedBy: input.actor.name,
      });
      const movId = uid('sm');
      const movement: StockMovement = {
        id: movId,
        branchId: input.branchId,
        inventoryId: inv.id,
        itemName: inv.name,
        sku: inv.sku,
        type: 'order_deduction',
        quantityDelta: -consumeQty,
        previousQty: inv.quantity,
        newQty,
        referenceId: orderNumber,
        note: `Auto-deducted for ${orderNumber}`,
        performedById: input.actor.uid,
        performedByName: input.actor.name,
        createdAt: now,
      };
      tx.set(doc(firestore, 'stock_movements', movId), movement);
      if (newQty <= inv.minStockLevel) {
        lowStockTriggered = {
          itemName: inv.name,
          newQty,
          minStock: inv.minStockLevel,
          unit: inv.unit,
        };
      }
    }
  });

  await createNotification({
    branchId: input.branchId,
    targetRole: 'all',
    type: 'new_order',
    title: `New Order ${orderNumber}`,
    message: `${input.customerName} ordered ${input.quantity} ${input.productName} (${input.branchName}).`,
    link: '/orders',
  });

  if (lowStockTriggered) {
    const l = lowStockTriggered as { itemName: string; newQty: number; minStock: number; unit: string };
    await createNotification({
      branchId: input.branchId,
      targetRole: 'all',
      type: 'low_stock',
      title: `Low Stock: ${l.itemName}`,
      message: `${input.branchName} has ${l.newQty} ${l.unit} remaining (min ${l.minStock}).`,
      link: '/inventory',
    });
  }

  await logActivity({
    branchId: input.branchId,
    userId: input.actor.uid,
    userName: input.actor.name,
    action: 'Created Order',
    entityType: 'order',
    entityId: orderNumber,
    details: `${input.productName} x ${input.quantity} for ${input.customerName}`,
  });

  return { orderId, orderNumber, invoiceId, invoiceNumber };
}

export function getJobItems(job: Order): OrderLineItem[] {
  if (job.items && job.items.length > 0) return job.items;
  return [
    {
      id: `${job.id}-1`,
      serviceGroup: job.serviceGroup,
      productName: job.productName,
      quantity: job.quantity,
      unitPrice: job.unitPrice,
      lineTotal: Math.round(job.quantity * job.unitPrice * 100) / 100,
      specifications: job.specifications,
      materialDetails: job.materialDetails,
      printingDetails: job.printingDetails,
    },
  ];
}

function summarizeJobItems(items: OrderLineItem[]) {
  const first = items[0];
  const totalQty = items.reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0);
  const subtotal = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  const productName =
    items.length === 1 ? first.productName : `${first.productName} (+${items.length - 1} more)`;
  const unitPrice = items.length === 1 ? first.unitPrice : Math.round((subtotal / totalQty) * 100) / 100;
  const specifications = items
    .map((i) => `${i.productName} × ${i.quantity}${i.specifications ? ` (${i.specifications})` : ''}`)
    .join('; ');
  return { first, totalQty, subtotal, productName, unitPrice, specifications };
}

export async function createOpenJob(input: {
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerCompany?: string;
  customerAddress?: string;
  item: OrderLineItem;
  discount: number;
  gstRate: number;
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  inventoryItemId?: string;
  inventoryConsumeQty?: number;
  internalNotes: string;
  orderPrefix: string;
  actor: UserProfile;
}) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const today = todayIST(0);
  const stamp = today.replace(/-/g, '').slice(2);
  const rand = String(Math.floor(100 + Math.random() * 900));
  const orderId = uid('job');
  const orderNumber = `${input.orderPrefix || 'ORD'}-${stamp}-${rand}`;

  const items = [input.item];
  const summary = summarizeJobItems(items);
  const totals = calculateOrderTotals({
    quantity: summary.totalQty,
    unitPrice: summary.unitPrice,
    subtotalOverride: summary.subtotal,
    discount: input.discount,
    gstRate: input.gstRate,
    advancePayment: 0,
  });

  const jobDoc: Order = {
    id: orderId,
    orderNumber,
    branchId: input.branchId,
    branchName: input.branchName,
    customerId: input.customerId,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerCompany: input.customerCompany || '',
    customerAddress: input.customerAddress || '',
    billed: false,
    items,
    serviceGroup: input.item.serviceGroup,
    productCategory: input.item.serviceGroup,
    productName: summary.productName,
    quantity: summary.totalQty,
    specifications: summary.specifications,
    materialDetails: input.item.materialDetails || '',
    printingDetails: input.item.printingDetails || '',
    designRequirements: '',
    unitPrice: summary.unitPrice,
    discount: totals.discount,
    gstRate: totals.gstRate,
    gstAmount: totals.gstAmount,
    subtotal: totals.subtotal,
    totalAmount: totals.totalAmount,
    advancePayment: 0,
    paidAmount: 0,
    remainingBalance: totals.totalAmount,
    paymentStatus: 'unpaid',
    orderStatus: 'Processing',
    orderDate: today,
    expectedDeliveryDate: today,
    assignedEmployeeId: input.assignedEmployeeId,
    assignedEmployeeName: input.assignedEmployeeName,
    inventoryItemId: input.inventoryItemId || '',
    inventoryConsumeQty: Number(input.inventoryConsumeQty) || 0,
    stockDeducted: false,
    internalNotes: input.internalNotes,
    createdById: input.actor.uid,
    createdByName: input.actor.name,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(firestore, 'orders', orderId), jobDoc);
  return { orderId, orderNumber, job: jobDoc };
}

export async function updateOpenJobItems(params: {
  job: Order;
  items: OrderLineItem[];
  discount: number;
  gstRate: number;
}) {
  const firestore = requireDb();
  if (params.items.length === 0) {
    throw new Error('Job must have at least one item.');
  }
  const now = new Date().toISOString();
  const summary = summarizeJobItems(params.items);
  const totals = calculateOrderTotals({
    quantity: summary.totalQty,
    unitPrice: summary.unitPrice,
    subtotalOverride: summary.subtotal,
    discount: params.discount,
    gstRate: params.gstRate,
    advancePayment: 0,
  });

  await updateDoc(doc(firestore, 'orders', params.job.id), {
    items: params.items,
    serviceGroup: summary.first.serviceGroup,
    productCategory: summary.first.serviceGroup,
    productName: summary.productName,
    quantity: summary.totalQty,
    specifications: summary.specifications,
    unitPrice: summary.unitPrice,
    discount: totals.discount,
    gstRate: totals.gstRate,
    gstAmount: totals.gstAmount,
    subtotal: totals.subtotal,
    totalAmount: totals.totalAmount,
    remainingBalance: totals.totalAmount,
    updatedAt: now,
  });
}

export async function createBillForJob(params: {
  job: Order;
  discount: number;
  gstRate: number;
  paidAmount: number;
  paymentMode: PaymentMode;
  orderStatus: OrderStatus;
  invoicePrefix: string;
  actor: UserProfile;
}) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const today = todayIST(0);
  const stamp = today.replace(/-/g, '').slice(2);
  const rand = String(Math.floor(100 + Math.random() * 900));
  const invoiceId = uid('invdoc');
  const invoiceNumber = `${params.invoicePrefix || 'INV'}-${stamp}-${rand}`;

  const items = getJobItems(params.job);
  const summary = summarizeJobItems(items);
  const totals = calculateOrderTotals({
    quantity: summary.totalQty,
    unitPrice: summary.unitPrice,
    subtotalOverride: summary.subtotal,
    discount: params.discount,
    gstRate: params.gstRate,
    advancePayment: params.paidAmount,
  });

  const shouldDeduct =
    !params.job.stockDeducted &&
    Boolean(params.job.inventoryItemId) &&
    Number(params.job.inventoryConsumeQty) > 0 &&
    STOCK_DEDUCTING_STATUSES.includes(params.orderStatus);

  await runTransaction(firestore, async (tx) => {
    const jobRef = doc(firestore, 'orders', params.job.id);
    const isRealCustomer = Boolean(params.job.customerId && params.job.customerId !== 'walk-in');
    const custRef = isRealCustomer ? doc(firestore, 'customers', params.job.customerId) : null;
    const custSnap = custRef ? await tx.get(custRef) : null;

    let invRef = null;
    let invSnap = null;
    if (shouldDeduct && params.job.inventoryItemId) {
      invRef = doc(firestore, 'inventory', params.job.inventoryItemId);
      invSnap = await tx.get(invRef);
    }

    const empRef =
      params.job.assignedEmployeeId && params.job.assignedEmployeeId.startsWith('emp')
        ? doc(firestore, 'employees', params.job.assignedEmployeeId)
        : null;
    const empSnap = empRef ? await tx.get(empRef) : null;

    tx.update(jobRef, {
      billed: true,
      items,
      productName: summary.productName,
      quantity: summary.totalQty,
      specifications: summary.specifications,
      unitPrice: summary.unitPrice,
      discount: totals.discount,
      gstRate: totals.gstRate,
      gstAmount: totals.gstAmount,
      subtotal: totals.subtotal,
      totalAmount: totals.totalAmount,
      advancePayment: totals.advancePayment,
      paidAmount: totals.paidAmount,
      remainingBalance: totals.remainingBalance,
      paymentStatus: totals.paymentStatus,
      orderStatus: params.orderStatus,
      stockDeducted: params.job.stockDeducted || (shouldDeduct && Boolean(invSnap?.exists())),
      updatedAt: now,
    });

    const invoiceDoc: Invoice = {
      id: invoiceId,
      invoiceNumber,
      orderId: params.job.id,
      orderNumber: params.job.orderNumber,
      branchId: params.job.branchId,
      branchName: params.job.branchName,
      customerId: params.job.customerId,
      customerName: params.job.customerName,
      customerPhone: params.job.customerPhone,
      customerCompany: params.job.customerCompany || '',
      customerAddress: params.job.customerAddress || '',
      productName: summary.productName,
      serviceGroup: summary.first.serviceGroup,
      items,
      quantity: summary.totalQty,
      unitPrice: summary.unitPrice,
      subtotal: totals.subtotal,
      discount: totals.discount,
      gstRate: totals.gstRate,
      gstAmount: totals.gstAmount,
      totalAmount: totals.totalAmount,
      paidAmount: totals.paidAmount,
      remainingBalance: totals.remainingBalance,
      paymentStatus: totals.paymentStatus,
      issuedAt: today,
      createdByName: params.actor.name,
    };
    tx.set(doc(firestore, 'invoices', invoiceId), invoiceDoc);

    if (totals.paidAmount > 0) {
      const paymentId = uid('pay');
      const paymentDoc: Payment = {
        id: paymentId,
        branchId: params.job.branchId,
        orderId: params.job.id,
        orderNumber: params.job.orderNumber,
        invoiceId,
        invoiceNumber,
        customerId: params.job.customerId,
        customerName: params.job.customerName,
        amount: totals.paidAmount,
        mode: params.paymentMode,
        referenceNo: '',
        notes: 'Payment at bill creation',
        receivedById: params.actor.uid,
        receivedByName: params.actor.name,
        paidAt: now,
      };
      tx.set(doc(firestore, 'payments', paymentId), paymentDoc);
    }

    if (custRef && custSnap?.exists()) {
      const c = custSnap.data() as Customer;
      tx.update(custRef, {
        totalOrders: (c.totalOrders || 0) + 1,
        totalPurchaseAmount:
          Math.round(((c.totalPurchaseAmount || 0) + totals.totalAmount) * 100) / 100,
        outstandingBalance:
          Math.round(((c.outstandingBalance || 0) + totals.remainingBalance) * 100) / 100,
        updatedAt: now,
      });
    }

    if (empRef && empSnap?.exists()) {
      const emp = empSnap.data() as Employee;
      tx.update(empRef, {
        salesHandledCount: (emp.salesHandledCount || 0) + 1,
        totalSalesAmount:
          Math.round(((emp.totalSalesAmount || 0) + totals.totalAmount) * 100) / 100,
        lastActiveAt: now,
      });
    }

    if (shouldDeduct && invRef && invSnap?.exists()) {
      const inv = invSnap.data() as InventoryItem;
      const consumeQty = Number(params.job.inventoryConsumeQty) || 0;
      const newQty = Math.max(0, inv.quantity - consumeQty);
      tx.update(invRef, {
        quantity: newQty,
        updatedAt: now,
        updatedBy: params.actor.name,
      });
      const movId = uid('sm');
      const movement: StockMovement = {
        id: movId,
        branchId: params.job.branchId,
        inventoryId: inv.id,
        itemName: inv.name,
        sku: inv.sku,
        type: 'order_deduction',
        quantityDelta: -consumeQty,
        previousQty: inv.quantity,
        newQty,
        referenceId: params.job.orderNumber,
        note: `Auto-deducted for ${params.job.orderNumber}`,
        performedById: params.actor.uid,
        performedByName: params.actor.name,
        createdAt: now,
      };
      tx.set(doc(firestore, 'stock_movements', movId), movement);
    }
  });

  await createNotification({
    branchId: params.job.branchId,
    targetRole: 'all',
    type: 'new_order',
    title: `Bill ${invoiceNumber} Created`,
    message: `${params.job.customerName} billed ${items.length} item(s) (${params.job.orderNumber}).`,
    link: '/billing',
  });

  await logActivity({
    branchId: params.job.branchId,
    userId: params.actor.uid,
    userName: params.actor.name,
    action: 'Created Bill',
    entityType: 'invoice',
    entityId: invoiceNumber,
    details: `${params.job.orderNumber} (${items.length} items) · ₹${totals.totalAmount}`,
  });

  return {
    orderId: params.job.id,
    orderNumber: params.job.orderNumber,
    invoiceId,
    invoiceNumber,
    totalAmount: totals.totalAmount,
  };
}

export async function updateOrderStatus(order: Order, nextStatus: OrderStatus, actor: UserProfile) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const shouldDeductNow =
    !order.stockDeducted &&
    Boolean(order.inventoryItemId) &&
    Number(order.inventoryConsumeQty) > 0 &&
    STOCK_DEDUCTING_STATUSES.includes(nextStatus);

  let lowStockTriggered: { itemName: string; newQty: number; minStock: number; unit: string } | null = null;

  await runTransaction(firestore, async (tx) => {
    const orderRef = doc(firestore, 'orders', order.id);
    let invSnap = null;
    let invRef = null;
    if (shouldDeductNow && order.inventoryItemId) {
      invRef = doc(firestore, 'inventory', order.inventoryItemId);
      invSnap = await tx.get(invRef);
    }

    const updatePayload: Partial<Order> = {
      orderStatus: nextStatus,
      updatedAt: now,
    };

    if (nextStatus === 'Cancelled' && order.orderStatus !== 'Cancelled') {
      updatePayload.remainingBalance = 0;
    }

    if (shouldDeductNow && invRef && invSnap?.exists()) {
      const inv = invSnap.data() as InventoryItem;
      const consumeQty = Number(order.inventoryConsumeQty) || 0;
      const newQty = Math.max(0, inv.quantity - consumeQty);
      tx.update(invRef, {
        quantity: newQty,
        updatedAt: now,
        updatedBy: actor.name,
      });
      const movId = uid('sm');
      tx.set(doc(firestore, 'stock_movements', movId), {
        id: movId,
        branchId: order.branchId,
        inventoryId: inv.id,
        itemName: inv.name,
        sku: inv.sku,
        type: 'order_deduction',
        quantityDelta: -consumeQty,
        previousQty: inv.quantity,
        newQty,
        referenceId: order.orderNumber,
        note: `Auto-deducted on status "${nextStatus}"`,
        performedById: actor.uid,
        performedByName: actor.name,
        createdAt: now,
      } satisfies StockMovement);

      updatePayload.stockDeducted = true;
      if (newQty <= inv.minStockLevel) {
        lowStockTriggered = { itemName: inv.name, newQty, minStock: inv.minStockLevel, unit: inv.unit };
      }
    }

    tx.update(orderRef, updatePayload);
  });

  if (lowStockTriggered) {
    const l = lowStockTriggered as { itemName: string; newQty: number; minStock: number; unit: string };
    await createNotification({
      branchId: order.branchId,
      targetRole: 'all',
      type: 'low_stock',
      title: `Low Stock: ${l.itemName}`,
      message: `${order.branchName} has ${l.newQty} ${l.unit} remaining (min ${l.minStock}).`,
      link: '/inventory',
    });
  }

  await logActivity({
    branchId: order.branchId,
    userId: actor.uid,
    userName: actor.name,
    action: 'Updated Order Status',
    entityType: 'order',
    entityId: order.orderNumber,
    details: `${order.orderStatus} -> ${nextStatus}`,
  });
}

export async function recordOrderPayment(params: {
  order: Order;
  invoice?: Invoice;
  amount: number;
  mode: PaymentMode;
  referenceNo?: string;
  notes?: string;
  actor: UserProfile;
}) {
  const firestore = requireDb();
  const { order, invoice, amount, mode, referenceNo, notes, actor } = params;
  const cleanAmount = Math.min(order.remainingBalance, Math.max(0, Math.round(amount * 100) / 100));
  if (cleanAmount <= 0) throw new Error('Payment amount must be greater than zero.');

  const now = new Date().toISOString();
  const paymentId = uid('pay');

  await runTransaction(firestore, async (tx) => {
    const orderRef = doc(firestore, 'orders', order.id);
    const orderSnap = await tx.get(orderRef);
    const isRealCustomer = Boolean(order.customerId && order.customerId !== 'walk-in');
    const custRef = isRealCustomer ? doc(firestore, 'customers', order.customerId) : null;
    const custSnap = custRef ? await tx.get(custRef) : null;
    const invRef = invoice ? doc(firestore, 'invoices', invoice.id) : null;

    const currentOrder = (orderSnap.data() as Order) || order;
    const newPaid = Math.round((currentOrder.paidAmount + cleanAmount) * 100) / 100;
    const newBalance = Math.max(0, Math.round((currentOrder.totalAmount - newPaid) * 100) / 100);
    const newStatus = derivePaymentStatus(currentOrder.totalAmount, newPaid);

    tx.update(orderRef, {
      paidAmount: newPaid,
      remainingBalance: newBalance,
      paymentStatus: newStatus,
      updatedAt: now,
    });

    if (invRef) {
      tx.update(invRef, {
        paidAmount: newPaid,
        remainingBalance: newBalance,
        paymentStatus: newStatus,
      });
    }

    if (custRef && custSnap?.exists()) {
      const cust = custSnap.data() as Customer;
      tx.update(custRef, {
        outstandingBalance: Math.max(0, Math.round(((cust.outstandingBalance || 0) - cleanAmount) * 100) / 100),
        updatedAt: now,
      });
    }

    tx.set(doc(firestore, 'payments', paymentId), {
      id: paymentId,
      branchId: order.branchId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      invoiceId: invoice?.id || '',
      invoiceNumber: invoice?.invoiceNumber || '',
      customerId: order.customerId,
      customerName: order.customerName,
      amount: cleanAmount,
      mode,
      referenceNo: referenceNo || '',
      notes: notes || '',
      receivedById: actor.uid,
      receivedByName: actor.name,
      paidAt: now,
    } satisfies Payment);
  });

  await logActivity({
    branchId: order.branchId,
    userId: actor.uid,
    userName: actor.name,
    action: 'Recorded Payment',
    entityType: 'payment',
    entityId: order.orderNumber,
    details: `₹${cleanAmount} via ${mode}`,
  });
}

export async function saveInventoryItem(
  item: Omit<InventoryItem, 'id' | 'updatedAt' | 'updatedBy'>,
  actor: UserProfile,
  existingId?: string
) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const id = existingId || uid('inv');

  if (existingId) {
    await updateDoc(doc(firestore, 'inventory', id), {
      ...item,
      updatedAt: now,
      updatedBy: actor.name,
    });
    return id;
  }

  await setDoc(doc(firestore, 'inventory', id), {
    ...item,
    id,
    updatedAt: now,
    updatedBy: actor.name,
  });

  if (item.quantity > 0) {
    const movId = uid('sm');
    await setDoc(doc(firestore, 'stock_movements', movId), {
      id: movId,
      branchId: item.branchId,
      inventoryId: id,
      itemName: item.name,
      sku: item.sku,
      type: 'stock_in',
      quantityDelta: item.quantity,
      previousQty: 0,
      newQty: item.quantity,
      note: 'Initial inventory opening stock',
      performedById: actor.uid,
      performedByName: actor.name,
      createdAt: now,
    } satisfies StockMovement);
  }
  return id;
}

export async function adjustInventoryStock(params: {
  item: InventoryItem;
  branchName: string;
  type: Extract<StockMovementType, 'stock_in' | 'stock_out' | 'damaged' | 'adjustment'>;
  quantity: number; // positive delta for stock_in, deduction qty for stock_out/damaged, or exact new qty for adjustment
  note: string;
  actor: UserProfile;
}) {
  const firestore = requireDb();
  const { item, branchName, type, quantity, note, actor } = params;
  const now = new Date().toISOString();
  let finalNewQty = item.quantity;
  let delta = 0;

  await runTransaction(firestore, async (tx) => {
    const itemRef = doc(firestore, 'inventory', item.id);
    const snap = await tx.get(itemRef);
    const curr = snap.exists() ? (snap.data() as InventoryItem) : item;
    const prevQty = curr.quantity;

    if (type === 'stock_in') {
      delta = Math.abs(quantity);
      finalNewQty = prevQty + delta;
    } else if (type === 'stock_out' || type === 'damaged') {
      delta = -Math.min(prevQty, Math.abs(quantity));
      finalNewQty = Math.max(0, prevQty + delta);
    } else {
      finalNewQty = Math.max(0, quantity);
      delta = finalNewQty - prevQty;
    }

    tx.update(itemRef, {
      quantity: finalNewQty,
      updatedAt: now,
      updatedBy: actor.name,
    });

    const movId = uid('sm');
    tx.set(doc(firestore, 'stock_movements', movId), {
      id: movId,
      branchId: item.branchId,
      inventoryId: item.id,
      itemName: item.name,
      sku: item.sku,
      type,
      quantityDelta: delta,
      previousQty: prevQty,
      newQty: finalNewQty,
      note,
      performedById: actor.uid,
      performedByName: actor.name,
      createdAt: now,
    } satisfies StockMovement);
  });

  if (finalNewQty <= item.minStockLevel) {
    await createNotification({
      branchId: item.branchId,
      targetRole: 'all',
      type: 'low_stock',
      title: `Low Stock: ${item.name}`,
      message: `${branchName} has ${finalNewQty} ${item.unit} left (min ${item.minStockLevel}).`,
      link: '/inventory',
    });
  }
}

export async function createStockTransferRequest(params: {
  fromBranch: Branch;
  toBranch: Branch;
  item: InventoryItem;
  quantity: number;
  note: string;
  actor: UserProfile;
  autoComplete?: boolean;
}) {
  const firestore = requireDb();
  const id = uid('tr');
  const now = new Date().toISOString();
  const transfer: StockTransfer = {
    id,
    fromBranchId: params.fromBranch.id,
    fromBranchName: params.fromBranch.name,
    toBranchId: params.toBranch.id,
    toBranchName: params.toBranch.name,
    inventoryId: params.item.id,
    itemName: params.item.name,
    sku: params.item.sku,
    unit: params.item.unit,
    quantity: params.quantity,
    status: 'pending',
    requestedById: params.actor.uid,
    requestedByName: params.actor.name,
    note: params.note,
    createdAt: now,
  };

  await setDoc(doc(firestore, 'stock_transfers', id), transfer);

  if (params.autoComplete && params.actor.role === 'super_admin') {
    await completeStockTransfer(transfer, params.actor);
  } else {
    await createNotification({
      branchId: 'all',
      targetRole: 'super_admin',
      type: 'stock_transfer',
      title: `Stock Transfer Request (${params.item.name})`,
      message: `${params.actor.name} requested ${params.quantity} ${params.item.unit} from ${params.fromBranch.name} to ${params.toBranch.name}.`,
      link: '/transfers',
    });
  }
  return id;
}

export async function completeStockTransfer(transfer: StockTransfer, actor: UserProfile) {
  const firestore = requireDb();
  const now = new Date().toISOString();

  // Find matching SKU in destination branch beforehand
  const destQuery = query(
    collection(firestore, 'inventory'),
    where('branchId', '==', transfer.toBranchId),
    where('sku', '==', transfer.sku)
  );
  const destSnap = await getDocs(destQuery);
  const existingDestDoc = destSnap.docs[0];

  await runTransaction(firestore, async (tx) => {
    const trRef = doc(firestore, 'stock_transfers', transfer.id);
    const srcRef = doc(firestore, 'inventory', transfer.inventoryId);
    const srcSnap = await tx.get(srcRef);
    if (!srcSnap.exists()) throw new Error('Source inventory item no longer exists.');

    const srcItem = srcSnap.data() as InventoryItem;
    if (srcItem.quantity < transfer.quantity) {
      throw new Error(`Insufficient stock in ${transfer.fromBranchName} (available: ${srcItem.quantity}).`);
    }

    const srcNewQty = srcItem.quantity - transfer.quantity;
    tx.update(srcRef, {
      quantity: srcNewQty,
      updatedAt: now,
      updatedBy: actor.name,
    });

    const outMovId = uid('sm');
    tx.set(doc(firestore, 'stock_movements', outMovId), {
      id: outMovId,
      branchId: transfer.fromBranchId,
      inventoryId: srcItem.id,
      itemName: srcItem.name,
      sku: srcItem.sku,
      type: 'transfer_out',
      quantityDelta: -transfer.quantity,
      previousQty: srcItem.quantity,
      newQty: srcNewQty,
      referenceId: transfer.id,
      note: `Transferred to ${transfer.toBranchName}`,
      performedById: actor.uid,
      performedByName: actor.name,
      createdAt: now,
    } as StockMovement);

    if (existingDestDoc) {
      const destRef = doc(firestore, 'inventory', existingDestDoc.id);
      const destSnapTx = await tx.get(destRef);
      const destItem = destSnapTx.data() as InventoryItem;
      const destNewQty = destItem.quantity + transfer.quantity;
      tx.update(destRef, {
        quantity: destNewQty,
        updatedAt: now,
        updatedBy: actor.name,
      });
      const inMovId = uid('sm');
      tx.set(doc(firestore, 'stock_movements', inMovId), {
        id: inMovId,
        branchId: transfer.toBranchId,
        inventoryId: destItem.id,
        itemName: destItem.name,
        sku: destItem.sku,
        type: 'transfer_in',
        quantityDelta: transfer.quantity,
        previousQty: destItem.quantity,
        newQty: destNewQty,
        referenceId: transfer.id,
        note: `Received from ${transfer.fromBranchName}`,
        performedById: actor.uid,
        performedByName: actor.name,
        createdAt: now,
      } satisfies StockMovement);
    } else {
      const newDestId = uid('inv');
      tx.set(doc(firestore, 'inventory', newDestId), {
        ...srcItem,
        id: newDestId,
        branchId: transfer.toBranchId,
        quantity: transfer.quantity,
        updatedAt: now,
        updatedBy: actor.name,
      } satisfies InventoryItem);
      const inMovId = uid('sm');
      tx.set(doc(firestore, 'stock_movements', inMovId), {
        id: inMovId,
        branchId: transfer.toBranchId,
        inventoryId: newDestId,
        itemName: srcItem.name,
        sku: srcItem.sku,
        type: 'transfer_in',
        quantityDelta: transfer.quantity,
        previousQty: 0,
        newQty: transfer.quantity,
        referenceId: transfer.id,
        note: `Received from ${transfer.fromBranchName}`,
        performedById: actor.uid,
        performedByName: actor.name,
        createdAt: now,
      } satisfies StockMovement);
    }

    tx.update(trRef, {
      status: 'completed',
      approvedByName: actor.name,
      completedAt: now,
    });
  });

  await createNotification({
    branchId: transfer.toBranchId,
    targetRole: 'all',
    type: 'stock_transfer',
    title: `Stock Transfer Completed`,
    message: `${transfer.quantity} ${transfer.unit} of ${transfer.itemName} transferred from ${transfer.fromBranchName} to ${transfer.toBranchName}.`,
    link: '/transfers',
  });
}

export async function rejectStockTransfer(transfer: StockTransfer, actor: UserProfile) {
  const firestore = requireDb();
  await updateDoc(doc(firestore, 'stock_transfers', transfer.id), {
    status: 'rejected',
    approvedByName: actor.name,
    completedAt: new Date().toISOString(),
  });
}

export async function uploadReceiptWithFallback(
  branchId: string,
  file: File
): Promise<{ receiptUrl: string; receiptName: string }> {
  if (storage) {
    try {
      const storageRef = ref(storage, `receipts/${branchId}/${Date.now()}-${file.name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      return { receiptUrl: url, receiptName: file.name };
    } catch {
      // Fallback below if Storage bucket isn't enabled on Spark plan
    }
  }

  // Compact client fallback if Storage isn't enabled and file is small
  if (file.size <= 150 * 1024) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    return { receiptUrl: dataUrl, receiptName: file.name };
  }

  return { receiptUrl: '', receiptName: file.name };
}

export async function createExpenseRecord(
  expense: Omit<Expense, 'id' | 'createdAt'>,
  highExpenseThreshold: number,
  actor: UserProfile
) {
  const firestore = requireDb();
  const id = uid('exp');
  const now = new Date().toISOString();
  await setDoc(doc(firestore, 'expenses', id), {
    ...expense,
    id,
    createdAt: now,
  });

  if (expense.amount >= highExpenseThreshold) {
    await createNotification({
      branchId: 'all',
      targetRole: 'super_admin',
      type: 'high_expense',
      title: `High Expense Recorded (₹${expense.amount.toLocaleString('en-IN')})`,
      message: `${expense.branchName}: "${expense.title}" added by ${actor.name}.`,
      link: '/expenses',
    });
  }

  await logActivity({
    branchId: expense.branchId,
    userId: actor.uid,
    userName: actor.name,
    action: 'Recorded Expense',
    entityType: 'expense',
    entityId: id,
    details: `${expense.title} (₹${expense.amount})`,
  });
  return id;
}

export async function createEmployeeWithLogin(params: {
  name: string;
  email: string;
  password?: string;
  phone: string;
  role: UserRole;
  branchId: string;
  permissions: PermissionKey[];
  joiningDate: string;
  active: boolean;
}) {
  const firestore = requireDb();
  const now = new Date().toISOString();
  const authEmail = toAuthEmail(params.email);
  let createdUid = '';

  if (params.password && params.password.length >= 6) {
    createdUid = await withSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, authEmail, params.password!);
      const u = cred.user.uid;
      await signOut(secAuth);
      return u;
    });
  }

  const empId = uid('emp');
  const empDoc: Employee = {
    id: empId,
    ...(createdUid ? { uid: createdUid } : {}),
    name: params.name,
    email: authEmail,
    phone: params.phone,
    role: params.role,
    branchId: params.branchId,
    permissions: params.permissions.length ? params.permissions : DEFAULT_ROLE_PERMISSIONS[params.role],
    active: params.active,
    joiningDate: params.joiningDate,
    salesHandledCount: 0,
    totalSalesAmount: 0,
    lastActiveAt: now,
    createdAt: now,
  };

  await setDoc(doc(firestore, 'employees', empId), empDoc);

  if (createdUid) {
    const profile: UserProfile = {
      uid: createdUid,
      name: params.name,
      email: authEmail,
      phone: params.phone,
      role: params.role,
      branchId: params.role === 'super_admin' ? null : params.branchId,
      permissions: empDoc.permissions,
      active: params.active,
      createdAt: now,
    };
    await setDoc(doc(firestore, 'users', createdUid), profile);
  }

  return empDoc;
}

export async function updateEmployeeAndProfile(employee: Employee, newPassword?: string) {
  const firestore = requireDb();
  let linkedUid = employee.uid;
  const authEmail = toAuthEmail(employee.email);

  if (!linkedUid && newPassword && newPassword.length >= 6) {
    linkedUid = await withSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, authEmail, newPassword);
      const u = cred.user.uid;
      await signOut(secAuth);
      return u;
    });
  }

  const nextEmp: Employee = {
    ...employee,
    email: authEmail,
    ...(linkedUid ? { uid: linkedUid } : {}),
  };
  await updateDoc(doc(firestore, 'employees', employee.id), { ...nextEmp });

  if (linkedUid) {
    const userRef = doc(firestore, 'users', linkedUid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, {
        name: employee.name,
        phone: employee.phone,
        role: employee.role,
        branchId: employee.role === 'super_admin' ? null : employee.branchId,
        permissions: employee.permissions,
        active: employee.active,
      });
    } else {
      const profile: UserProfile = {
        uid: linkedUid,
        name: employee.name,
        email: authEmail,
        phone: employee.phone,
        role: employee.role,
        branchId: employee.role === 'super_admin' ? null : employee.branchId,
        permissions: employee.permissions,
        active: employee.active,
        createdAt: new Date().toISOString(),
      };
      await setDoc(userRef, profile);
    }
  }
}

export async function setBranchLoginCredentials(params: {
  branch: Branch;
  loginId: string;
  password: string;
  representativeName?: string;
  actor: UserProfile;
}) {
  if (params.actor.role !== 'super_admin') {
    throw new Error('Only the Super Admin can set branch login credentials.');
  }
  const cleanLoginId = params.loginId.trim();
  const authEmail = toAuthEmail(cleanLoginId);
  if (!authEmail) {
    throw new Error('Enter a valid branch login ID or email.');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const firestore = requireDb();
  const now = new Date().toISOString();

  let createdUid = '';
  try {
    createdUid = await withSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, authEmail, params.password);
      const u = cred.user.uid;
      await signOut(secAuth);
      return u;
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('email-already-in-use')) {
      throw new Error(
        `Login ID "${cleanLoginId}" is already registered. Enter a new Login ID to replace credentials, or send a password reset email.`
      );
    }
    throw err;
  }

  if (params.branch.loginUid && params.branch.loginUid !== createdUid) {
    const oldUserRef = doc(firestore, 'users', params.branch.loginUid);
    const oldSnap = await getDoc(oldUserRef);
    if (oldSnap.exists()) {
      await updateDoc(oldUserRef, { active: false });
    }
  }

  const repName =
    params.representativeName?.trim() ||
    params.branch.managerName ||
    `${params.branch.name} Representative`;

  const userProfile: UserProfile = {
    uid: createdUid,
    name: repName,
    email: authEmail,
    phone: params.branch.phone || '',
    role: 'branch_manager',
    branchId: params.branch.id,
    permissions: DEFAULT_ROLE_PERMISSIONS.branch_manager,
    active: true,
    createdAt: now,
  };
  await setDoc(doc(firestore, 'users', createdUid), userProfile);

  const empId = uid('emp');
  const empDoc: Employee = {
    id: empId,
    uid: createdUid,
    name: repName,
    email: authEmail,
    phone: params.branch.phone || '',
    role: 'branch_manager',
    branchId: params.branch.id,
    permissions: DEFAULT_ROLE_PERMISSIONS.branch_manager,
    active: true,
    joiningDate: todayIST(0),
    salesHandledCount: 0,
    totalSalesAmount: 0,
    lastActiveAt: now,
    createdAt: now,
  };
  await setDoc(doc(firestore, 'employees', empId), empDoc);

  await setDoc(
    doc(firestore, 'branches', params.branch.id),
    {
      ...params.branch,
      loginId: cleanLoginId,
      loginEmail: authEmail,
      loginUid: createdUid,
    },
    { merge: true }
  );

  await logActivity({
    branchId: params.branch.id,
    userId: params.actor.uid,
    userName: params.actor.name,
    action: 'Set Branch Login',
    entityType: 'branch',
    entityId: params.branch.id,
    details: `Updated branch login ID to ${cleanLoginId}`,
  });

  return { loginId: cleanLoginId, loginEmail: authEmail, loginUid: createdUid };
}

export async function updateBranchLoginPassword(params: {
  branch: Branch;
  currentPassword: string;
  newPassword: string;
  actor: UserProfile;
}) {
  if (params.actor.role !== 'super_admin') {
    throw new Error('Only the Super Admin can update branch passwords.');
  }
  const email = params.branch.loginEmail || toAuthEmail(params.branch.loginId || '');
  if (!email) {
    throw new Error('No branch login ID is configured yet. Set a Login ID & Password first.');
  }
  if (!params.currentPassword) {
    throw new Error('Enter the current branch password.');
  }
  if (!params.newPassword || params.newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  await withSecondaryAuth(async (secAuth) => {
    try {
      const cred = await signInWithEmailAndPassword(secAuth, email, params.currentPassword);
      await updatePassword(cred.user, params.newPassword);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('invalid-credential') || msg.includes('wrong-password')) {
        throw new Error(
          'Current password is incorrect. If forgotten, use "Replace Login ID & Password" instead.'
        );
      }
      throw err;
    } finally {
      await signOut(secAuth).catch(() => {});
    }
  });

  await logActivity({
    branchId: params.branch.id,
    userId: params.actor.uid,
    userName: params.actor.name,
    action: 'Updated Branch Password',
    entityType: 'branch',
    entityId: params.branch.id,
    details: `Password updated for ${params.branch.loginId || email}`,
  });
}

export async function sendBranchPasswordReset(loginEmail: string) {
  const email = toAuthEmail(loginEmail);
  if (!email || email.endsWith('@branch.shivparvati.in')) {
    throw new Error(
      'Password reset emails can only be sent to real email addresses. Set a new Login ID & Password instead.'
    );
  }
  await withSecondaryAuth(async (secAuth) => {
    await sendPasswordResetEmail(secAuth, email);
  });
}

export async function saveBranch(branch: Branch) {
  const firestore = requireDb();
  await setDoc(doc(firestore, 'branches', branch.id), branch, { merge: true });
}

export async function saveBusinessSettings(settings: BusinessSettings) {
  const firestore = requireDb();
  await setDoc(
    doc(firestore, 'settings', 'business'),
    { ...settings, rateCardVersion: 2 },
    { merge: true }
  );
}

export async function saveServiceCatalog(productPricing: BusinessSettings['productPricing']) {
  const firestore = requireDb();
  const ref = doc(firestore, 'settings', 'business');
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, { productPricing, rateCardVersion: 2 });
  } else {
    await setDoc(ref, { ...DEFAULT_SETTINGS, productPricing, rateCardVersion: 2 }, { merge: true });
  }
}

const SETUP_LOCK_STORAGE_KEY = 'sp_super_admin_created';

export async function isSuperAdminSetupCompleted(): Promise<boolean> {
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, 'system', 'setup'));
    if (snap.exists() && snap.data()?.superAdminCreated === true) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(SETUP_LOCK_STORAGE_KEY, '1');
      }
      return true;
    }
    return false;
  } catch {
    if (typeof window !== 'undefined' && localStorage.getItem(SETUP_LOCK_STORAGE_KEY) === '1') {
      return true;
    }
    return false;
  }
}

export async function markSuperAdminSetupCompleted(ownerUid: string): Promise<void> {
  if (typeof window !== 'undefined') {
    localStorage.setItem(SETUP_LOCK_STORAGE_KEY, '1');
  }
  if (!db) return;
  try {
    const setupRef = doc(db, 'system', 'setup');
    const snap = await getDoc(setupRef);
    if (!snap.exists()) {
      await setDoc(setupRef, {
        superAdminCreated: true,
        ownerUid,
        completedAt: new Date().toISOString(),
      });
    }
  } catch {
    // Ignore if updated firestore.rules are not yet deployed
  }
}

export async function ensureSuperAdminBootstrap(userUid: string, email: string, name: string): Promise<UserProfile> {
  const firestore = requireDb();
  const userRef = doc(firestore, 'users', userUid);
  const existing = await getDoc(userRef);
  if (existing.exists()) {
    const data = existing.data() as UserProfile;
    if (data.role === 'super_admin') {
      await markSuperAdminSetupCompleted(userUid);
    }
    return data;
  }

  if (await isSuperAdminSetupCompleted()) {
    throw new Error('One-time Super Admin setup is disabled because a Super Admin already exists.');
  }

  const profile: UserProfile = {
    uid: userUid,
    name: name || 'Owner (Super Admin)',
    email,
    phone: '+91 98220 45100',
    role: 'super_admin',
    branchId: null,
    permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
    active: true,
    createdAt: new Date().toISOString(),
  };
  await setDoc(userRef, profile);
  await markSuperAdminSetupCompleted(userUid);
  return profile;
}

export async function seedDemoDatabase(ownerUid: string, ownerEmail: string) {
  const firestore = requireDb();
  const dataset = buildDemoSeedDataset(ownerUid, ownerEmail);

  const writes: Array<{ col: string; id: string; data: unknown }> = [
    { col: 'settings', id: 'business', data: dataset.settings },
    ...dataset.branches.map((b) => ({ col: 'branches', id: b.id, data: b })),
    ...dataset.employees.map((e) => ({ col: 'employees', id: e.id, data: e })),
    ...dataset.customers.map((c) => ({ col: 'customers', id: c.id, data: c })),
    ...dataset.inventory.map((i) => ({ col: 'inventory', id: i.id, data: i })),
    ...dataset.orders.map((o) => ({ col: 'orders', id: o.id, data: o })),
    ...dataset.invoices.map((iv) => ({ col: 'invoices', id: iv.id, data: iv })),
    ...dataset.payments.map((p) => ({ col: 'payments', id: p.id, data: p })),
    ...dataset.expenses.map((ex) => ({ col: 'expenses', id: ex.id, data: ex })),
    ...dataset.stockMovements.map((sm) => ({ col: 'stock_movements', id: sm.id, data: sm })),
    ...dataset.stockTransfers.map((tr) => ({ col: 'stock_transfers', id: tr.id, data: tr })),
    ...dataset.notifications.map((n) => ({ col: 'notifications', id: n.id, data: n })),
  ];

  // Firestore batches max out at 500 ops
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const item of writes.slice(i, i + 400)) {
      batch.set(doc(firestore, item.col, item.id), item.data as Record<string, unknown>);
    }
    await batch.commit();
  }
}

export async function ensureDefaultBranches() {
  const firestore = requireDb();
  const snap = await getDocs(collection(firestore, 'branches'));
  if (!snap.empty) return;
  const batch = writeBatch(firestore);
  const now = new Date().toISOString();
  for (const b of DEFAULT_BRANCHES) {
    batch.set(doc(firestore, 'branches', b.id), { ...b, createdAt: now });
  }
  await batch.commit();
}

export async function ensureDefaultSettingsIfEmpty() {
  const firestore = requireDb();
  const snap = await getDoc(doc(firestore, 'settings', 'business'));
  if (!snap.exists()) {
    await setDoc(doc(firestore, 'settings', 'business'), DEFAULT_SETTINGS);
  }
}
