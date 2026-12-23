export type UserRole = 'super_admin' | 'branch_manager' | 'branch_employee' | 'cashier';

export type PermissionKey =
  | 'orders.create'
  | 'orders.edit'
  | 'orders.delete'
  | 'customers.manage'
  | 'inventory.manage'
  | 'transfers.manage'
  | 'expenses.create'
  | 'expenses.delete'
  | 'billing.manage'
  | 'reports.view'
  | 'employees.manage'
  | 'branches.manage'
  | 'settings.manage';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  branch_manager: 'Branch Manager',
  branch_employee: 'Branch Employee',
  cashier: 'Billing & Cashier',
};

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  super_admin: [
    'orders.create',
    'orders.edit',
    'orders.delete',
    'customers.manage',
    'inventory.manage',
    'transfers.manage',
    'expenses.create',
    'expenses.delete',
    'billing.manage',
    'reports.view',
    'employees.manage',
    'branches.manage',
    'settings.manage',
  ],
  branch_manager: [
    'orders.create',
    'orders.edit',
    'orders.delete',
    'customers.manage',
    'inventory.manage',
    'transfers.manage',
    'expenses.create',
    'expenses.delete',
    'billing.manage',
    'reports.view',
  ],
  branch_employee: [
    'orders.create',
    'orders.edit',
    'customers.manage',
    'inventory.manage',
    'expenses.create',
    'billing.manage',
    'reports.view',
  ],
  cashier: ['orders.create', 'customers.manage', 'billing.manage', 'expenses.create', 'reports.view'],
};

export const SERVICE_CATEGORIES = {
  'Printing Services': [
    'Business Cards',
    'Pamphlets',
    'Flyers',
    'Brochures',
    'Banners',
    'Flex Printing',
    'Posters',
    'Stickers',
    'Letterheads',
    'Envelopes',
    'ID Cards',
    'Invitations',
    'Other custom printing',
  ],
  'Corporate Gifting': [
    'Customized Mugs',
    'T-Shirts',
    'Corporate Gift Sets',
    'Customized Pens',
    'Diaries',
    'Bottles',
    'Promotional Products',
    'Other Custom Gifts',
  ],
  'Xerox & Other Services': [
    'Black & White Xerox',
    'Colour Xerox',
    'Document Printing',
    'Scanning',
    'Lamination',
    'Binding',
    'Other Services',
  ],
} as const;

export type ServiceGroup = keyof typeof SERVICE_CATEGORIES;

export function getCatalogProductsByGroup(
  productPricing: ProductPricingConfig[] | undefined,
  group: ServiceGroup
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of SERVICE_CATEGORIES[group]) {
    const key = name.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(name);
    }
  }
  for (const item of productPricing || []) {
    if (item.serviceGroup === group && item.productName.trim()) {
      const key = item.productName.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item.productName.trim());
      }
    }
  }
  return out;
}

export const ORDER_STATUSES = [
  'New Order',
  'Design Pending',
  'Design Approved',
  'Printing in Progress',
  'Processing',
  'Ready for Pickup',
  'Delivered',
  'Cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STOCK_DEDUCTING_STATUSES: OrderStatus[] = [
  'Printing in Progress',
  'Processing',
  'Ready for Pickup',
  'Delivered',
];

export const INVENTORY_CATEGORIES = [
  'Paper',
  'Printing Sheets',
  'Photo Paper',
  'Ink',
  'Toner',
  'Lamination Sheets',
  'Binding Materials',
  'Printing Accessories',
  'Corporate Gift Products',
  'Packaging Materials',
  'Other Supplies',
] as const;

export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Staff Salary',
  'Raw Materials',
  'Maintenance',
  'Transportation',
  'Packaging',
  'Other Expenses',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  branchId: string | null;
  permissions: PermissionKey[];
  active: boolean;
  createdAt: string;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  managerName: string;
  loginId?: string;
  loginEmail?: string;
  loginUid?: string;
  active: boolean;
  createdAt: string;
}

export function toAuthEmail(loginId: string): string {
  const clean = loginId.trim();
  if (!clean || clean.includes('@')) return clean;
  const slug = clean.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return slug ? `${slug}@branch.shivparvati.in` : '';
}

export interface Employee {
  id: string;
  uid?: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  branchId: string;
  permissions: PermissionKey[];
  active: boolean;
  joiningDate: string;
  salesHandledCount: number;
  totalSalesAmount: number;
  lastActiveAt: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  branchId: string;
  name: string;
  phone: string;
  email: string;
  companyName: string;
  gstin?: string;
  address: string;
  isSpecialCustomer?: boolean;
  specialRates?: Record<string, number>;
  totalOrders: number;
  totalPurchaseAmount: number;
  outstandingBalance: number;
  createdAt: string;
  updatedAt: string;
}

export function getEffectiveServiceRate(
  customer: Customer | undefined,
  serviceName: string,
  defaultRate: number
): { rate: number; isSpecial: boolean } {
  const rates = customer?.specialRates;
  if (rates && serviceName) {
    if (typeof rates[serviceName] === 'number') {
      return { rate: rates[serviceName], isSpecial: true };
    }
    const lower = serviceName.trim().toLowerCase();
    const legacyLower = lower.startsWith('jumbo ') ? lower.replace(/^jumbo /, 'jambo ') : lower;
    for (const [k, v] of Object.entries(rates)) {
      const keyLower = k.trim().toLowerCase();
      if ((keyLower === lower || keyLower === legacyLower) && typeof v === 'number') {
        return { rate: v, isSpecial: true };
      }
    }
  }
  return { rate: defaultRate, isSpecial: false };
}

export interface InventoryItem {
  id: string;
  branchId: string;
  name: string;
  sku: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  minStockLevel: number;
  purchasePrice: number;
  sellingPrice: number;
  supplierName: string;
  supplierPhone: string;
  updatedAt: string;
  updatedBy: string;
}

export type StockMovementType =
  | 'stock_in'
  | 'stock_out'
  | 'damaged'
  | 'adjustment'
  | 'order_deduction'
  | 'transfer_in'
  | 'transfer_out';

export interface StockMovement {
  id: string;
  branchId: string;
  inventoryId: string;
  itemName: string;
  sku: string;
  type: StockMovementType;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  referenceId?: string;
  note: string;
  performedById: string;
  performedByName: string;
  createdAt: string;
}

export type StockTransferStatus = 'pending' | 'approved' | 'completed' | 'rejected';

export interface StockTransfer {
  id: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  inventoryId: string;
  itemName: string;
  sku: string;
  unit: string;
  quantity: number;
  status: StockTransferStatus;
  requestedById: string;
  requestedByName: string;
  approvedByName?: string;
  note: string;
  createdAt: string;
  completedAt?: string;
}

export interface OrderLineItem {
  id: string;
  serviceGroup: ServiceGroup;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  specifications?: string;
  materialDetails?: string;
  printingDetails?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber?: string;
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerCompany?: string;
  customerAddress?: string;
  billed?: boolean;
  items?: OrderLineItem[];
  serviceGroup: ServiceGroup;
  productCategory: string;
  productName: string;
  quantity: number;
  specifications: string;
  materialDetails: string;
  printingDetails: string;
  designRequirements: string;
  unitPrice: number;
  discount: number;
  gstRate: number;
  gstAmount: number;
  subtotal: number;
  totalAmount: number;
  advancePayment: number;
  paidAmount: number;
  remainingBalance: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  orderDate: string; // YYYY-MM-DD
  expectedDeliveryDate: string; // YYYY-MM-DD
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  inventoryItemId?: string;
  inventoryConsumeQty?: number;
  stockDeducted: boolean;
  internalNotes: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerCompany?: string;
  customerAddress?: string;
  productName: string;
  serviceGroup: string;
  items?: OrderLineItem[];
  quantity: number;
  unitPrice: number;
  subtotal: number;
  discount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
  paymentStatus: PaymentStatus;
  issuedAt: string;
  createdByName: string;
}

export interface Payment {
  id: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerId: string;
  customerName: string;
  amount: number;
  mode: PaymentMode;
  referenceNo?: string;
  notes?: string;
  receivedById: string;
  receivedByName: string;
  paidAt: string;
}

export interface Expense {
  id: string;
  branchId: string;
  branchName: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMode;
  description: string;
  receiptUrl?: string;
  receiptName?: string;
  addedById: string;
  addedByName: string;
  createdAt: string;
}

export type NotificationType =
  | 'new_order'
  | 'delivery_due'
  | 'pending_payment'
  | 'low_stock'
  | 'stock_transfer'
  | 'high_expense'
  | 'branch_update';

export interface AppNotification {
  id: string;
  branchId: string; // 'all' or branch id
  targetRole: 'all' | 'super_admin' | 'branch';
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  readBy: string[];
  createdAt: string;
}

export interface ProductPricingConfig {
  id: string;
  code?: string;
  category?: string;
  serviceGroup: ServiceGroup;
  productName: string;
  defaultUnitPrice: number;
  unitLabel: string;
  defaultMaterial: string;
}

export interface BusinessSettings {
  businessName: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  gstEnabled?: boolean;
  defaultGstRate: number;
  invoicePrefix: string;
  orderPrefix: string;
  invoiceFooterNote: string;
  logoDataUrl?: string;
  highExpenseThreshold: number;
  lowStockAlertsEnabled: boolean;
  deliveryReminderDays: number;
  rateCardVersion?: number;
  productPricing: ProductPricingConfig[];
}

export interface ActivityLog {
  id: string;
  branchId: string;
  userId: string;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'custom';
