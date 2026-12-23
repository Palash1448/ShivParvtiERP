'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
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
  Maximize2,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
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

const SIDEBAR_STORAGE_KEY = 'sp_sidebar_collapsed';
const SIDEBAR_EVENT = 'sp-sidebar-toggle';
const BRANCH_ALLOWED_PATHS = new Set([
  '/services/give',
  '/jumbo',
  '/jambo',
  '/orders/new',
  '/orders',
  '/customers',
  '/billing',
]);

function subscribeSidebar(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(SIDEBAR_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(SIDEBAR_EVENT, cb);
  };
}

function getSidebarSnapshot(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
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
  const collapsed = useSyncExternalStore(subscribeSidebar, getSidebarSnapshot, () => false);

  const toggleCollapsed = () => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '0' : '1');
      window.dispatchEvent(new Event(SIDEBAR_EVENT));
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!loading && (!isConfigured || !profile)) {
      router.replace('/login');
      return;
    }
    if (!loading && profile && !isSuperAdmin && !BRANCH_ALLOWED_PATHS.has(pathname)) {
      router.replace('/services/give');
    }
  }, [loading, isConfigured, profile, isSuperAdmin, pathname, router]);

  if (loading || !profile || (!isSuperAdmin && !BRANCH_ALLOWED_PATHS.has(pathname))) {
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
    { label: 'Give Service', href: '/services/give', icon: Printer },
    { label: 'Add Services', href: '/services', icon: ListPlus },
    { label: 'Jumbo', href: '/jumbo', icon: Maximize2 },
    { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Branches', href: '/branches', icon: Building2 },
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
    { label: 'Give Service', href: '/services/give', icon: Printer },
    { label: 'Jumbo', href: '/jumbo', icon: Maximize2 },
    { label: 'New Order', href: '/orders/new', icon: PlusCircle },
    { label: 'Orders', href: '/orders', icon: ClipboardList },
    { label: 'Customers', href: '/customers', icon: Users },
    { label: 'Payments & Billing', href: '/billing', icon: CreditCard },
  ];

  const navItems = isSuperAdmin ? superAdminNav : branchNav;
  const userBranchName =
    branches.find((b) => b.id === profile.branchId)?.name || profile.branchId || 'Assigned Branch';

  const renderSidebar = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E8F0]">
      <div
        className={cn(
          'flex items-center border-b border-[#E2E8F0] py-4',
          isCollapsed ? 'flex-col gap-2 px-2' : 'justify-between gap-2 px-5'
        )}
      >
        <Link
          href="/services/give"
          className={cn('flex items-center min-w-0', isCollapsed ? 'justify-center' : 'gap-2.5')}
          title={settings.businessName || 'Shiv Parvati ERP'}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={settings.logoDataUrl || '/logo.png'}
            alt={settings.businessName || 'Shiv Parvati Copiers & Printers'}
            className="size-10 shrink-0 object-contain"
          />
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#1E293B]">
                {settings.businessName || 'Shiv Parvati ERP'}
              </p>
              <p className="truncate text-[11px] text-[#64748B]">
                {isSuperAdmin ? 'Super Admin Portal' : userBranchName}
              </p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-lg p-1.5 text-[#64748B] cursor-pointer lg:inline-flex hover:bg-slate-100 hover:text-[#1E293B]"
        >
          {isCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1 text-[#64748B] hover:bg-slate-100"
          aria-label="Close menu"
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
              title={isCollapsed ? item.label : undefined}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'relative flex items-center rounded-lg py-2 text-sm font-medium transition-colors',
                isCollapsed ? 'justify-center px-2' : 'justify-between gap-2.5 px-3',
                active
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B]'
              )}
            >
              <span className={cn('flex items-center min-w-0', !isCollapsed && 'gap-2.5')}>
                <Icon className={cn('size-4 shrink-0', active ? 'text-[#2563EB]' : 'text-[#64748B]')} />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </span>
              {item.badge ? (
                <span
                  className={cn(
                    'rounded-full bg-[#DC2626] font-semibold text-white',
                    isCollapsed
                      ? 'absolute top-1 right-1 size-2 p-0 text-[0px]'
                      : 'px-2 py-0.5 text-[11px]'
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}

        {isSuperAdmin && !isCollapsed && (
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

      <div className={cn('border-t border-[#E2E8F0] space-y-3', isCollapsed ? 'p-2.5' : 'p-4')}>
        {!isCollapsed && (
          <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
            <p className="truncate text-xs font-semibold text-[#1E293B]">{profile.name}</p>
            <p className="truncate text-[11px] text-[#64748B]">
              {ROLE_LABELS[profile.role]}
              {!isSuperAdmin ? ` · ${userBranchName}` : ''}
            </p>
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          title={isCollapsed ? 'Sign Out' : undefined}
          className={cn('w-full text-[#64748B]', isCollapsed ? 'justify-center px-0' : 'justify-start')}
          onClick={async () => {
            await signOut();
            router.replace('/login');
          }}
        >
          <LogOut className="size-4" />
          {!isCollapsed && 'Sign Out'}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'no-print hidden lg:block lg:shrink-0 lg:sticky lg:top-0 lg:h-screen transition-[width] duration-200',
          collapsed ? 'lg:w-20' : 'lg:w-64'
        )}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 h-full">{renderSidebar(false)}</div>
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

            {isSuperAdmin && (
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
            )}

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
