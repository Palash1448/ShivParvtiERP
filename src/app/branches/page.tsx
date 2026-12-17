'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Edit3,
  KeyRound,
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
import {
  saveBranch,
  sendBranchPasswordReset,
  setBranchLoginCredentials,
  uid,
  updateBranchLoginPassword,
} from '@/lib/firestore-service';
import { formatINR } from '@/lib/format';
import type { Branch } from '@/types/erp';

export default function BranchesPage() {
  const router = useRouter();
  const { profile, isSuperAdmin } = useAuth();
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
  const [loginBranch, setLoginBranch] = useState<Branch | null>(null);
  const [loginTab, setLoginTab] = useState<'password' | 'credentials'>('credentials');
  const [loginForm, setLoginForm] = useState({
    loginId: '',
    password: '',
    representativeName: '',
  });
  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [loginMsg, setLoginMsg] = useState<string | null>(null);
  const [loginErr, setLoginErr] = useState<string | null>(null);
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
      const bOrders = orders.filter(
        (o) => o.branchId === branch.id && o.orderStatus !== 'Cancelled' && o.billed !== false
      );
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

  const openLoginModal = (branch: Branch, tab: 'password' | 'credentials' = 'credentials') => {
    setLoginBranch(branch);
    setLoginTab(branch.loginId || branch.loginEmail ? tab : 'credentials');
    setLoginForm({
      loginId: branch.loginId || branch.email || '',
      password: '',
      representativeName: branch.managerName || '',
    });
    setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setLoginMsg(null);
    setLoginErr(null);
  };

  const handleUpdateBranchPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginBranch || !profile) return;
    setLoginErr(null);
    setLoginMsg(null);
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setLoginErr('New password and confirm password do not match.');
      return;
    }
    setSaving(true);
    try {
      await updateBranchLoginPassword({
        branch: loginBranch,
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword,
        actor: profile,
      });
      setLoginMsg(`Password updated for ${loginBranch.loginId || loginBranch.loginEmail}`);
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Failed to update branch password');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBranchLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginBranch || !profile) return;
    setSaving(true);
    setLoginErr(null);
    setLoginMsg(null);
    try {
      const res = await setBranchLoginCredentials({
        branch: loginBranch,
        loginId: loginForm.loginId,
        password: loginForm.password,
        representativeName: loginForm.representativeName,
        actor: profile,
      });
      setLoginMsg(`Branch login ready: ${res.loginId}`);
      setLoginForm((prev) => ({ ...prev, password: '' }));
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Failed to set branch login');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReset = async () => {
    if (!loginBranch?.loginEmail) return;
    setSaving(true);
    setLoginErr(null);
    setLoginMsg(null);
    try {
      await sendBranchPasswordReset(loginBranch.loginEmail);
      setLoginMsg(`Password reset email sent to ${loginBranch.loginEmail}`);
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Failed to send reset email');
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

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="text-[#64748B]">Branch Login ID: </span>
                <span className="font-semibold text-[#1E293B] break-all">
                  {item.branch.loginId || item.branch.loginEmail || 'Not set'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {(item.branch.loginId || item.branch.loginEmail) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openLoginModal(item.branch, 'password')}
                  >
                    Update Password
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openLoginModal(item.branch, 'credentials')}
                >
                  <KeyRound className="size-3.5" />
                  {item.branch.loginId ? 'Replace ID' : 'Set ID & Pass'}
                </Button>
              </div>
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
                  router.push('/dashboard');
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

      <Modal
        open={Boolean(loginBranch)}
        onClose={() => setLoginBranch(null)}
        title={`Branch Login & Password — ${loginBranch?.name || ''}`}
        subtitle="Only the Super Admin can set or update branch login passwords"
      >
        <div className="space-y-4">
          {loginErr && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
              {loginErr}
            </div>
          )}
          {loginMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs font-medium text-[#16A34A]">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{loginMsg}</span>
            </div>
          )}

          {(loginBranch?.loginId || loginBranch?.loginEmail) && (
            <div className="grid grid-cols-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('password');
                  setLoginErr(null);
                  setLoginMsg(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  loginTab === 'password'
                    ? 'bg-white text-[#2563EB] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Update Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('credentials');
                  setLoginErr(null);
                  setLoginMsg(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  loginTab === 'credentials'
                    ? 'bg-white text-[#2563EB] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Replace Login ID & Pass
              </button>
            </div>
          )}

          {loginTab === 'password' && (loginBranch?.loginId || loginBranch?.loginEmail) ? (
            <form onSubmit={handleUpdateBranchPassword} className="space-y-4">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569]">
                Branch Login ID:{' '}
                <strong className="text-[#1E293B]">
                  {loginBranch.loginId || loginBranch.loginEmail}
                </strong>
              </div>

              <Input
                label="Current Password *"
                type="password"
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                placeholder="Enter existing branch password"
                required
              />

              <Input
                label="New Password (min 6 chars) *"
                type="password"
                minLength={6}
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                placeholder="Enter new password"
                required
              />

              <Input
                label="Confirm New Password *"
                type="password"
                minLength={6}
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                placeholder="Re-enter new password"
                required
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {loginBranch?.loginEmail && !loginBranch.loginEmail.endsWith('@branch.shivparvati.in') ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={handleSendReset}
                  >
                    Send Reset Email
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setLoginBranch(null)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={saving}>
                    <KeyRound className="size-4" />
                    {saving ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveBranchLogin} className="space-y-4">
              {loginBranch?.loginId && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569]">
                  Current Login ID: <strong className="text-[#1E293B]">{loginBranch.loginId}</strong>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Setting a new Login ID & Password automatically deactivates the previous branch login.
                  </p>
                </div>
              )}

              <Input
                label="Representative / Manager Name"
                value={loginForm.representativeName}
                onChange={(e) => setLoginForm({ ...loginForm, representativeName: e.target.value })}
                placeholder="e.g. Rajesh Kulkarni"
              />

              <Input
                label="Branch Login ID (Email or Username) *"
                type="text"
                value={loginForm.loginId}
                onChange={(e) => setLoginForm({ ...loginForm, loginId: e.target.value })}
                placeholder="e.g. mainbranch or main@shivparvatiprint.in"
                required
              />

              <Input
                label="Branch Login Password (min 6 chars) *"
                type="password"
                minLength={6}
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="Enter password for branch representative"
                required
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {loginBranch?.loginEmail && !loginBranch.loginEmail.endsWith('@branch.shivparvati.in') ? (
                  <Button type="button" size="sm" variant="outline" disabled={saving} onClick={handleSendReset}>
                    Send Reset Email
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setLoginBranch(null)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={saving}>
                    <KeyRound className="size-4" />
                    {saving ? 'Saving...' : 'Save Branch Login'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
