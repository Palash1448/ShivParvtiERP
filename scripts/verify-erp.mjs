import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const outDir = path.join(root, '.tmp-verify');

try {
  fs.rmSync(outDir, { recursive: true, force: true });
  execSync(
    `npx tsc src/types/erp.ts src/lib/format.ts src/lib/seed-data.ts --outDir .tmp-verify --module commonjs --moduleResolution node --target ES2020 --esModuleInterop --skipLibCheck`,
    { stdio: 'pipe' }
  );

  const formatMod = await import(`file://${path.join(outDir, 'lib/format.js')}`);
  const seedMod = await import(`file://${path.join(outDir, 'lib/seed-data.js')}`);

  // 1. Order calculation & GST & payment status checks
  const fullPaid = formatMod.calculateOrderTotals({
    quantity: 1000,
    unitPrice: 2.5,
    discount: 100,
    gstRate: 18,
    advancePayment: 2832,
  });
  assert.equal(fullPaid.subtotal, 2500);
  assert.equal(fullPaid.discount, 100);
  assert.equal(fullPaid.gstAmount, 432);
  assert.equal(fullPaid.totalAmount, 2832);
  assert.equal(fullPaid.remainingBalance, 0);
  assert.equal(fullPaid.paymentStatus, 'paid');

  const partial = formatMod.calculateOrderTotals({
    quantity: 50,
    unitPrice: 100,
    discount: 500,
    gstRate: 18,
    advancePayment: 2000,
  });
  assert.equal(partial.totalAmount, 5310);
  assert.equal(partial.remainingBalance, 3310);
  assert.equal(partial.paymentStatus, 'partially_paid');

  const unpaid = formatMod.calculateOrderTotals({
    quantity: 10,
    unitPrice: 100,
    discount: 0,
    gstRate: 0,
    advancePayment: 0,
  });
  assert.equal(unpaid.paymentStatus, 'unpaid');

  // 2. Indian date & INR formatting checks
  assert.equal(formatMod.formatIndianDate('2026-12-07'), '07/12/2026');
  assert.ok(formatMod.formatINR(125000).includes('1,25,000'));

  // 3. Date range bounds check
  const monthBounds = formatMod.getDateRangeBounds('this_month', undefined, undefined, '2026-12-07');
  assert.deepEqual(monthBounds, { start: '2026-12-01', end: '2026-12-07' });

  // 4. Demo dataset integrity & branch isolation checks
  const dataset = seedMod.buildDemoSeedDataset('owner-uid-1', 'owner@shivparvatiprint.in');
  assert.equal(dataset.branches.length, 3);
  assert.ok(dataset.employees.length >= 8 && dataset.employees.length <= 12);
  assert.ok(dataset.customers.length >= 20 && dataset.customers.length <= 30);
  assert.ok(dataset.inventory.length >= 30 && dataset.inventory.length <= 40);
  assert.ok(dataset.orders.length >= 20 && dataset.orders.length <= 30);

  const branchIds = new Set(dataset.branches.map((b) => b.id));
  for (const ord of dataset.orders) {
    assert.ok(branchIds.has(ord.branchId), `Order ${ord.orderNumber} invalid branch`);
  }
  for (const inv of dataset.inventory) {
    assert.ok(branchIds.has(inv.branchId), `Inventory ${inv.sku} invalid branch`);
  }

  // 5. Firestore Rules check: verify branch isolation helpers exist
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  assert.ok(rules.includes('function canAccessBranch(branchId)'));
  assert.ok(rules.includes('function isSuperAdmin()'));
  assert.ok(rules.includes('match /orders/{docId}'));
  assert.ok(rules.includes('match /inventory/{docId}'));
  assert.ok(rules.includes('match /expenses/{docId}'));

  console.log('ALL ERP LOGIC, SEED & SECURITY RULE CHECKS PASSED!');
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
