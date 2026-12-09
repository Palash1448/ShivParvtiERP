'use client';

import React, { useMemo, useState } from 'react';
import { Activity, Edit3, Plus, Search, ShieldCheck, UserCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { createEmployeeWithLogin, updateEmployeeAndProfile } from '@/lib/firestore-service';
import { formatINR, formatIndianDateTime, todayIST } from '@/lib/format';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABELS,
  type Employee,
  type PermissionKey,
  type UserRole,
} from '@/types/erp';

const ALL_PERMISSIONS: Array<{ key: PermissionKey; label: string }> = [
  { key: 'orders.create', label: 'Create Orders' },
  { key: 'orders.edit', label: 'Edit / Update Orders' },
  { key: 'orders.delete', label: 'Delete / Cancel Orders' },
  { key: 'customers.manage', label: 'Manage Customers' },
  { key: 'inventory.manage', label: 'Manage Inventory' },
  { key: 'transfers.manage', label: 'Stock Transfers' },
  { key: 'expenses.create', label: 'Record Expenses' },
  { key: 'billing.manage', label: 'Payments & Invoices' },
  { key: 'reports.view', label: 'View Reports' },
];

export default function EmployeesPage() {
  const { isSuperAdmin } = useAuth();
  const { branches, scopedEmployees, activityLogs } = useData();

  const [tab, setTab] = useState<'team' | 'activity'>('team');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'branch_employee' as UserRole,
    branchId: branches[0]?.id || 'branch-1',
    joiningDate: todayIST(0),
    active: true,
    permissions: DEFAULT_ROLE_PERMISSIONS.branch_employee as PermissionKey[],
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedEmployees.filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.phone.includes(q)
    );
  }, [scopedEmployees, search]);

  if (!isSuperAdmin) {
    return (
      <AppShell title="Employees">
        <Card className="p-8 text-center text-sm text-[#64748B]">
          Employee credentials and role assignments are managed by the Super Admin.
        </Card>
      </AppShell>
    );
  }

  const openModal = (emp?: Employee) => {
    setErr(null);
    if (emp) {
      setEditing(emp);
      setForm({
        name: emp.name,
        email: emp.email,
        password: '',
        phone: emp.phone,
        role: emp.role,
        branchId: emp.branchId,
        joiningDate: emp.joiningDate,
        active: emp.active,
        permissions: emp.permissions?.length
          ? emp.permissions
          : DEFAULT_ROLE_PERMISSIONS[emp.role],
      });
    } else {
      setEditing(null);
      setForm({
        name: '',
        email: '',
        password: '',
        phone: '',
        role: 'branch_employee',
        branchId: branches[0]?.id || 'branch-1',
        joiningDate: todayIST(0),
        active: true,
        permissions: DEFAULT_ROLE_PERMISSIONS.branch_employee,
      });
    }
    setModalOpen(true);
  };

  const togglePerm = (perm: PermissionKey) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      if (editing) {
        await updateEmployeeAndProfile(
          {
            ...editing,
            name: form.name.trim(),
            phone: form.phone.trim(),
            role: form.role,
            branchId: form.branchId,
            joiningDate: form.joiningDate,
            active: form.active,
            permissions: form.permissions,
          },
          form.password.trim() || undefined
        );
      } else {
        await createEmployeeWithLogin({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password.trim() || undefined,
          phone: form.phone.trim(),
          role: form.role,
          branchId: form.branchId,
          joiningDate: form.joiningDate,
          active: form.active,
          permissions: form.permissions,
        });
      }
      setModalOpen(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save employee');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Employee Management"
      subtitle="Create staff logins, assign branches & permissions, and monitor sales performance"
      actions={
        <Button size="sm" onClick={() => openModal()}>
          <Plus className="h-4 w-4" />
          Add Employee
        </Button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={tab === 'team' ? 'primary' : 'outline'}
            onClick={() => setTab('team')}
          >
            <UserCheck className="h-4 w-4" />
            Staff Directory ({filtered.length})
          </Button>
          <Button
            size="sm"
            variant={tab === 'activity' ? 'primary' : 'outline'}
            onClick={() => setTab('activity')}
          >
            <Activity className="h-4 w-4" />
            Employee Activity ({activityLogs.length})
          </Button>
        </div>
      </div>

      {tab === 'team' ? (
        <>
          <Card className="p-4">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee by name, email, or phone..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </Card>

          <Card>
            {filtered.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No employees found" description="Add your branch staff members." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Branch</th>
                      <th className="px-4 py-3 font-medium">Orders Handled</th>
                      <th className="px-4 py-3 font-medium">Total Sales</th>
                      <th className="px-4 py-3 font-medium">Login Access</th>
                      <th className="px-4 py-3 font-medium text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filtered.map((emp) => (
                      <tr key={emp.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#1E293B]">{emp.name}</p>
                          <p className="text-xs text-[#64748B]">
                            {emp.email} · {emp.phone}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={emp.role === 'super_admin' ? 'purple' : 'blue'}>
                            {ROLE_LABELS[emp.role]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#475569]">
                          {emp.role === 'super_admin'
                            ? 'All Branches'
                            : branches.find((b) => b.id === emp.branchId)?.name || emp.branchId}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#1E293B]">
                          {emp.salesHandledCount}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#16A34A]">
                          {formatINR(emp.totalSalesAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Badge tone={emp.active ? 'green' : 'red'}>
                              {emp.active ? 'Active' : 'Disabled'}
                            </Badge>
                            {emp.uid && (
                              <span title="Firebase Login Linked">
                                <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="ghost" onClick={() => openModal(emp)}>
                            <Edit3 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader
            title="Staff Activity Log"
            subtitle="Recent orders, payments, and expense entries logged by employees"
          />
          <div className="divide-y divide-[#E2E8F0]">
            {activityLogs.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No activity recorded yet"
                  description="Actions performed by staff across outlets appear here in real time."
                />
              </div>
            ) : (
              activityLogs.slice(0, 40).map((log) => (
                <div key={log.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-medium text-[#1E293B]">
                      {log.userName} · <span className="text-[#2563EB]">{log.action}</span>
                    </p>
                    <p className="text-[#64748B]">
                      {log.entityId} — {log.details}
                    </p>
                  </div>
                  <div className="text-right text-[#64748B]">
                    <p>{branches.find((b) => b.id === log.branchId)?.name || log.branchId}</p>
                    <p>{formatIndianDateTime(log.createdAt)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Employee & Create Login'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {err && <p className="text-xs text-[#DC2626]">{err}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Full Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <Input
              label="Mobile Number *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Login ID / Email *"
              type="text"
              disabled={Boolean(editing)}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="branch-id or staff@shivparvatiprint.in"
              required
            />
            {!editing || !editing.uid ? (
              <Input
                label={editing ? 'Set Login Password (min 6 chars)' : 'Login Password (min 6 chars)'}
                type="password"
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Creates branch login account"
              />
            ) : (
              <Input
                label="Joining Date"
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Role"
              value={form.role}
              onChange={(e) => {
                const role = e.target.value as UserRole;
                setForm({ ...form, role, permissions: DEFAULT_ROLE_PERMISSIONS[role] });
              }}
            >
              {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>

            <Select
              label="Assigned Branch"
              disabled={form.role === 'super_admin'}
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[#1E293B]">Permissions</p>
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              {ALL_PERMISSIONS.map((p) => (
                <label key={p.key} className="flex items-center gap-2 text-xs text-[#1E293B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(p.key)}
                    onChange={() => togglePerm(p.key)}
                    className="h-3.5 w-3.5 rounded"
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="h-4 w-4 rounded"
            />
            Account Active (can sign in to branch portal)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Employee'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
