'use client';

import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/format';
import type { OrderStatus, PaymentStatus, StockTransferStatus } from '@/types/erp';

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[#E2E8F0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4',
        className
      )}
    >
      <div>
        <h3 className="text-base font-semibold text-[#1E293B]">{title}</h3>
        {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-[#2563EB] text-white hover:bg-blue-700 border border-transparent shadow-xs',
    secondary: 'bg-[#F8FAFC] text-[#1E293B] hover:bg-slate-100 border border-[#E2E8F0]',
    outline: 'bg-white text-[#1E293B] hover:bg-[#F8FAFC] border border-[#E2E8F0]',
    danger: 'bg-[#DC2626] text-white hover:bg-red-700 border border-transparent',
    ghost: 'bg-transparent text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 border border-transparent',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-sm',
  };
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}

export function Input({
  label,
  error,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="block text-xs font-medium text-[#1E293B]">{label}</span>}
      <input
        {...props}
        className={cn(
          'w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15 disabled:bg-[#F8FAFC] disabled:text-[#64748B]',
          error && 'border-[#DC2626]',
          className
        )}
      />
      {error && <span className="block text-xs text-[#DC2626]">{error}</span>}
    </label>
  );
}

export function Select({
  label,
  children,
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
}) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="block text-xs font-medium text-[#1E293B]">{label}</span>}
      <select
        {...props}
        className={cn(
          'w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15 disabled:bg-[#F8FAFC]',
          className
        )}
      >
        {children}
      </select>
    </label>
  );
}

export function Textarea({
  label,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
}) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="block text-xs font-medium text-[#1E293B]">{label}</span>}
      <textarea
        {...props}
        className={cn(
          'w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-blue-500/15',
          className
        )}
      />
    </label>
  );
}

type BadgeTone = 'blue' | 'green' | 'amber' | 'red' | 'slate' | 'purple';

export function Badge({
  children,
  tone = 'slate',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    blue: 'bg-blue-50 text-[#2563EB] border-blue-200',
    green: 'bg-green-50 text-[#16A34A] border-green-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-[#DC2626] border-red-200',
    slate: 'bg-slate-100 text-[#475569] border-[#E2E8F0]',
    purple: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const map: Record<OrderStatus, BadgeTone> = {
    'New Order': 'blue',
    'Design Pending': 'amber',
    'Design Approved': 'purple',
    'Printing in Progress': 'blue',
    Processing: 'amber',
    'Ready for Pickup': 'green',
    Delivered: 'green',
    Cancelled: 'red',
  };
  return <Badge tone={map[status] || 'slate'}>{status}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  if (status === 'paid') return <Badge tone="green">Paid</Badge>;
  if (status === 'partially_paid') return <Badge tone="amber">Partially Paid</Badge>;
  return <Badge tone="red">Unpaid</Badge>;
}

export function TransferStatusBadge({ status }: { status: StockTransferStatus }) {
  if (status === 'completed') return <Badge tone="green">Completed</Badge>;
  if (status === 'approved') return <Badge tone="blue">Approved</Badge>;
  if (status === 'rejected') return <Badge tone="red">Rejected</Badge>;
  return <Badge tone="amber">Pending</Badge>;
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'blue',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ReactNode;
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'slate';
}) {
  const iconBg = {
    blue: 'bg-blue-50 text-[#2563EB]',
    green: 'bg-green-50 text-[#16A34A]',
    amber: 'bg-amber-50 text-[#F59E0B]',
    red: 'bg-red-50 text-[#DC2626]',
    slate: 'bg-slate-100 text-[#64748B]',
  };
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#64748B] truncate">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#1E293B] truncate">{value}</p>
          {hint && <p className="mt-1 text-xs text-[#64748B] truncate">{hint}</p>}
        </div>
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', iconBg[tone])}>
          {icon}
        </div>
      </div>
    </Card>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div
        className={cn(
          'w-full rounded-xl border border-[#E2E8F0] bg-white shadow-xl max-h-[92vh] flex flex-col',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#1E293B]">{title}</h3>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-[#64748B] hover:bg-slate-100 hover:text-[#1E293B] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
              tone === 'danger' ? 'bg-red-50 text-[#DC2626]' : 'bg-amber-50 text-[#F59E0B]'
            )}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <p className="text-sm text-[#475569] leading-relaxed">{message}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing...' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-6 py-12 text-center">
      <p className="text-sm font-semibold text-[#1E293B]">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-[#64748B]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (p: number) => void;
}) {
  if (totalItems === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] px-5 py-3 text-xs text-[#64748B]">
      <span>
        Page <strong className="text-[#1E293B]">{page}</strong> of{' '}
        <strong className="text-[#1E293B]">{Math.max(1, totalPages)}</strong> ({totalItems} records)
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
