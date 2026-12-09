'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  ListPlus,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  Printer,
  Receipt,
  Settings,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { cn } from '@/lib/format';
import { ROLE_LABELS } from '@/types/erp';
import { Button } from './ui';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, loading, isConfigured, isSuperAdmin, signOut } = useAuth();
  const {
    branches,
    settings,
    activeBranchFilter,
    setActiveBranchFilter,
    unreadNotificationsCount,
    firestoreError,
  } = useData();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && (!isConfigured || !profile)) {
      router.replace('/login');
    }
  }, [loading, isConfigured, profile, router]);

  if (loading || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="text-center space-y-2">
          <div className="mx-auto size-8 animate-spin rounded-full border-2 border-[#2563EB] border-t-transparent" />
          <p className="text-sm text-[#64748B]">Loading workspace...</p>
        </div>
      </div>
    );
  }

  const superAdminNav: NavItem[] = [
    { label: 'Overview', href: '/', icon: LayoutDashboard },
    { label: 'Branches', href: '/branches', icon: Building2 },
    { label: 'Give Service', href: '/services/give', icon: Printer },
    { label: 'Add Services', href: '/services', icon: ListPlus },
    { label: 'Orders', href: '/orders', icon: ClipboardList },
    { label: 'Customers', href: '/customers', icon: Users },
    { label: 'Inventory', href: '/inventory', icon: Package },
    { label: 'Stock Transfers', href: '/transfers', icon: ArrowLeftRight },
    { label: 'Employees', href: '/employees', icon: UserCheck },
    { label: 'Expenses', href: '/expenses', icon: Receipt },
    { label: 'Payments & Invoices', href: '/billing', icon: CreditCard },
    { label: 'Reports & Analytics', href: '/reports', icon: BarChart3 },
    { label: 'Notifications', href: '/notifications', icon: Bell, badge: unreadNotificationsCount },
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  const branchNav: NavItem[] = [
    { label: 'Dashboard', href: '/', icon: LayoutDashboard },
    { label: 'Give Service', href: '/services/give', icon: Printer },
    { label: 'Add Services', href: '/services', icon: ListPlus },
    { label: 'New Order', href: '/orders/new', icon: PlusCircle },
    { label: 'All Orders', href: '/orders', icon: ClipboardList },
    { label: 'Customers', href: '/customers', icon: Users },
    { label: 'Inventory', href: '/inventory', icon: Package },
    ...(profile.role === 'branch_manager'
      ? [{ label: 'Stock Transfers', href: '/transfers', icon: ArrowLeftRight }]
      : []),
    { label: 'Expenses', href: '/expenses', icon: Receipt },
    { label: 'Payments & Billing', href: '/billing', icon: CreditCard },
    { label: 'Reports', href: '/reports', icon: BarChart3 },
    { label: 'Notifications', href: '/notifications', icon: Bell, badge: unreadNotificationsCount },
  ];

  const navItems = isSuperAdmin ? superAdminNav : branchNav;
  const userBranchName =
    branches.find((b) => b.id === profile.branchId)?.name || profile.branchId || 'Assigned Branch';

  const SidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E8F0]">
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={settings.logoDataUrl || '/logo.png'}
            alt={settings.businessName || 'Shiv Parvati Copiers & Printers'}
            className="size-10 shrink-0 object-contain"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#1E293B]">
              {settings.businessName || 'Shiv Parvati ERP'}
            </p>
            <p className="truncate text-[11px] text-[#64748B]">
              {isSuperAdmin ? 'Super Admin Portal' : userBranchName}
            </p>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-[#64748B] hover:bg-slate-100"
        >
          <X className="size-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href ||
                (item.href !== '/orders' &&
                  item.href !== '/services' &&
                  pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]'
              )}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={cn('size-4 shrink-0', active ? 'text-[#2563EB]' : 'text-[#64748B]')} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[11px] font-semibold text-white">
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}

        {isSuperAdmin && (
          <div className="pt-4 mt-4 border-t border-[#E2E8F0] space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Branch View
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveBranchFilter('all');
                setMobileOpen(false);
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeBranchFilter === 'all'
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]'
              )}
            >
              <span>All 3 Branches</span>
            </button>
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setActiveBranchFilter(b.id);
                  setMobileOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  activeBranchFilter === b.id
                    ? 'bg-blue-50 text-[#2563EB]'
                    : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]'
                )}
              >
                <span className="truncate">{b.name}</span>
                {!b.active && <span className="text-[10px] text-[#DC2626]">Off</span>}
              </button>
            ))}
          </div>
        )}
      </nav>

      <div className="border-t border-[#E2E8F0] p-4 space-y-3">
        <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
          <p className="truncate text-xs font-semibold text-[#1E293B]">{profile.name}</p>
          <p className="truncate text-[11px] text-[#64748B]">
            {ROLE_LABELS[profile.role]}
            {!isSuperAdmin ? ` · ${userBranchName}` : ''}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start text-[#64748B]"
          onClick={async () => {
            await signOut();
            router.replace('/login');
          }}
        >
          <LogOut className="size-4" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 h-full">{SidebarContent}</div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg border border-[#E2E8F0] p-2 text-[#1E293B] hover:bg-[#F8FAFC]"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold text-[#1E293B]">{title}</h1>
              {subtitle && <p className="truncate text-xs text-[#64748B]">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSuperAdmin ? (
              <select
                value={activeBranchFilter}
                onChange={(e) => setActiveBranchFilter(e.target.value)}
                aria-label="Filter by branch"
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#1E293B] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">All 3 Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {!b.active ? '(Inactive)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-[#2563EB]">
                {userBranchName}
              </span>
            )}

            <Link href="/orders/new">
              <Button size="sm">
                <PlusCircle className="size-4" />
                New Order
              </Button>
            </Link>

            <Link
              href="/notifications"
              className="relative rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]"
              aria-label="Notifications"
            >
              <Bell className="size-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </Link>

            {actions}
          </div>
        </header>

        <main className="mx-auto w-full max-w-360 flex-1 space-y-6 p-4 sm:p-6">
          {firestoreError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
              <strong>Firestore Access Error:</strong> {firestoreError}
            </div>
          )}
          {isSuperAdmin && activeBranchFilter !== 'all' && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-[#1E293B]">
              <span>
                Viewing Branch Portal:{' '}
                <strong className="text-[#2563EB]">
                  {branches.find((b) => b.id === activeBranchFilter)?.name || activeBranchFilter}
                </strong>{' '}
                (all pages filtered to this outlet)
              </span>
              <button
                type="button"
                onClick={() => setActiveBranchFilter('all')}
                className="font-semibold text-[#2563EB] cursor-pointer hover:underline"
              >
                Show All 3 Branches
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
