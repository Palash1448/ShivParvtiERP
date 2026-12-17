'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Database,
  IndianRupee,
  Package,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  KpiCard,
  OrderStatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { seedDemoDatabase } from '@/lib/firestore-service';
import { formatINR, formatIndianDate, todayIST } from '@/lib/format';

export default function DashboardPage() {
  const { profile, isSuperAdmin } = useAuth();
  const {
    branches,
    orders,
    scopedOrders,
    scopedInventory,
    scopedExpenses,
    scopedPayments,
    expenses,
    inventory,
    activeBranchFilter,
    setActiveBranchFilter,
    dataLoading,
  } = useData();
  const [seeding, setSeeding] = useState(false);
  const [seedErr, setSeedErr] = useState<string | null>(null);

  const today = todayIST(0);
  const monthPrefix = today.slice(0, 7); // YYYY-MM

  const metrics = useMemo(() => {
    const activeOrders = scopedOrders.filter(
      (o) => o.orderStatus !== 'Cancelled' && o.billed !== false
    );
    const totalSales = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const todaySales = activeOrders
      .filter((o) => o.orderDate === today)
      .reduce((s, o) => s + o.totalAmount, 0);
    const monthlySales = activeOrders
      .filter((o) => o.orderDate.startsWith(monthPrefix))
      .reduce((s, o) => s + o.totalAmount, 0);

    const pendingOrders = scopedOrders.filter(
      (o) => o.orderStatus !== 'Delivered' && o.orderStatus !== 'Cancelled'
    );
    const completedOrders = scopedOrders.filter((o) => o.orderStatus === 'Delivered');
    const pendingPayments = activeOrders.reduce((s, o) => s + o.remainingBalance, 0);

    const totalExpenses = scopedExpenses.reduce((s, e) => s + e.amount, 0);
    const todayExpenses = scopedExpenses
      .filter((e) => e.date === today)
      .reduce((s, e) => s + e.amount, 0);

    const netProfit = totalSales - totalExpenses;
    const inventoryValue = scopedInventory.reduce(
      (s, i) => s + i.quantity * (i.purchasePrice || 0),
      0
    );
    const lowStockItems = scopedInventory.filter((i) => i.quantity <= i.minStockLevel);

    return {
      totalSales,
      todaySales,
      monthlySales,
      totalOrders: scopedOrders.length,
      pendingCount: pendingOrders.length,
      completedCount: completedOrders.length,
      pendingPayments,
      totalExpenses,
      todayExpenses,
      netProfit,
      inventoryValue,
      lowStockItems,
      upcomingDeliveries: pendingOrders
        .slice()
        .sort((a, b) => a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate))
        .slice(0, 6),
    };
  }, [scopedOrders, scopedExpenses, scopedInventory, today, monthPrefix]);

  // Branch comparison data for Super Admin
  const branchComparison = useMemo(() => {
    return branches.map((branch) => {
      const bOrders = orders.filter(
        (o) => o.branchId === branch.id && o.orderStatus !== 'Cancelled' && o.billed !== false
      );
      const bExpenses = expenses.filter((e) => e.branchId === branch.id);
      const bInv = inventory.filter((i) => i.branchId === branch.id);
      const sales = bOrders.reduce((s, o) => s + o.totalAmount, 0);
      const exp = bExpenses.reduce((s, e) => s + e.amount, 0);
      const pending = orders.filter(
        (o) =>
          o.branchId === branch.id &&
          o.orderStatus !== 'Delivered' &&
          o.orderStatus !== 'Cancelled'
      ).length;
      const lowStock = bInv.filter((i) => i.quantity <= i.minStockLevel).length;
      return {
        id: branch.id,
        name: branch.name,
        city: branch.city,
        active: branch.active,
        sales: Math.round(sales),
        expenses: Math.round(exp),
        profit: Math.round(sales - exp),
        ordersCount: bOrders.length,
        pending,
        lowStock,
      };
    });
  }, [branches, orders, expenses, inventory]);

  // Last 10 days daily sales trend
  const dailyTrend = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 9; i >= 0; i--) {
      map.set(todayIST(-i), 0);
    }
    for (const o of scopedOrders) {
      if (o.orderStatus === 'Cancelled' || o.billed === false) continue;
      if (map.has(o.orderDate)) {
        map.set(o.orderDate, (map.get(o.orderDate) || 0) + o.totalAmount);
      }
    }
    return Array.from(map.entries()).map(([date, sales]) => ({
      date: formatIndianDate(date).slice(0, 5),
      sales: Math.round(sales),
    }));
  }, [scopedOrders]);

  const handleSeed = async () => {
    if (!profile) return;
    setSeeding(true);
    setSeedErr(null);
    try {
      await seedDemoDatabase(profile.uid, profile.email);
    } catch (err) {
      setSeedErr(err instanceof Error ? err.message : 'Failed to seed demo data');
    } finally {
      setSeeding(false);
    }
  };

  const currentBranchName =
    activeBranchFilter === 'all'
      ? 'All 3 Branches Combined'
      : branches.find((b) => b.id === activeBranchFilter)?.name || 'Branch Dashboard';

  return (
    <AppShell
      title={isSuperAdmin ? 'Business Overview' : 'Branch Dashboard'}
      subtitle={
        isSuperAdmin
          ? `Central Super Admin View · ${currentBranchName}`
          : `Daily operations for ${currentBranchName}`
      }
    >
      {!dataLoading &&
        orders.length === 0 &&
        inventory.length === 0 &&
        expenses.length === 0 &&
        isSuperAdmin && (
        <Card className="border-blue-200 bg-blue-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1E293B] flex items-center gap-2">
                <Database className="h-4 w-4 text-[#2563EB]" />
                Your Firestore database is empty
              </p>
              <p className="text-xs text-[#475569]">
                Load realistic demo data (3 branches, 10 employees, 23 customers, 34 inventory items, 26 orders, invoices, expenses) in one click.
              </p>
              {seedErr && <p className="text-xs text-[#DC2626]">{seedErr}</p>}
            </div>
            <Button onClick={handleSeed} disabled={seeding}>
              {seeding ? 'Seeding Firestore...' : 'Populate Demo Data'}
            </Button>
          </div>
        </Card>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Today's Sales"
          value={formatINR(metrics.todaySales)}
          hint={isSuperAdmin ? `Monthly: ${formatINR(metrics.monthlySales)}` : `Total: ${formatINR(metrics.totalSales)}`}
          icon={<IndianRupee className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Pending Orders"
          value={metrics.pendingCount}
          hint={`${metrics.completedCount} completed · ${metrics.totalOrders} total`}
          icon={<Clock className="h-5 w-5" />}
          tone="amber"
        />
        <KpiCard
          label={isSuperAdmin ? 'Total Sales (All Orders)' : 'Pending Customer Payments'}
          value={isSuperAdmin ? formatINR(metrics.totalSales) : formatINR(metrics.pendingPayments)}
          hint={
            isSuperAdmin
              ? `Pending payments: ${formatINR(metrics.pendingPayments)}`
              : `From active branch orders`
          }
          icon={<Wallet className="h-5 w-5" />}
          tone={isSuperAdmin ? 'green' : 'red'}
        />
        <KpiCard
          label={isSuperAdmin ? 'Estimated Net Profit' : "Today's Expenses"}
          value={isSuperAdmin ? formatINR(metrics.netProfit) : formatINR(metrics.todayExpenses)}
          hint={
            isSuperAdmin
              ? `Expenses: ${formatINR(metrics.totalExpenses)}`
              : `Total branch expenses: ${formatINR(metrics.totalExpenses)}`
          }
          icon={<TrendingUp className="h-5 w-5" />}
          tone={metrics.netProfit >= 0 ? 'green' : 'red'}
        />
      </div>

      {/* Secondary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#64748B]">Inventory Stock Valuation</p>
            <p className="mt-1 text-lg font-bold text-[#1E293B]">{formatINR(metrics.inventoryValue)}</p>
          </div>
          <Package className="h-5 w-5 text-[#2563EB]" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#64748B]">Low-Stock Alerts</p>
            <p className="mt-1 text-lg font-bold text-[#DC2626]">
              {metrics.lowStockItems.length} item{metrics.lowStockItems.length === 1 ? '' : 's'}
            </p>
          </div>
          <AlertTriangle className="h-5 w-5 text-[#DC2626]" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#64748B]">Completed Deliveries</p>
            <p className="mt-1 text-lg font-bold text-[#16A34A]">{metrics.completedCount} orders</p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-[#16A34A]" />
        </Card>
      </div>

      {/* Branch-Wise Performance Cards (Super Admin) */}
      {isSuperAdmin && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {branchComparison.map((b) => (
            <Card key={b.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1E293B]">{b.name}</h3>
                    <p className="text-xs text-[#64748B]">{b.city}</p>
                  </div>
                </div>
                <Badge tone={b.active ? 'green' : 'red'}>{b.active ? 'Active' : 'Inactive'}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 border-y border-[#E2E8F0] py-3 text-xs">
                <div>
                  <p className="text-[#64748B]">Sales</p>
                  <p className="font-semibold text-[#1E293B] mt-0.5">{formatINR(b.sales)}</p>
                </div>
                <div>
                  <p className="text-[#64748B]">Expenses</p>
                  <p className="font-semibold text-[#1E293B] mt-0.5">{formatINR(b.expenses)}</p>
                </div>
                <div>
                  <p className="text-[#64748B]">Net Profit</p>
                  <p
                    className={`font-semibold mt-0.5 ${
                      b.profit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatINR(b.profit)}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#64748B]">
                  {b.pending} pending · {b.lowStock} low stock
                </span>
                <button
                  onClick={() => setActiveBranchFilter(b.id)}
                  className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  Focus branch <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Daily Sales Trend (Last 10 Days)"
            subtitle="Order billing across selected branch scope"
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Line
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {isSuperAdmin ? (
          <Card>
            <CardHeader
              title="Branch-Wise Sales vs Expenses"
              subtitle="Comparison across all 3 outlets"
              action={
                <Link href="/reports" className="text-xs font-medium text-[#2563EB] hover:underline">
                  Full analytics
                </Link>
              }
            />
            <div className="h-64 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Bar dataKey="sales" name="Sales" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        ) : (
          <Card>
            <CardHeader
              title="Low-Stock Alerts"
              subtitle="Items at or below minimum stock level"
              action={
                <Link href="/inventory" className="text-xs font-medium text-[#2563EB] hover:underline">
                  Manage stock
                </Link>
              }
            />
            <div className="p-4 space-y-2.5 max-h-64 overflow-y-auto">
              {metrics.lowStockItems.length === 0 ? (
                <EmptyState
                  title="All stock healthy"
                  description="No items are below minimum threshold right now."
                />
              ) : (
                metrics.lowStockItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/50 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#1E293B]">{item.name}</p>
                      <p className="text-xs text-[#64748B]">
                        SKU: {item.sku} · Min: {item.minStockLevel} {item.unit}
                      </p>
                    </div>
                    <Badge tone="red">
                      {item.quantity} {item.unit}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}
      </div>

      {/* Upcoming Deliveries & Recent Transactions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Upcoming Order Deliveries"
            subtitle="Pending work ordered by delivery date"
            action={
              <Link href="/orders" className="text-xs font-medium text-[#2563EB] hover:underline">
                View all orders
              </Link>
            }
          />
          <div className="divide-y divide-[#E2E8F0]">
            {metrics.upcomingDeliveries.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No pending deliveries"
                  description="All active orders are completed."
                />
              </div>
            ) : (
              metrics.upcomingDeliveries.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#2563EB]">{o.orderNumber}</span>
                      <span className="truncate text-sm font-medium text-[#1E293B]">
                        {o.productName} ({o.quantity})
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] truncate">
                      {o.customerName} · Due {formatIndianDate(o.expectedDeliveryDate)}
                      {isSuperAdmin ? ` · ${o.branchName}` : ''}
                    </p>
                  </div>
                  <OrderStatusBadge status={o.orderStatus} />
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Payments & Transactions"
            subtitle="Latest customer collections"
            action={
              <Link href="/billing" className="text-xs font-medium text-[#2563EB] hover:underline">
                Billing & Invoices
              </Link>
            }
          />
          <div className="divide-y divide-[#E2E8F0]">
            {scopedPayments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No transactions yet"
                  description="Payments recorded on orders and invoices appear here."
                />
              </div>
            ) : (
              scopedPayments.slice(0, 6).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1E293B]">{p.customerName}</p>
                    <p className="text-xs text-[#64748B]">
                      {p.orderNumber} · {p.mode} · {formatIndianDate(p.paidAt)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-[#16A34A] whitespace-nowrap">
                    + {formatINR(p.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Super Admin Low-Stock Summary Table */}
      {isSuperAdmin && metrics.lowStockItems.length > 0 && (
        <Card>
          <CardHeader
            title="Low-Stock Alerts Across Outlets"
            subtitle="Items requiring restock or inter-branch transfer"
            action={
              <Link href="/transfers">
                <Button size="sm" variant="outline">
                  <ClipboardList className="h-4 w-4" />
                  Transfer Stock
                </Button>
              </Link>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-5 py-3 font-medium">Item</th>
                  <th className="px-5 py-3 font-medium">Branch</th>
                  <th className="px-5 py-3 font-medium">Available</th>
                  <th className="px-5 py-3 font-medium">Min Level</th>
                  <th className="px-5 py-3 font-medium">Supplier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {metrics.lowStockItems.slice(0, 8).map((item) => (
                  <tr key={item.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 font-medium text-[#1E293B]">
                      {item.name} <span className="text-xs text-[#64748B]">({item.sku})</span>
                    </td>
                    <td className="px-5 py-3 text-[#64748B]">
                      {branches.find((b) => b.id === item.branchId)?.name || item.branchId}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone="red">
                        {item.quantity} {item.unit}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-[#64748B]">
                      {item.minStockLevel} {item.unit}
                    </td>
                    <td className="px-5 py-3 text-[#64748B]">{item.supplierName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
