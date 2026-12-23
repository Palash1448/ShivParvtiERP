'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownUp, Edit3, History, Package, Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  KpiCard,
  Modal,
  Pagination,
  Select,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useData } from '@/context/DataContext';
import { adjustInventoryStock, saveInventoryItem } from '@/lib/firestore-service';
import { formatINR, formatIndianDateTime, parseNumInput, type NumInput } from '@/lib/format';
import {
  INVENTORY_CATEGORIES,
  type InventoryCategory,
  type InventoryItem,
  type StockMovementType,
} from '@/types/erp';

const PAGE_SIZE = 10;

export default function InventoryPage() {
  const { profile, isSuperAdmin } = useAuth();
  const {
    branches,
    scopedInventory,
    scopedMovements,
    activeBranchFilter,
  } = useData();

  const [tab, setTab] = useState<'items' | 'history'>('items');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [itemModal, setItemModal] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [itemForm, setItemForm] = useState({
    branchId: activeBranchFilter !== 'all' ? activeBranchFilter : profile?.branchId || 'branch-1',
    name: '',
    sku: '',
    category: 'Paper' as InventoryCategory,
    unit: 'Ream',
    quantity: '' as NumInput,
    minStockLevel: '' as NumInput,
    purchasePrice: '' as NumInput,
    sellingPrice: '' as NumInput,
    supplierName: '',
    supplierPhone: '',
  });

  const [adjustForm, setAdjustForm] = useState({
    type: 'stock_in' as Extract<StockMovementType, 'stock_in' | 'stock_out' | 'damaged' | 'adjustment'>,
    quantity: '' as NumInput,
    note: '',
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedInventory.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (lowOnly && item.quantity > item.minStockLevel) return false;
      if (q) {
        const hit =
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.supplierName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [scopedInventory, catFilter, lowOnly, search]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const paginated = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totalValuation = useMemo(
    () => scopedInventory.reduce((s, i) => s + i.quantity * (i.purchasePrice || 0), 0),
    [scopedInventory]
  );
  const lowCount = useMemo(
    () => scopedInventory.filter((i) => i.quantity <= i.minStockLevel).length,
    [scopedInventory]
  );

  const openItemModal = (item?: InventoryItem) => {
    setErr(null);
    if (item) {
      setEditing(item);
      setItemForm({
        branchId: item.branchId,
        name: item.name,
        sku: item.sku,
        category: item.category,
        unit: item.unit,
        quantity: item.quantity,
        minStockLevel: item.minStockLevel,
        purchasePrice: item.purchasePrice,
        sellingPrice: item.sellingPrice,
        supplierName: item.supplierName,
        supplierPhone: item.supplierPhone,
      });
    } else {
      setEditing(null);
      setItemForm({
        branchId:
          activeBranchFilter !== 'all' ? activeBranchFilter : profile?.branchId || 'branch-1',
        name: '',
        sku: '',
        category: 'Paper',
        unit: 'Ream',
        quantity: '' as NumInput,
        minStockLevel: '' as NumInput,
        purchasePrice: '' as NumInput,
        sellingPrice: '' as NumInput,
        supplierName: '',
        supplierPhone: '',
      });
    }
    setItemModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setErr(null);
    try {
      await saveInventoryItem(
        {
          branchId: isSuperAdmin ? itemForm.branchId : profile.branchId || itemForm.branchId,
          name: itemForm.name.trim(),
          sku: itemForm.sku.trim().toUpperCase(),
          category: itemForm.category,
          unit: itemForm.unit.trim(),
          quantity: Number(itemForm.quantity) || 0,
          minStockLevel: Number(itemForm.minStockLevel) || 0,
          purchasePrice: Number(itemForm.purchasePrice) || 0,
          sellingPrice: Number(itemForm.sellingPrice) || 0,
          supplierName: itemForm.supplierName.trim(),
          supplierPhone: itemForm.supplierPhone.trim(),
        },
        profile,
        editing?.id
      );
      setItemModal(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !adjustItem) return;
    setSaving(true);
    setErr(null);
    try {
      const bName =
        branches.find((b) => b.id === adjustItem.branchId)?.name || adjustItem.branchId;
      await adjustInventoryStock({
        item: adjustItem,
        branchName: bName,
        type: adjustForm.type,
        quantity: Number(adjustForm.quantity) || 0,
        note: adjustForm.note.trim() || `${adjustForm.type.replace('_', ' ')} entry`,
        actor: profile,
      });
      setAdjustItem(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to adjust stock');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Inventory Management"
      subtitle="Track paper, ink, toner, gift items, stock movements, and low-stock alerts"
      actions={
        <Button size="sm" onClick={() => openItemModal()}>
          <Plus className="h-4 w-4" />
          Add Inventory Item
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Total SKUs"
          value={scopedInventory.length}
          hint="Items tracked in selected scope"
          icon={<Package className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Stock Valuation"
          value={formatINR(totalValuation)}
          hint="Based on purchase cost"
          icon={<ArrowDownUp className="h-5 w-5" />}
          tone="green"
        />
        <KpiCard
          label="Low-Stock Alerts"
          value={lowCount}
          hint="At or below minimum threshold"
          icon={<AlertTriangle className="h-5 w-5" />}
          tone={lowCount > 0 ? 'red' : 'slate'}
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={tab === 'items' ? 'primary' : 'outline'}
          onClick={() => setTab('items')}
        >
          <Package className="h-4 w-4" />
          Stock Items ({filteredItems.length})
        </Button>
        <Button
          size="sm"
          variant={tab === 'history' ? 'primary' : 'outline'}
          onClick={() => setTab('history')}
        >
          <History className="h-4 w-4" />
          Stock Movement History ({scopedMovements.length})
        </Button>
      </div>

      {tab === 'items' ? (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search item name, SKU, or supplier..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B]"
              >
                <option value="all">All Categories</option>
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={lowOnly}
                  onChange={(e) => {
                    setLowOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-[#E2E8F0]"
                />
                Low-stock only
              </label>
            </div>
          </Card>

          <Card>
            {paginated.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No inventory items found"
                  description="Add stock items or clear filters."
                  action={
                    <Button size="sm" onClick={() => openItemModal()}>
                      Add Item
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Item & SKU</th>
                        <th className="px-4 py-3 font-medium">Category</th>
                        {isSuperAdmin && <th className="px-4 py-3 font-medium">Branch</th>}
                        <th className="px-4 py-3 font-medium">Available</th>
                        <th className="px-4 py-3 font-medium">Min Level</th>
                        <th className="px-4 py-3 font-medium">Purchase / Sell</th>
                        <th className="px-4 py-3 font-medium">Supplier</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {paginated.map((item) => {
                        const isLow = item.quantity <= item.minStockLevel;
                        return (
                          <tr key={item.id} className="hover:bg-[#F8FAFC]">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#1E293B]">{item.name}</p>
                              <p className="text-xs text-[#64748B] font-mono">{item.sku}</p>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#475569]">{item.category}</td>
                            {isSuperAdmin && (
                              <td className="px-4 py-3 text-xs text-[#64748B]">
                                {branches.find((b) => b.id === item.branchId)?.name || item.branchId}
                              </td>
                            )}
                            <td className="px-4 py-3">
                              <Badge tone={isLow ? 'red' : 'green'}>
                                {item.quantity} {item.unit}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#64748B]">
                              {item.minStockLevel} {item.unit}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-medium text-[#1E293B]">
                                {formatINR(item.purchasePrice)}
                              </p>
                              {item.sellingPrice > 0 && (
                                <p className="text-[#64748B]">Sell: {formatINR(item.sellingPrice)}</p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#64748B]">
                              <p>{item.supplierName || '—'}</p>
                              <p>{item.supplierPhone}</p>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setErr(null);
                                    setAdjustForm({ type: 'stock_in', quantity: '', note: '' });
                                    setAdjustItem(item);
                                  }}
                                >
                                  Update Stock
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openItemModal(item)}
                                  title="Edit item"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={filteredItems.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader
            title="Inventory Movement History"
            subtitle="Complete audit trail of stock-in, stock-out, damaged, order deductions, and branch transfers"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs uppercase text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3 font-medium">Date & Time</th>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Change</th>
                  <th className="px-4 py-3 font-medium">Before → After</th>
                  <th className="px-4 py-3 font-medium">Employee</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {scopedMovements.slice(0, 50).map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAFC] text-xs">
                    <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                      {formatIndianDateTime(m.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#1E293B]">
                      {m.itemName} <span className="text-[#64748B]">({m.sku})</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          m.quantityDelta > 0
                            ? 'green'
                            : m.type === 'damaged'
                            ? 'red'
                            : 'amber'
                        }
                      >
                        {m.type.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td
                      className={`px-4 py-3 font-semibold ${
                        m.quantityDelta >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                      }`}
                    >
                      {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">
                      {m.previousQty} → <strong className="text-[#1E293B]">{m.newQty}</strong>
                    </td>
                    <td className="px-4 py-3 text-[#1E293B]">{m.performedByName}</td>
                    <td className="px-4 py-3 text-[#64748B]">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Item Modal */}
      <Modal
        open={itemModal}
        onClose={() => setItemModal(false)}
        title={editing ? `Edit ${editing.name}` : 'Add New Inventory Item'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          {err && <p className="text-xs text-[#DC2626]">{err}</p>}
          {isSuperAdmin && !editing && (
            <Select
              label="Branch"
              value={itemForm.branchId}
              onChange={(e) => setItemForm({ ...itemForm, branchId: e.target.value })}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Item Name *"
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              required
            />
            <Input
              label="SKU *"
              value={itemForm.sku}
              onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value.toUpperCase() })}
              placeholder="PAP-A4-75"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Category"
              value={itemForm.category}
              onChange={(e) =>
                setItemForm({ ...itemForm, category: e.target.value as InventoryCategory })
              }
            >
              {INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input
              label="Unit of Measurement *"
              value={itemForm.unit}
              onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
              placeholder="Ream, Pack, Bottle, Piece"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={editing ? 'Available Quantity' : 'Opening Quantity *'}
              type="number"
              min={0}
              disabled={Boolean(editing)}
              placeholder="0"
              value={itemForm.quantity}
              onChange={(e) => setItemForm({ ...itemForm, quantity: parseNumInput(e.target.value, 0) })}
              required
            />
            <Input
              label="Minimum Stock Level *"
              type="number"
              min={0}
              placeholder="e.g. 10"
              value={itemForm.minStockLevel}
              onChange={(e) =>
                setItemForm({ ...itemForm, minStockLevel: parseNumInput(e.target.value, 0) })
              }
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Purchase Price (₹)"
              type="number"
              step="0.01"
              min={0}
              placeholder="0.00"
              value={itemForm.purchasePrice}
              onChange={(e) =>
                setItemForm({ ...itemForm, purchasePrice: parseNumInput(e.target.value, 0) })
              }
            />
            <Input
              label="Selling Price (₹, optional)"
              type="number"
              step="0.01"
              min={0}
              placeholder="0.00"
              value={itemForm.sellingPrice}
              onChange={(e) =>
                setItemForm({ ...itemForm, sellingPrice: parseNumInput(e.target.value, 0) })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Supplier Name"
              value={itemForm.supplierName}
              onChange={(e) => setItemForm({ ...itemForm, supplierName: e.target.value })}
            />
            <Input
              label="Supplier Phone"
              value={itemForm.supplierPhone}
              onChange={(e) => setItemForm({ ...itemForm, supplierPhone: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setItemModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Item'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={adjustItem ? `Update Stock: ${adjustItem.name}` : ''}
        subtitle={
          adjustItem ? `Current stock: ${adjustItem.quantity} ${adjustItem.unit}` : ''
        }
        maxWidth="max-w-md"
      >
        {adjustItem && (
          <form onSubmit={handleAdjustSubmit} className="space-y-4">
            {err && <p className="text-xs text-[#DC2626]">{err}</p>}
            <Select
              label="Movement Type"
              value={adjustForm.type}
              onChange={(e) =>
                setAdjustForm({
                  ...adjustForm,
                  type: e.target.value as typeof adjustForm.type,
                })
              }
            >
              <option value="stock_in">Stock In (Add Received Stock)</option>
              <option value="stock_out">Stock Out (Used / Issued)</option>
              <option value="damaged">Damaged / Spoiled Stock</option>
              <option value="adjustment">Stock Audit Adjustment (Set Exact Qty)</option>
            </Select>
            <Input
              label={
                adjustForm.type === 'adjustment'
                  ? `Exact New Quantity (${adjustItem.unit})`
                  : `Quantity (${adjustItem.unit})`
              }
              type="number"
              min={adjustForm.type === 'adjustment' ? 0 : 1}
              placeholder="Enter qty"
              value={adjustForm.quantity}
              onChange={(e) =>
                setAdjustForm({ ...adjustForm, quantity: parseNumInput(e.target.value, 0) })
              }
              required
            />
            <Input
              label="Note / Reason *"
              value={adjustForm.note}
              onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
              placeholder="e.g. Supplier invoice #408 or misprint wastage"
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAdjustItem(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Updating...' : 'Record Movement'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
