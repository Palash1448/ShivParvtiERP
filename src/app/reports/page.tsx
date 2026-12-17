'use client';

import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, KpiCard } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { exportTableToPDF, exportToCSV, exportToExcel } from '@/lib/exports';
import {
  formatINR,
  formatIndianDate,
  getDateRangeBounds,
  isDateInRange,
  todayIST,
} from '@/lib/format';
import type { DatePreset } from '@/types/erp';

type ReportKind =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'yearly_sales'
  | 'branch_comparison'
  | 'product_sales'
  | 'employee_sales'
  | 'inventory'
  | 'expenses'
  | 'profit_loss';

const REPORT_LABELS: Record<ReportKind, string> = {
  daily_sales: 'Daily Sales Report',
  weekly_sales: 'Weekly Sales Report',
  monthly_sales: 'Monthly Sales Report',
  yearly_sales: 'Yearly Sales Report',
  branch_comparison: 'Branch Comparison Report',
  product_sales: 'Product-wise Sales Report',
  employee_sales: 'Employee-wise Sales Report',
  inventory: 'Inventory Report',
  expenses: 'Expense Report',
  profit_loss: 'Profit & Loss Report',
};

const PIE_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#6366F1', '#0EA5E9'];

export default function ReportsPage() {
  const { isSuperAdmin } = useAuth();
  const {
    branches,
    scopedOrders,
    scopedExpenses,
    scopedInventory,
    scopedEmployees,
  } = useData();

  const [preset, setPreset] = useState<DatePreset>('last_30_days');
  const [customStart, setCustomStart] = useState(todayIST(-29));
  const [customEnd, setCustomEnd] = useState(todayIST(0));
  const [reportKind, setReportKind] = useState<ReportKind>('daily_sales');

  const bounds = useMemo(
    () => getDateRangeBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const rangeOrders = useMemo(
    () =>
      scopedOrders.filter(
        (o) =>
          o.orderStatus !== 'Cancelled' &&
          o.billed !== false &&
          isDateInRange(o.orderDate, bounds.start, bounds.end)
      ),
    [scopedOrders, bounds]
  );

  const rangeExpenses = useMemo(
    () => scopedExpenses.filter((e) => isDateInRange(e.date, bounds.start, bounds.end)),
    [scopedExpenses, bounds]
  );

  const summary = useMemo(() => {
    const revenue = rangeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const expenseTotal = rangeExpenses.reduce((s, e) => s + e.amount, 0);
    const collected = rangeOrders.reduce((s, o) => s + o.paidAmount, 0);
    const pending = rangeOrders.reduce((s, o) => s + o.remainingBalance, 0);
    return {
      revenue,
      expenseTotal,
      profit: revenue - expenseTotal,
      collected,
      pending,
    };
  }, [rangeOrders, rangeExpenses]);

  // Chart datasets
  const dailyChart = useMemo(() => {
    const map = new Map<string, { date: string; sales: number; expenses: number }>();
    for (const o of rangeOrders) {
      const curr = map.get(o.orderDate) || { date: o.orderDate, sales: 0, expenses: 0 };
      curr.sales += o.totalAmount;
      map.set(o.orderDate, curr);
    }
    for (const e of rangeExpenses) {
      const curr = map.get(e.date) || { date: e.date, sales: 0, expenses: 0 };
      curr.expenses += e.amount;
      map.set(e.date, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({
        date: formatIndianDate(r.date).slice(0, 5),
        Sales: Math.round(r.sales),
        Expenses: Math.round(r.expenses),
      }));
  }, [rangeOrders, rangeExpenses]);

  const monthlyChart = useMemo(() => {
    const map = new Map<string, { month: string; Revenue: number; Expenses: number }>();
    for (const o of scopedOrders.filter((x) => x.orderStatus !== 'Cancelled' && x.billed !== false)) {
      const m = o.orderDate.slice(0, 7);
      const curr = map.get(m) || { month: m, Revenue: 0, Expenses: 0 };
      curr.Revenue += o.totalAmount;
      map.set(m, curr);
    }
    for (const e of scopedExpenses) {
      const m = e.date.slice(0, 7);
      const curr = map.get(m) || { month: m, Revenue: 0, Expenses: 0 };
      curr.Expenses += e.amount;
      map.set(m, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => ({
        month: r.month,
        Revenue: Math.round(r.Revenue),
        Expenses: Math.round(r.Expenses),
      }));
  }, [scopedOrders, scopedExpenses]);

  const categoryRevenue = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of rangeOrders) {
      map.set(o.serviceGroup, (map.get(o.serviceGroup) || 0) + o.totalAmount);
    }
    return Array.from(map.entries()).map(([name, value]) => ({
      name,
      value: Math.round(value),
    }));
  }, [rangeOrders]);

  const branchSalesData = useMemo(() => {
    return branches.map((b) => {
      const bOrd = rangeOrders.filter((o) => o.branchId === b.id);
      const bExp = rangeExpenses.filter((e) => e.branchId === b.id);
      const pending = scopedOrders.filter(
        (o) =>
          o.branchId === b.id &&
          o.orderStatus !== 'Delivered' &&
          o.orderStatus !== 'Cancelled'
      ).length;
      const invVal = scopedInventory
        .filter((i) => i.branchId === b.id)
        .reduce((s, i) => s + i.quantity * i.purchasePrice, 0);
      const sales = bOrd.reduce((s, o) => s + o.totalAmount, 0);
      const exp = bExp.reduce((s, e) => s + e.amount, 0);
      return {
        name: b.name,
        Sales: Math.round(sales),
        Expenses: Math.round(exp),
        Profit: Math.round(sales - exp),
        PendingOrders: pending,
        InventoryValue: Math.round(invVal),
      };
    });
  }, [branches, rangeOrders, rangeExpenses, scopedOrders, scopedInventory]);

  const bestSellingProducts = useMemo(() => {
    const map = new Map<string, { product: string; qty: number; revenue: number }>();
    for (const o of rangeOrders) {
      const curr = map.get(o.productName) || { product: o.productName, qty: 0, revenue: 0 };
      curr.qty += o.quantity;
      curr.revenue += o.totalAmount;
      map.set(o.productName, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [rangeOrders]);

  const topEmployees = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; revenue: number }>();
    for (const o of rangeOrders) {
      const curr = map.get(o.assignedEmployeeName) || {
        name: o.assignedEmployeeName,
        orders: 0,
        revenue: 0,
      };
      curr.orders += 1;
      curr.revenue += o.totalAmount;
      map.set(o.assignedEmployeeName, curr);
    }
    if (map.size === 0) {
      return scopedEmployees.map((e) => ({
        name: e.name,
        orders: e.salesHandledCount,
        revenue: e.totalSalesAmount,
      }));
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [rangeOrders, scopedEmployees]);

  // Build tabular export rows for the selected report kind
  const reportTable = useMemo((): {
    columns: string[];
    rows: Record<string, string | number>[];
  } => {
    switch (reportKind) {
      case 'daily_sales':
      case 'weekly_sales':
      case 'monthly_sales':
      case 'yearly_sales':
        return {
          columns: ['Order #', 'Date', 'Branch', 'Customer', 'Product', 'Qty', 'Total (INR)', 'Paid (INR)', 'Status'],
          rows: rangeOrders.map((o) => ({
            'Order #': o.orderNumber,
            Date: formatIndianDate(o.orderDate),
            Branch: o.branchName,
            Customer: o.customerName,
            Product: o.productName,
            Qty: o.quantity,
            'Total (INR)': o.totalAmount,
            'Paid (INR)': o.paidAmount,
            Status: o.orderStatus,
          })),
        };
      case 'branch_comparison':
      case 'profit_loss':
        return {
          columns: ['Branch', 'Sales (INR)', 'Expenses (INR)', 'Net Profit (INR)', 'Pending Orders', 'Inventory Value (INR)'],
          rows: branchSalesData.map((b) => ({
            Branch: b.name,
            'Sales (INR)': b.Sales,
            'Expenses (INR)': b.Expenses,
            'Net Profit (INR)': b.Profit,
            'Pending Orders': b.PendingOrders,
            'Inventory Value (INR)': b.InventoryValue,
          })),
        };
      case 'product_sales':
        return {
          columns: ['Product / Service', 'Units Sold', 'Revenue (INR)'],
          rows: bestSellingProducts.map((p) => ({
            'Product / Service': p.product,
            'Units Sold': p.qty,
            'Revenue (INR)': Math.round(p.revenue),
          })),
        };
      case 'employee_sales':
        return {
          columns: ['Employee', 'Orders Handled', 'Revenue (INR)'],
          rows: topEmployees.map((e) => ({
            Employee: e.name,
            'Orders Handled': e.orders,
            'Revenue (INR)': Math.round(e.revenue),
          })),
        };
      case 'inventory':
        return {
          columns: ['SKU', 'Item', 'Category', 'Available Qty', 'Min Level', 'Unit Cost (INR)', 'Valuation (INR)'],
          rows: scopedInventory.map((i) => ({
            SKU: i.sku,
            Item: i.name,
            Category: i.category,
            'Available Qty': `${i.quantity} ${i.unit}`,
            'Min Level': i.minStockLevel,
            'Unit Cost (INR)': i.purchasePrice,
            'Valuation (INR)': Math.round(i.quantity * i.purchasePrice),
          })),
        };
      case 'expenses':
        return {
          columns: ['Date', 'Branch', 'Title', 'Category', 'Mode', 'Added By', 'Amount (INR)'],
          rows: rangeExpenses.map((e) => ({
            Date: formatIndianDate(e.date),
            Branch: e.branchName,
            Title: e.title,
            Category: e.category,
            Mode: e.paymentMethod,
            'Added By': e.addedByName,
            'Amount (INR)': e.amount,
          })),
        };
    }
  }, [
    reportKind,
    rangeOrders,
    branchSalesData,
    bestSellingProducts,
    topEmployees,
    scopedInventory,
    rangeExpenses,
  ]);

  const handleExportCSV = () => {
    exportToCSV(`${reportKind}-${bounds.start}`, reportTable.rows);
  };

  const handleExportExcel = () => {
    exportToExcel(`${reportKind}-${bounds.start}`, REPORT_LABELS[reportKind], reportTable.rows);
  };

  const handleExportPDF = () => {
    exportTableToPDF({
      filename: `${reportKind}-${bounds.start}`,
      title: REPORT_LABELS[reportKind],
      subtitle: `Period: ${formatIndianDate(bounds.start)} to ${formatIndianDate(bounds.end)}`,
      columns: reportTable.columns,
      rows: reportTable.rows.map((r) => reportTable.columns.map((c) => r[c] ?? '')),
      summaryLines: [
        `Total Revenue: Rs. ${Math.round(summary.revenue).toLocaleString('en-IN')}`,
        `Total Expenses: Rs. ${Math.round(summary.expenseTotal).toLocaleString('en-IN')}`,
        `Estimated Net Profit: Rs. ${Math.round(summary.profit).toLocaleString('en-IN')}`,
      ],
    });
  };

  return (
    <AppShell
      title="Reports & Analytics"
      subtitle="Interactive performance charts and downloadable Excel, CSV & PDF reports"
    >
      {/* Date Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-[#64748B] mb-1">Date Range</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DatePreset)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="previous_month">Previous Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>
          {preset === 'custom' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">From</label>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">To</label>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
          <div className="ml-auto text-xs text-[#64748B]">
            Showing <strong className="text-[#1E293B]">{formatIndianDate(bounds.start)}</strong> to{' '}
            <strong className="text-[#1E293B]">{formatIndianDate(bounds.end)}</strong>
          </div>
        </div>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <KpiCard label="Period Sales" value={formatINR(summary.revenue)} icon={<FileText className="h-5 w-5" />} tone="blue" />
        <KpiCard label="Period Expenses" value={formatINR(summary.expenseTotal)} icon={<FileText className="h-5 w-5" />} tone="amber" />
        <KpiCard
          label="Net Profit"
          value={formatINR(summary.profit)}
          icon={<FileText className="h-5 w-5" />}
          tone={summary.profit >= 0 ? 'green' : 'red'}
        />
        <KpiCard
          label="Pending Dues"
          value={formatINR(summary.pending)}
          hint={`Collected: ${formatINR(summary.collected)}`}
          icon={<FileText className="h-5 w-5" />}
          tone="red"
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Daily Sales & Expense Graph" />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Legend />
                <Line type="monotone" dataKey="Sales" stroke="#2563EB" strokeWidth={2.5} />
                <Line type="monotone" dataKey="Expenses" stroke="#F59E0B" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Monthly Revenue vs Expenses" />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Legend />
                <Bar dataKey="Revenue" fill="#2563EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Expenses" fill="#DC2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Product Category-wise Revenue" />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryRevenue}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={82}
                  label={({ name }) => name}
                >
                  {categoryRevenue.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => formatINR(val)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader
            title={
              isSuperAdmin
                ? 'Branch Sales, Pending Orders & Stock Valuation'
                : 'Best-Selling Products'
            }
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              {isSuperAdmin ? (
                <BarChart data={branchSalesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Legend />
                  <Bar dataKey="Sales" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="InventoryValue" name="Stock Value" fill="#16A34A" radius={[6, 6, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={bestSellingProducts.slice(0, 6)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="product" tick={{ fontSize: 10, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Bar dataKey="revenue" name="Revenue" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Best-Selling Products & Top Employees Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Best-Selling Products & Services" />
          <div className="divide-y divide-[#E2E8F0]">
            {bestSellingProducts.map((p) => (
              <div key={p.product} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-[#1E293B]">{p.product}</p>
                  <p className="text-xs text-[#64748B]">{p.qty} units</p>
                </div>
                <span className="font-semibold text-[#2563EB]">{formatINR(p.revenue)}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Top-Performing Employees" />
          <div className="divide-y divide-[#E2E8F0]">
            {topEmployees.slice(0, 8).map((emp) => (
              <div key={emp.name} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-[#1E293B]">{emp.name}</p>
                  <p className="text-xs text-[#64748B]">{emp.orders} orders handled</p>
                </div>
                <span className="font-semibold text-[#16A34A]">{formatINR(emp.revenue)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Report Export Center */}
      <Card>
        <CardHeader
          title="Report Export Center"
          subtitle="Generate and download official reports in Excel, CSV, or PDF format"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportKind}
                onChange={(e) => setReportKind(e.target.value as ReportKind)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B]"
              >
                {(Object.keys(REPORT_LABELS) as ReportKind[]).map((k) => (
                  <option key={k} value={k}>
                    {REPORT_LABELS[k]}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" onClick={handleExportCSV}>
                <FileText className="h-3.5 w-3.5" />
                CSV
              </Button>
              <Button size="sm" variant="outline" onClick={handleExportExcel}>
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </Button>
              <Button size="sm" onClick={handleExportPDF}>
                <FileDown className="h-3.5 w-3.5" />
                PDF
              </Button>
            </div>
          }
        />
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] uppercase text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                {reportTable.columns.map((col) => (
                  <th key={col} className="px-4 py-3 font-medium whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {reportTable.rows.slice(0, 30).map((row, idx) => (
                <tr key={idx} className="hover:bg-[#F8FAFC]">
                  {reportTable.columns.map((col) => (
                    <td key={col} className="px-4 py-2.5 text-[#1E293B] whitespace-nowrap">
                      {String(row[col] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
