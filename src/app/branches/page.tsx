'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  Edit3,
  Plus,
  Power,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
  ConfirmDialog,
  Input,
  Modal,
  OrderStatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { saveBranch, uid } from '@/lib/firestore-service';
import { formatINR } from '@/lib/format';
import type { Branch } from '@/types/erp';

export default function BranchesPage() {
  const router = useRouter();
  const { isSuperAdmin } = useAuth();
  const {
    branches,
    orders,
    expenses,
    inventory,
    employees,
    setActiveBranchFilter,
  } = useData();

  const [selectedBranchId, setSelectedBranchId] = useState<string>('branch-1');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<Branch | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    code: '',
    address: '',
    city: 'Pune',
    phone: '',
    email: '',
    managerName: '',
  });

  const branchStats = useMemo(() => {
    return branches.map((branch) => {
      const bOrders = orders.filter((o) => o.branchId === branch.id && o.orderStatus !== 'Cancelled');
      const bPending = orders.filter(
        (o) =>
          o.branchId === branch.id &&
          o.orderStatus !== 'Delivered' &&
          o.orderStatus !== 'Cancelled'
      );
      const bExpenses = expenses.filter((e) => e.branchId === branch.id);
      const bInv = inventory.filter((i) => i.branchId === branch.id);
      const bEmp = employees.filter((e) => e.branchId === branch.id && e.active);

      const sales = bOrders.reduce((s, o) => s + o.totalAmount, 0);
      const exp = bExpenses.reduce((s, e) => s + e.amount, 0);
      const invVal = bInv.reduce((s, i) => s + i.quantity * i.purchasePrice, 0);
      const lowStock = bInv.filter((i) => i.quantity <= i.minStockLevel).length;

      return {
        branch,
        sales,
        expenses: exp,
        profit: sales - exp,
        ordersCount: bOrders.length,
        pendingCount: bPending.length,
        inventoryValue: invVal,
        lowStock,
        employeesCount: bEmp.length,
      };
    });
  }, [branches, orders, expenses, inventory, employees]);

  const focusedBranch =
    branches.find((b) => b.id === selectedBranchId) || branches[0] || null;

  if (!isSuperAdmin) {
    return (
      <AppShell title="Branches">
        <Card className="p-8 text-center text-sm text-[#64748B]">
          Branch management is available to the Super Admin only.
        </Card>
      </AppShell>
    );
  }

  const openModal = (branch?: Branch) => {
    if (branch) {
      setEditing(branch);
      setForm({
        name: branch.name,
        code: branch.code,
        address: branch.address,
        city: branch.city,
        phone: branch.phone,
        email: branch.email,
        managerName: branch.managerName,
      });
    } else {
      setEditing(null);
      setForm({
        name: '',
        code: '',
        address: '',
        city: 'Pune',
        phone: '',
        email: '',
        managerName: '',
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveBranch({
        id: editing?.id || uid('branch'),
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        address: form.address.trim(),
        city: form.city.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        managerName: form.managerName.trim(),
        active: editing ? editing.active : true,
        createdAt: editing?.createdAt || new Date().toISOString(),
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!confirmToggle) return;
    setSaving(true);
    try {
      await saveBranch({ ...confirmToggle, active: !confirmToggle.active });
      setConfirmToggle(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Branch Management"
      subtitle="Compare performance, profit & loss, inventory, and employee activity across all outlets"
      actions={
        <Button size="sm" variant="outline" onClick={() => openModal()}>
          <Plus className="h-4 w-4" />
          Add Branch
        </Button>
      }
    >
      {/* 3 Branch Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {branchStats.map((item) => (
          <Card
            key={item.branch.id}
            className={`p-5 space-y-4 ${
              focusedBranch?.id === item.branch.id ? 'ring-2 ring-[#2563EB]/30 border-[#2563EB]' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#1E293B]">{item.branch.name}</h3>
                  <p className="text-xs text-[#64748B]">
                    {item.branch.code} · {item.branch.city}
                  </p>
                </div>
              </div>
              <Badge tone={item.branch.active ? 'green' : 'red'}>
                {item.branch.active ? 'Active' : 'Inactive'}
              </Badge>
            </div>

            <p className="text-xs text-[#64748B]">{item.branch.address}</p>

            <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#F8FAFC] p-3 text-xs border border-[#E2E8F0]">
              <div>
                <p className="text-[#64748B]">Total Sales</p>
                <p className="font-bold text-[#1E293B] text-sm mt-0.5">{formatINR(item.sales)}</p>
              </div>
              <div>
                <p className="text-[#64748B]">Expenses</p>
                <p className="font-bold text-[#1E293B] text-sm mt-0.5">{formatINR(item.expenses)}</p>
              </div>
              <div>
                <p className="text-[#64748B]">Net Profit</p>
                <p
                  className={`font-bold text-sm mt-0.5 ${
                    item.profit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                  }`}
                >
                  {formatINR(item.profit)}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Inventory Value</p>
                <p className="font-bold text-[#1E293B] text-sm mt-0.5">
                  {formatINR(item.inventoryValue)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
              <span>
                {item.ordersCount} orders ({item.pendingCount} pending) · {item.employeesCount} staff
              </span>
              {item.lowStock > 0 && <Badge tone="red">{item.lowStock} low stock</Badge>}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E2E8F0]">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedBranchId(item.branch.id)}
              >
                Inspect
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openModal(item.branch)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setConfirmToggle(item.branch)}
              >
                <Power className="h-3.5 w-3.5" />
                {item.branch.active ? 'Deactivate' : 'Activate'}
              </Button>
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setActiveBranchFilter(item.branch.id);
                  router.push('/');
                }}
              >
                Portal <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* Comparison Chart */}
      <Card>
        <CardHeader
          title="Branch-Wise Profit & Loss Comparison"
          subtitle="Sales vs Expenses vs Net Profit"
        />
        <div className="h-72 p-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={branchStats.map((b) => ({
                name: b.branch.name,
                Sales: Math.round(b.sales),
                Expenses: Math.round(b.expenses),
                Profit: Math.round(b.profit),
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
              <Tooltip formatter={(val: number) => formatINR(val)} />
              <Legend />
              <Bar dataKey="Sales" fill="#2563EB" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Expenses" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Profit" fill="#16A34A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Focused Branch Deep-Dive */}
      {focusedBranch && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title={`${focusedBranch.name} — Recent Orders`}
              subtitle={`Manager: ${focusedBranch.managerName} · ${focusedBranch.phone}`}
            />
            <div className="divide-y divide-[#E2E8F0]">
              {orders
                .filter((o) => o.branchId === focusedBranch.id)
                .slice(0, 6)
                .map((o) => (
                  <div key={o.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[#1E293B]">
                        {o.orderNumber} · {o.productName}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {o.customerName} · {formatINR(o.totalAmount)}
                      </p>
                    </div>
                    <OrderStatusBadge status={o.orderStatus} />
                  </div>
                ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title={`${focusedBranch.name} — Employee Performance`}
              subtitle="Sales handled by branch team"
              action={<Users className="h-4 w-4 text-[#64748B]" />}
            />
            <div className="divide-y divide-[#E2E8F0]">
              {employees
                .filter((e) => e.branchId === focusedBranch.id)
                .map((emp) => (
                  <div key={emp.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[#1E293B]">{emp.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {emp.role.replace('_', ' ')} · {emp.salesHandledCount} orders
                      </p>
                    </div>
                    <span className="font-semibold text-[#2563EB]">
                      {formatINR(emp.totalSalesAmount)}
                    </span>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add New Branch'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Branch Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Input
              label="Branch Code"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="BR-04"
              required
            />
          </div>
          <Input
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              required
            />
            <Input
              label="Manager Name"
              value={form.managerName}
              onChange={(e) => setForm({ ...form, managerName: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Branch'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.active ? 'Deactivate Branch?' : 'Activate Branch?'}
        message={`Are you sure you want to ${
          confirmToggle?.active ? 'deactivate' : 'activate'
        } ${confirmToggle?.name}?`}
        confirmLabel={confirmToggle?.active ? 'Deactivate' : 'Activate'}
        tone={confirmToggle?.active ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleToggleActive}
        onCancel={() => setConfirmToggle(null)}
      />
    </AppShell>
  );
}
