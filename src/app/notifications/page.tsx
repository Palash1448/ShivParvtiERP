'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CheckCheck,
  Clock,
  CreditCard,
  Package,
  Receipt,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { markAllNotificationsRead, markNotificationRead } from '@/lib/firestore-service';
import { formatINR, formatIndianDate, formatIndianDateTime, todayIST } from '@/lib/format';
import type { NotificationType } from '@/types/erp';

export default function NotificationsPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { notifications, scopedOrders, scopedInventory, settings } = useData();
  const [filterType, setFilterType] = useState<string>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const visibleNotifications = useMemo(() => {
    if (!profile) return [];
    return notifications.filter((n) => {
      if (!isSuperAdmin && n.targetRole === 'super_admin') return false;
      if (filterType !== 'all' && n.type !== filterType) return false;
      if (unreadOnly && n.readBy.includes(profile.uid)) return false;
      return true;
    });
  }, [notifications, profile, isSuperAdmin, filterType, unreadOnly]);

  // Live computed operational reminders (deliveries due soon & pending payments)
  const liveReminders = useMemo(() => {
    const today = todayIST(0);
    const soon = todayIST(settings.deliveryReminderDays || 2);
    const dueOrders = scopedOrders.filter(
      (o) =>
        o.orderStatus !== 'Delivered' &&
        o.orderStatus !== 'Cancelled' &&
        o.expectedDeliveryDate <= soon
    );
    const unpaidOrders = scopedOrders.filter(
      (o) => o.orderStatus !== 'Cancelled' && o.remainingBalance > 0
    );
    const lowStock = scopedInventory.filter((i) => i.quantity <= i.minStockLevel);
    return { today, dueOrders, unpaidOrders, lowStock };
  }, [scopedOrders, scopedInventory, settings.deliveryReminderDays]);

  const iconFor = (type: NotificationType) => {
    switch (type) {
      case 'low_stock':
        return <Package className="h-4 w-4 text-[#DC2626]" />;
      case 'stock_transfer':
        return <ArrowLeftRight className="h-4 w-4 text-[#2563EB]" />;
      case 'high_expense':
        return <Receipt className="h-4 w-4 text-[#F59E0B]" />;
      case 'delivery_due':
        return <Clock className="h-4 w-4 text-[#F59E0B]" />;
      case 'pending_payment':
        return <CreditCard className="h-4 w-4 text-[#DC2626]" />;
      default:
        return <Bell className="h-4 w-4 text-[#2563EB]" />;
    }
  };

  return (
    <AppShell
      title="Notifications & Alerts"
      subtitle="Stay ahead of low stock, upcoming deliveries, stock transfers, and high expenses"
      actions={
        profile && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => markAllNotificationsRead(notifications, profile.uid)}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        )
      }
    >
      {/* Live Operational Reminders */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-4 border-amber-200 bg-amber-50/40">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              Orders Nearing Delivery
            </p>
            <Badge tone="amber">{liveReminders.dueOrders.length}</Badge>
          </div>
          <div className="mt-2 space-y-1 text-xs text-[#475569]">
            {liveReminders.dueOrders.slice(0, 3).map((o) => (
              <p key={o.id} className="truncate">
                <strong>{o.orderNumber}</strong> · {o.customerName} ({formatIndianDate(o.expectedDeliveryDate)})
              </p>
            ))}
          </div>
        </Card>

        <Card className="p-4 border-red-200 bg-red-50/40">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#DC2626] flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" />
              Low Inventory Alerts
            </p>
            <Badge tone="red">{liveReminders.lowStock.length}</Badge>
          </div>
          <div className="mt-2 space-y-1 text-xs text-[#475569]">
            {liveReminders.lowStock.slice(0, 3).map((i) => (
              <p key={i.id} className="truncate">
                <strong>{i.name}</strong> · {i.quantity} {i.unit} left
              </p>
            ))}
          </div>
        </Card>

        <Card className="p-4 border-blue-200 bg-blue-50/40">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
              <CreditCard className="h-4 w-4" />
              Pending Customer Payments
            </p>
            <Badge tone="blue">{liveReminders.unpaidOrders.length}</Badge>
          </div>
          <div className="mt-2 space-y-1 text-xs text-[#475569]">
            {liveReminders.unpaidOrders.slice(0, 3).map((o) => (
              <p key={o.id} className="truncate">
                <strong>{o.customerName}</strong> · Due {formatINR(o.remainingBalance)}
              </p>
            ))}
          </div>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
          >
            <option value="all">All Notification Types</option>
            <option value="new_order">New Orders</option>
            <option value="delivery_due">Delivery Reminders</option>
            <option value="pending_payment">Pending Payments</option>
            <option value="low_stock">Low Stock</option>
            <option value="stock_transfer">Stock Transfers</option>
            <option value="high_expense">High Expenses</option>
          </select>
          <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Unread only
          </label>
        </div>
      </Card>

      {/* Notification Feed */}
      <Card>
        <CardHeader title="Alert Feed" subtitle="Real-time alerts from Firestore" />
        {visibleNotifications.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="All caught up"
              description="No notifications match the selected filter."
            />
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {visibleNotifications.map((n) => {
              const isRead = profile ? n.readBy.includes(profile.uid) : true;
              return (
                <div
                  key={n.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${
                    !isRead ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white">
                      {iconFor(n.type)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#1E293B]">{n.title}</p>
                        {!isRead && <Badge tone="blue">New</Badge>}
                      </div>
                      <p className="text-xs text-[#64748B] mt-0.5">{n.message}</p>
                      <p className="text-[11px] text-[#94A3B8] mt-1">
                        {formatIndianDateTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {n.link && (
                      <Link href={n.link}>
                        <Button size="sm" variant="outline">
                          Open
                        </Button>
                      </Link>
                    )}
                    {!isRead && profile && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => markNotificationRead(n.id, profile.uid, n.readBy)}
                      >
                        Mark read
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </AppShell>
  );
}
