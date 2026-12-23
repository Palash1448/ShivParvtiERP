'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import {
  ensureDefaultBranches,
  subscribeBranchCollection,
  subscribeNotifications,
  subscribeStockTransfers,
} from '@/lib/firestore-service';
import { orderToInvoice } from '@/lib/format';
import { DEFAULT_BRANCHES, DEFAULT_SETTINGS, mergeRateCardPricing } from '@/lib/seed-data';
import type {
  ActivityLog,
  AppNotification,
  Branch,
  BusinessSettings,
  Customer,
  Employee,
  Expense,
  InventoryItem,
  Invoice,
  Order,
  Payment,
  StockMovement,
  StockTransfer,
} from '@/types/erp';
import { useAuth } from './AuthContext';

interface DataContextValue {
  branches: Branch[];
  employees: Employee[];
  customers: Customer[];
  inventory: InventoryItem[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  stockTransfers: StockTransfer[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];
  settings: BusinessSettings;
  dataLoading: boolean;
  firestoreError: string | null;
  /** Super Admin branch scope ('all' or branchId). Locked to profile.branchId for branch users. */
  activeBranchFilter: string;
  setActiveBranchFilter: (branchId: string) => void;
  unreadNotificationsCount: number;
  /** Records filtered by activeBranchFilter (or user's branch) */
  scopedOrders: Order[];
  scopedCustomers: Customer[];
  scopedInventory: InventoryItem[];
  scopedExpenses: Expense[];
  scopedInvoices: Invoice[];
  scopedPayments: Payment[];
  scopedEmployees: Employee[];
  scopedMovements: StockMovement[];
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile, isSuperAdmin } = useAuth();
  const [branches, setBranches] = useState<Branch[]>(DEFAULT_BRANCHES);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [adminBranchFilter, setAdminBranchFilter] = useState<string>('all');

  const profileUid = profile?.uid ?? null;
  const profileBranchId = profile?.branchId ?? null;

  useEffect(() => {
    if (!isFirebaseConfigured || !db || !profileUid) {
      return;
    }

    const branchId = profileBranchId;
    const uid = profileUid;
    const handleSnapErr = (err: Error) => {
      if (err.message.toLowerCase().includes('permission')) {
        setFirestoreError(
          'Missing Firestore permissions. Deploy firestore.rules to project "shiv-parvati" (firebase deploy --only firestore) or paste firestore.rules in Firebase Console.'
        );
      } else {
        setFirestoreError(err.message);
      }
      setLoadedUid(uid);
    };

    const unsubs = [
      onSnapshot(
        collection(db, 'branches'),
        (snap) => {
          setFirestoreError(null);
          if (snap.empty) {
            setBranches(DEFAULT_BRANCHES);
            if (isSuperAdmin) {
              void ensureDefaultBranches().catch(() => {});
            }
            return;
          }
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Branch), id: d.id }))
            .sort((a, b) => a.id.localeCompare(b.id));
          setBranches(list);
        },
        handleSnapErr
      ),
      onSnapshot(
        doc(db, 'settings', 'business'),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<BusinessSettings>;
            const mergedPricing =
              raw.rateCardVersion === 2
                ? raw.productPricing || DEFAULT_SETTINGS.productPricing
                : mergeRateCardPricing(raw.productPricing);
            setSettings({
              ...DEFAULT_SETTINGS,
              ...raw,
              productPricing: mergedPricing,
            });
          }
        },
        handleSnapErr
      ),
      subscribeBranchCollection<Employee>(
        'employees',
        isSuperAdmin,
        branchId,
        (items) => setEmployees(items.sort((a, b) => a.name.localeCompare(b.name))),
        handleSnapErr
      ),
      subscribeBranchCollection<Customer>(
        'customers',
        isSuperAdmin,
        branchId,
        (items) => setCustomers(items.sort((a, b) => a.name.localeCompare(b.name))),
        handleSnapErr
      ),
      subscribeBranchCollection<InventoryItem>(
        'inventory',
        isSuperAdmin,
        branchId,
        (items) => setInventory(items.sort((a, b) => a.name.localeCompare(b.name))),
        handleSnapErr
      ),
      subscribeBranchCollection<Order>(
        'orders',
        isSuperAdmin,
        branchId,
        (items) => {
          setOrders(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
          setLoadedUid(uid);
        },
        handleSnapErr
      ),
      subscribeBranchCollection<Payment>(
        'payments',
        isSuperAdmin,
        branchId,
        (items) => setPayments(items.sort((a, b) => b.paidAt.localeCompare(a.paidAt))),
        handleSnapErr
      ),
      subscribeBranchCollection<Expense>(
        'expenses',
        isSuperAdmin,
        branchId,
        (items) => setExpenses(items.sort((a, b) => b.date.localeCompare(a.date))),
        handleSnapErr
      ),
      subscribeBranchCollection<StockMovement>(
        'stock_movements',
        isSuperAdmin,
        branchId,
        (items) => setStockMovements(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
        handleSnapErr
      ),
      subscribeBranchCollection<ActivityLog>(
        'activity_logs',
        isSuperAdmin,
        branchId,
        (items) => setActivityLogs(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
        handleSnapErr
      ),
      subscribeStockTransfers(
        isSuperAdmin,
        branchId,
        (items) => setStockTransfers(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
        handleSnapErr
      ),
      subscribeNotifications(isSuperAdmin, branchId, setNotifications, handleSnapErr),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [profileUid, profileBranchId, isSuperAdmin]);

  const dataLoading = Boolean(isFirebaseConfigured && db && profile) && loadedUid !== profile?.uid;
  const activeBranchFilter = isSuperAdmin ? adminBranchFilter : profile?.branchId || 'branch-1';

  const setActiveBranchFilter = (next: string) => {
    if (isSuperAdmin) setAdminBranchFilter(next);
  };

  const scopeFilter = useMemo(() => {
    return <T extends { branchId: string }>(arr: T[]) =>
      activeBranchFilter === 'all' ? arr : arr.filter((item) => item.branchId === activeBranchFilter);
  }, [activeBranchFilter]);

  const invoices = useMemo(
    () =>
      orders
        .filter((o) => o.billed !== false && o.orderStatus !== 'Cancelled')
        .map((o) => orderToInvoice(o, settings.invoicePrefix || 'INV')),
    [orders, settings.invoicePrefix]
  );

  const unreadNotificationsCount = useMemo(() => {
    if (!profile) return 0;
    return notifications.filter((n) => {
      if (!isSuperAdmin && n.targetRole === 'super_admin') return false;
      return !n.readBy.includes(profile.uid);
    }).length;
  }, [notifications, profile, isSuperAdmin]);

  return (
    <DataContext.Provider
      value={{
        branches,
        employees,
        customers,
        inventory,
        orders,
        invoices,
        payments,
        expenses,
        stockMovements,
        stockTransfers,
        notifications,
        activityLogs,
        settings,
        dataLoading,
        firestoreError,
        activeBranchFilter,
        setActiveBranchFilter,
        unreadNotificationsCount,
        scopedOrders: useMemo(() => scopeFilter(orders), [orders, scopeFilter]),
        scopedCustomers: useMemo(() => scopeFilter(customers), [customers, scopeFilter]),
        scopedInventory: useMemo(() => scopeFilter(inventory), [inventory, scopeFilter]),
        scopedExpenses: useMemo(() => scopeFilter(expenses), [expenses, scopeFilter]),
        scopedInvoices: useMemo(() => scopeFilter(invoices), [invoices, scopeFilter]),
        scopedPayments: useMemo(() => scopeFilter(payments), [payments, scopeFilter]),
        scopedEmployees: useMemo(() => scopeFilter(employees), [employees, scopeFilter]),
        scopedMovements: useMemo(() => scopeFilter(stockMovements), [stockMovements, scopeFilter]),
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
