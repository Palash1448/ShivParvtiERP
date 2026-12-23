'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  TransferStatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import {
  completeStockTransfer,
  createStockTransferRequest,
  rejectStockTransfer,
} from '@/lib/firestore-service';
import { formatIndianDateTime, parseNumInput, type NumInput } from '@/lib/format';
import type { StockTransfer } from '@/types/erp';

export default function TransfersPage() {
  const { profile, isSuperAdmin } = useAuth();
  const { branches, inventory, stockTransfers } = useData();

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedFromBranchId, setFromBranchId] = useState(profile?.branchId || 'branch-1');
  const fromBranchId = isSuperAdmin ? selectedFromBranchId : profile?.branchId || selectedFromBranchId;
  const [toBranchId, setToBranchId] = useState('branch-2');
  const [inventoryId, setInventoryId] = useState('');
  const [quantity, setQuantity] = useState<NumInput>('');
  const [note, setNote] = useState('');
  const [autoComplete, setAutoComplete] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    transfer: StockTransfer;
    action: 'complete' | 'reject';
  } | null>(null);

  const sourceItems = useMemo(
    () => inventory.filter((i) => i.branchId === fromBranchId && i.quantity > 0),
    [inventory, fromBranchId]
  );

  const selectedItem = sourceItems.find((i) => i.id === inventoryId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedItem) return;
    setErr(null);
    if (fromBranchId === toBranchId) {
      setErr('Source and destination branches must be different.');
      return;
    }
    const qty = Number(quantity) || 0;
    if (qty < 1) {
      setErr('Enter quantity (minimum 1).');
      return;
    }
    if (qty > selectedItem.quantity) {
      setErr(`Only ${selectedItem.quantity} ${selectedItem.unit} available in source branch.`);
      return;
    }

    const fromBranch = branches.find((b) => b.id === fromBranchId)!;
    const toBranch = branches.find((b) => b.id === toBranchId)!;

    setSaving(true);
    try {
      await createStockTransferRequest({
        fromBranch,
        toBranch,
        item: selectedItem,
        quantity: qty,
        note: note.trim() || 'Inter-branch stock balancing',
        actor: profile,
        autoComplete: isSuperAdmin && autoComplete,
      });
      setModalOpen(false);
      setNote('');
      setQuantity('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Transfer failed');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!profile || !confirmAction) return;
    setSaving(true);
    setErr(null);
    try {
      if (confirmAction.action === 'complete') {
        await completeStockTransfer(confirmAction.transfer, profile);
      } else {
        await rejectStockTransfer(confirmAction.transfer, profile);
      }
      setConfirmAction(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update transfer');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Inter-Branch Stock Transfers"
      subtitle="Move paper, ink, toner, and gifting stock smoothly between outlets"
      actions={
        <Button
          size="sm"
          onClick={() => {
            setErr(null);
            const nextFrom = isSuperAdmin
              ? branches[0]?.id || 'branch-1'
              : profile?.branchId || 'branch-1';
            setFromBranchId(nextFrom);
            setToBranchId(branches.find((b) => b.id !== nextFrom)?.id || 'branch-2');
            setInventoryId('');
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New Stock Transfer
        </Button>
      }
    >
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-[#DC2626]">
          {err}
        </div>
      )}

      <Card>
        {stockTransfers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No stock transfers yet"
              description="Transfer inventory across Main Branch, Branch 2, and Branch 3 anytime."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium">Route</th>
                  <th className="px-4 py-3 font-medium">Quantity</th>
                  <th className="px-4 py-3 font-medium">Requested By</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {stockTransfers.map((tr) => {
                  const canApprove =
                    tr.status === 'pending' &&
                    (isSuperAdmin || profile?.branchId === tr.fromBranchId);
                  return (
                    <tr key={tr.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E293B]">{tr.itemName}</p>
                        <p className="text-xs text-[#64748B] font-mono">{tr.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-medium text-[#1E293B]">{tr.fromBranchName}</span>
                        <ArrowLeftRight className="inline mx-1.5 h-3.5 w-3.5 text-[#64748B]" />
                        <span className="font-medium text-[#2563EB]">{tr.toBranchName}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#1E293B]">
                        {tr.quantity} {tr.unit}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">
                        <p>{tr.requestedByName}</p>
                        <p>{formatIndianDateTime(tr.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <TransferStatusBadge status={tr.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#64748B]">{tr.note}</td>
                      <td className="px-4 py-3 text-right">
                        {canApprove ? (
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              onClick={() =>
                                setConfirmAction({ transfer: tr, action: 'complete' })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Complete
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setConfirmAction({ transfer: tr, action: 'reject' })
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B]">
                            {tr.approvedByName ? `By ${tr.approvedByName}` : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Initiate Stock Transfer"
        subtitle="Transfers automatically update stock balances and movement logs in both branches"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {err && <p className="text-xs text-[#DC2626]">{err}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="From Branch"
              disabled={!isSuperAdmin}
              value={fromBranchId}
              onChange={(e) => {
                setFromBranchId(e.target.value);
                setInventoryId('');
              }}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
            <Select
              label="To Branch"
              value={toBranchId}
              onChange={(e) => setToBranchId(e.target.value)}
            >
              {branches
                .filter((b) => b.id !== fromBranchId)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </Select>
          </div>

          <Select
            label="Select Inventory Item *"
            value={inventoryId}
            onChange={(e) => setInventoryId(e.target.value)}
            required
          >
            <option value="">-- Choose available stock ({sourceItems.length}) --</option>
            {sourceItems.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.quantity} {i.unit} available)
              </option>
            ))}
          </Select>

          <Input
            label={`Quantity ${selectedItem ? `(${selectedItem.unit})` : ''}`}
            type="number"
            min={1}
            max={selectedItem?.quantity || 9999}
            placeholder="Enter qty"
            value={quantity}
            onChange={(e) => setQuantity(parseNumInput(e.target.value, 0))}
            required
          />

          <Input
            label="Transfer Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Urgent requirement for corporate gift order"
          />

          {isSuperAdmin && (
            <label className="flex items-center gap-2 text-xs text-[#1E293B] cursor-pointer">
              <input
                type="checkbox"
                checked={autoComplete}
                onChange={(e) => setAutoComplete(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Execute transfer immediately (deduct source & credit destination now)
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Processing...' : 'Submit Transfer'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.action === 'complete'
            ? 'Approve & Execute Stock Transfer?'
            : 'Reject Stock Transfer?'
        }
        message={
          confirmAction?.action === 'complete'
            ? `Move ${confirmAction.transfer.quantity} ${confirmAction.transfer.unit} of ${confirmAction.transfer.itemName} from ${confirmAction.transfer.fromBranchName} to ${confirmAction.transfer.toBranchName}?`
            : `Reject transfer request for ${confirmAction?.transfer.itemName}?`
        }
        confirmLabel={confirmAction?.action === 'complete' ? 'Complete Transfer' : 'Reject'}
        tone={confirmAction?.action === 'reject' ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </AppShell>
  );
}
