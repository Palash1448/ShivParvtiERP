'use client';

import React from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { formatINR, parseNumInput, type NumInput } from '@/lib/format';
import type { OrderLineItem } from '@/types/erp';

/** Compact - / input / + quantity control for summary panels. */
export function SummaryQtyControl({
  value,
  onChange,
  onStepCommit,
  onCommit,
  disabled,
  label,
}: {
  value: NumInput;
  onChange: (next: NumInput) => void;
  onStepCommit?: (nextQty: number) => void;
  onCommit?: () => void;
  disabled?: boolean;
  label?: string;
}) {
  const numericVal = Number(value) || 0;

  const step = (delta: number) => {
    const base = numericVal > 0 ? numericVal : delta > 0 ? 0 : 1;
    const next = Math.max(1, base + delta);
    if (onStepCommit) {
      onStepCommit(next);
    } else {
      onChange(next);
    }
  };

  return (
    <div className="flex items-center justify-between gap-2">
      {label && <span className="text-xs font-medium text-[#1E293B]">{label}</span>}
      <div className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-white">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={disabled || numericVal <= 1}
          aria-label="Decrease quantity"
          className="px-1.5 py-1 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Minus className="size-3" />
        </button>
        <input
          type="number"
          min={1}
          placeholder="Qty"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(parseNumInput(e.target.value, 0))}
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className="w-14 border-x border-[#E2E8F0] bg-white px-1.5 py-0.5 text-center text-xs font-semibold text-[#1E293B] focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => step(1)}
          disabled={disabled}
          aria-label="Increase quantity"
          className="px-1.5 py-1 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#1E293B] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Plus className="size-3" />
        </button>
      </div>
    </div>
  );
}

/** Open-job line item list with inline quantity controls and remove action. */
export function JobItemsSummaryList({
  items,
  qtyDrafts,
  disabled,
  showBothSideTag,
  onDraftChange,
  onCommitQty,
  onRemoveItem,
}: {
  items: OrderLineItem[];
  qtyDrafts: Record<string, NumInput>;
  disabled?: boolean;
  showBothSideTag?: boolean;
  onDraftChange: (itemId: string, next: NumInput) => void;
  onCommitQty: (itemId: string, nextQty: number) => void;
  onRemoveItem: (itemId: string) => void;
}) {
  return (
    <div className="divide-y divide-[#E2E8F0] rounded-lg border border-[#E2E8F0] max-h-64 overflow-y-auto">
      {items.map((item) => {
        const draft = qtyDrafts[item.id];
        const value = draft !== undefined ? draft : item.quantity;
        const previewQty = Number(value) || 0;
        const previewTotal = Math.round(previewQty * item.unitPrice * 100) / 100;

        return (
          <div key={item.id} className="px-3 py-2.5 text-xs space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-[#1E293B] truncate">{item.productName}</p>
                <p className="text-[11px] text-[#64748B]">
                  {formatINR(item.unitPrice)} / unit
                  {showBothSideTag && item.printingDetails?.includes('Both Side')
                    ? ' · Both Side (1 pg)'
                    : ''}
                </p>
              </div>
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  disabled={disabled}
                  className="text-[#DC2626] hover:bg-red-50 rounded p-0.5 cursor-pointer shrink-0"
                  title="Remove item"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <SummaryQtyControl
                value={value}
                disabled={disabled}
                onChange={(next) => onDraftChange(item.id, next)}
                onStepCommit={(nextQty) => onCommitQty(item.id, nextQty)}
                onCommit={() => {
                  if (draft === undefined) return;
                  const nextQty = Math.max(1, Number(draft) || item.quantity);
                  onCommitQty(item.id, nextQty);
                }}
              />
              <span className="font-semibold text-[#1E293B] shrink-0">
                {formatINR(previewTotal)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
