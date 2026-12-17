import {
  DEFAULT_ROLE_PERMISSIONS,
  type AppNotification,
  type Branch,
  type BusinessSettings,
  type Customer,
  type Employee,
  type Expense,
  type InventoryItem,
  type Invoice,
  type Order,
  type Payment,
  type ProductPricingConfig,
  type ServiceGroup,
  type StockMovement,
  type StockTransfer,
} from '../types/erp';
import { calculateOrderTotals, todayIST } from './format';

type RateCardTuple = [number, ServiceGroup, string, number, string, string];

const RATE_CARD_TUPLES: RateCardTuple[] = [
  // Xerox B/W
  [1, 'Xerox & Other Services', 'ZX BW A4 REGULAR', 2, 'per page', 'Xerox B/W'],
  [2, 'Xerox & Other Services', 'ZX BW A4 LEDGER', 3, 'per page', 'Xerox B/W'],
  [3, 'Xerox & Other Services', 'ZX BW A4 BOND', 3, 'per page', 'Xerox B/W'],
  [4, 'Xerox & Other Services', 'ZX BW A3', 5, 'per page', 'Xerox B/W'],
  [5, 'Xerox & Other Services', 'ZX BW LGL', 3, 'per page', 'Xerox B/W'],
  [6, 'Xerox & Other Services', 'ZX BW LGL LEDGER', 5, 'per page', 'Xerox B/W'],
  // Print B/W
  [7, 'Xerox & Other Services', 'PR BW A4 REGULAR', 5, 'per page', 'Print B/W'],
  [8, 'Xerox & Other Services', 'PR BW A4 LEDGER', 5, 'per page', 'Print B/W'],
  [9, 'Xerox & Other Services', 'PR BW A4 BOND', 5, 'per page', 'Print B/W'],
  [10, 'Xerox & Other Services', 'PR BW A3', 10, 'per page', 'Print B/W'],
  [11, 'Xerox & Other Services', 'PR BW LGL', 5, 'per page', 'Print B/W'],
  [12, 'Xerox & Other Services', 'PR BW LGL LEDGER', 5, 'per page', 'Print B/W'],
  // Xerox Color
  [13, 'Xerox & Other Services', 'ZX CL A4 REGULAR', 10, 'per page', 'Xerox Color'],
  [14, 'Xerox & Other Services', 'ZX CL A4 100 GSM', 15, 'per page', 'Xerox Color'],
  [15, 'Xerox & Other Services', 'ZX CL A4 LEDGER', 15, 'per page', 'Xerox Color'],
  [16, 'Xerox & Other Services', 'ZX CL A4 BOND', 15, 'per page', 'Xerox Color'],
  [17, 'Xerox & Other Services', 'ZX CL A4 250 GSM', 25, 'per page', 'Xerox Color'],
  [18, 'Xerox & Other Services', 'ZX CL LGL', 20, 'per page', 'Xerox Color'],
  [19, 'Xerox & Other Services', 'ZX CL LGL LEDGER', 20, 'per page', 'Xerox Color'],
  [20, 'Xerox & Other Services', 'ZX CL A3', 30, 'per page', 'Xerox Color'],
  // Print Color
  [21, 'Printing Services', 'PR CL A4 REGULAR', 10, 'per page', 'Print Color'],
  [22, 'Printing Services', 'PR CL A4 100 GSM', 15, 'per page', 'Print Color'],
  [23, 'Printing Services', 'PR CL A4 LEDGER', 15, 'per page', 'Print Color'],
  [24, 'Printing Services', 'PR CL A4 BOND', 15, 'per page', 'Print Color'],
  [25, 'Printing Services', 'PR CL A4 250 GSM', 25, 'per page', 'Print Color'],
  [26, 'Printing Services', 'PR CL A4 GLOSSY', 30, 'per page', 'Print Color'],
  [27, 'Printing Services', 'PR CL MLT IMAGES', 20, 'per page', 'Print Color'],
  [28, 'Printing Services', 'PR CL LGL', 20, 'per page', 'Print Color'],
  [29, 'Printing Services', 'PR CL LGL LEDGER', 20, 'per page', 'Print Color'],
  [30, 'Printing Services', 'PR CL A3', 30, 'per page', 'Print Color'],
  [31, 'Printing Services', 'PR CL A3 250 GSM', 40, 'per page', 'Print Color'],
  // 12 x 18
  [32, 'Printing Services', '12X18 120 GSM', 40, 'per sheet', '12 x 18'],
  [33, 'Printing Services', '12X18 170 GSM', 40, 'per sheet', '12 x 18'],
  [34, 'Printing Services', '12X18 250 GSM', 40, 'per sheet', '12 x 18'],
  [35, 'Printing Services', '12X18 300 GSM', 40, 'per sheet', '12 x 18'],
  [36, 'Printing Services', '12X18 350 GSM', 40, 'per sheet', '12 x 18'],
  [37, 'Printing Services', '12X18 NT', 50, 'per sheet', '12 x 18'],
  [38, 'Printing Services', '12X18 STICKR REG', 40, 'per sheet', '12 x 18'],
  [39, 'Printing Services', '12X18 TRANSPERNT', 50, 'per sheet', '12 x 18'],
  [40, 'Printing Services', '12X18 NT STICKER', 50, 'per sheet', '12 x 18'],
  // Jumbo Xerox/Print B/W
  [41, 'Xerox & Other Services', 'JMB ZX PRN BW A2', 45, 'per sheet', 'Jumbo Xerox/Print B/W'],
  [42, 'Xerox & Other Services', 'JMB ZX PRN BW A1', 90, 'per sheet', 'Jumbo Xerox/Print B/W'],
  [43, 'Xerox & Other Services', 'JMB ZX PRN BW AO', 180, 'per sheet', 'Jumbo Xerox/Print B/W'],
  [44, 'Xerox & Other Services', 'JMB ZX PR BW CST', 0, 'custom rate', 'Jumbo Xerox/Print B/W'],
  // Jumbo Xerox Color
  [45, 'Xerox & Other Services', 'JMB ZX CL A2', 120, 'per sheet', 'Jumbo Xerox Color'],
  [46, 'Xerox & Other Services', 'JMB ZX CL A1', 210, 'per sheet', 'Jumbo Xerox Color'],
  [47, 'Xerox & Other Services', 'JMB ZX CL AO', 420, 'per sheet', 'Jumbo Xerox Color'],
  [48, 'Xerox & Other Services', 'JMB ZX CL CST', 0, 'custom rate', 'Jumbo Xerox Color'],
  // Jumbo Print Color
  [49, 'Printing Services', 'JMB PRN CL A2', 80, 'per sheet', 'Jumbo Print Color'],
  [50, 'Printing Services', 'JMB PRN CL A1', 150, 'per sheet', 'Jumbo Print Color'],
  [51, 'Printing Services', 'JMB PRN CL AO', 300, 'per sheet', 'Jumbo Print Color'],
  [52, 'Printing Services', 'JMB PRN CL CST', 0, 'custom rate', 'Jumbo Print Color'],
  // Scanning
  [53, 'Xerox & Other Services', 'SCANNING A4', 10, 'per page', 'Scanning'],
  [54, 'Xerox & Other Services', 'SCANNING A3', 20, 'per page', 'Scanning'],
  [55, 'Xerox & Other Services', 'SCANNING A2', 80, 'per sheet', 'Scanning'],
  [56, 'Xerox & Other Services', 'SCANNING A1', 150, 'per sheet', 'Scanning'],
  [57, 'Xerox & Other Services', 'SCANNING AO', 300, 'per sheet', 'Scanning'],
  [58, 'Xerox & Other Services', 'SCANNING CST', 0, 'custom rate', 'Scanning'],
  // Lamination
  [59, 'Xerox & Other Services', 'LAMINATION A4', 25, 'per sheet', 'Lamination'],
  [60, 'Xerox & Other Services', 'LAMINATION A3', 50, 'per sheet', 'Lamination'],
  [61, 'Xerox & Other Services', 'LAMINATION A2', 150, 'per sheet', 'Lamination'],
  [62, 'Xerox & Other Services', 'LAMINATION A1', 300, 'per sheet', 'Lamination'],
  [63, 'Xerox & Other Services', 'LAMINATION AO', 600, 'per sheet', 'Lamination'],
  [64, 'Xerox & Other Services', 'LAMINATION CST', 0, 'custom rate', 'Lamination'],
  // Others
  [65, 'Xerox & Other Services', 'SMART CARD', 80, 'per card', 'Others'],
  [66, 'Xerox & Other Services', 'TYPING', 40, 'per page', 'Others'],
  [67, 'Xerox & Other Services', 'SPIRAL BINDING', 0, 'per book', 'Others'],
  [68, 'Xerox & Other Services', 'WIRO BINDING', 0, 'per book', 'Others'],
  [69, 'Xerox & Other Services', 'MYLER', 0, 'per unit', 'Others'],
  [70, 'Xerox & Other Services', 'ID PHOTO', 100, 'per set', 'Others'],
  [71, 'Xerox & Other Services', '4X6 PRINT', 20, 'per print', 'Others'],
  [72, 'Xerox & Other Services', 'QR STAND', 100, 'per unit', 'Others'],
  [73, 'Xerox & Other Services', 'ONE WAY LAMI', 0, 'custom rate', 'Others'],
  // FILE
  [74, 'Xerox & Other Services', '101 FILE', 0, 'per piece', 'FILE'],
  [75, 'Xerox & Other Services', '401 FILE', 0, 'per piece', 'FILE'],
  [76, 'Xerox & Other Services', 'SPRING FILE', 0, 'per piece', 'FILE'],
  [77, 'Xerox & Other Services', 'D CUT FILE', 0, 'per piece', 'FILE'],
  [78, 'Xerox & Other Services', 'BOX FILE', 0, 'per piece', 'FILE'],
  [79, 'Xerox & Other Services', 'PATTI FILE', 0, 'per piece', 'FILE'],
  [80, 'Xerox & Other Services', 'OFFICE FILE A4', 0, 'per piece', 'FILE'],
  [81, 'Xerox & Other Services', 'OFFICE FILE LGL', 0, 'per piece', 'FILE'],
  // FOLDER
  [82, 'Xerox & Other Services', 'A4 FOLDER', 0, 'per piece', 'FOLDER'],
  [83, 'Xerox & Other Services', 'LGL FOLDER', 0, 'per piece', 'FOLDER'],
  // ENVELOPE
  [84, 'Xerox & Other Services', 'REGULAR ENVELOPE', 0, 'per piece', 'ENVELOPE'],
  [85, 'Xerox & Other Services', '11X5 COTTON ENVL', 0, 'per piece', 'ENVELOPE'],
  [86, 'Xerox & Other Services', 'A3 COTTON ENVL', 0, 'per piece', 'ENVELOPE'],
  [87, 'Xerox & Other Services', 'A4 COTTON ENVL', 0, 'per piece', 'ENVELOPE'],
  [88, 'Xerox & Other Services', 'LGL COTTON ENVL', 0, 'per piece', 'ENVELOPE'],
];

export const RATE_CARD_CATEGORIES = [
  'Xerox B/W',
  'Print B/W',
  'Xerox Color',
  'Print Color',
  '12 x 18',
  'Jumbo Xerox/Print B/W',
  'Jumbo Xerox Color',
  'Jumbo Print Color',
  'Scanning',
  'Lamination',
  'Others',
  'FILE',
  'FOLDER',
  'ENVELOPE',
] as const;

export const RATE_CARD_SERVICES: ProductPricingConfig[] = RATE_CARD_TUPLES.map(
  ([num, serviceGroup, productName, defaultUnitPrice, unitLabel, category]) => ({
    id: `svc-${num}`,
    code: String(num),
    category,
    serviceGroup,
    productName,
    defaultUnitPrice,
    unitLabel,
    defaultMaterial: category,
  })
);

export function mergeRateCardPricing(
  existing: ProductPricingConfig[] | undefined
): ProductPricingConfig[] {
  const list = existing || [];
  const rateByName = new Map(
    RATE_CARD_SERVICES.map((r) => [r.productName.trim().toLowerCase(), r])
  );
  const enriched = list.map((item) => {
    const match = rateByName.get(item.productName.trim().toLowerCase());
    if (!match) return item;
    return {
      ...item,
      code: item.code || match.code,
      category: item.category || match.category,
    };
  });
  const seen = new Set(enriched.map((p) => p.productName.trim().toLowerCase()));
  const additions = RATE_CARD_SERVICES.filter(
    (item) => !seen.has(item.productName.trim().toLowerCase())
  );
  return [...additions, ...enriched];
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'Shiv Parvati Xerox & Printing',
  tagline: 'Complete Printing, Xerox, Corporate Gifting & Stationery Solutions',
  phone: '+91 98220 45100',
  email: 'orders@shivparvatiprint.in',
  address: 'Shop 12, Station Road, Pune, Maharashtra 411001',
  gstin: '27AABCS1429B1Z5',
  gstEnabled: false,
  defaultGstRate: 18,
  invoicePrefix: 'INV',
  orderPrefix: 'ORD',
  invoiceFooterNote:
    'Thank you for choosing Shiv Parvati Xerox & Printing. Goods once printed cannot be returned.',
  highExpenseThreshold: 5000,
  lowStockAlertsEnabled: true,
  deliveryReminderDays: 2,
  rateCardVersion: 2,
  productPricing: [
    ...RATE_CARD_SERVICES,
    {
      id: 'pp-1',
      serviceGroup: 'Printing Services',
      productName: 'Business Cards',
      defaultUnitPrice: 2.5,
      unitLabel: 'per card',
      defaultMaterial: '350 GSM Art Card Matte',
    },
    {
      id: 'pp-2',
      serviceGroup: 'Printing Services',
      productName: 'Pamphlets',
      defaultUnitPrice: 3.0,
      unitLabel: 'per piece',
      defaultMaterial: '130 GSM Glossy Art Paper',
    },
    {
      id: 'pp-3',
      serviceGroup: 'Printing Services',
      productName: 'Flyers',
      defaultUnitPrice: 4.0,
      unitLabel: 'per piece',
      defaultMaterial: '170 GSM Art Paper',
    },
    {
      id: 'pp-4',
      serviceGroup: 'Printing Services',
      productName: 'Brochures',
      defaultUnitPrice: 18,
      unitLabel: 'per copy',
      defaultMaterial: '250 GSM Cover + 130 GSM Inner',
    },
    {
      id: 'pp-5',
      serviceGroup: 'Printing Services',
      productName: 'Flex Printing',
      defaultUnitPrice: 25,
      unitLabel: 'per sq.ft',
      defaultMaterial: 'Star Flex 440 GSM',
    },
    {
      id: 'pp-6',
      serviceGroup: 'Printing Services',
      productName: 'Banners',
      defaultUnitPrice: 35,
      unitLabel: 'per sq.ft',
      defaultMaterial: 'Blackout Vinyl Banner',
    },
    {
      id: 'pp-7',
      serviceGroup: 'Printing Services',
      productName: 'Stickers',
      defaultUnitPrice: 8,
      unitLabel: 'per sheet',
      defaultMaterial: 'PVC Waterproof Vinyl',
    },
    {
      id: 'pp-8',
      serviceGroup: 'Printing Services',
      productName: 'ID Cards',
      defaultUnitPrice: 65,
      unitLabel: 'per card',
      defaultMaterial: '800 Micron PVC + Lanyard',
    },
    {
      id: 'pp-9',
      serviceGroup: 'Corporate Gifting',
      productName: 'Customized Mugs',
      defaultUnitPrice: 180,
      unitLabel: 'per mug',
      defaultMaterial: '11oz White Ceramic Sublimation',
    },
    {
      id: 'pp-10',
      serviceGroup: 'Corporate Gifting',
      productName: 'T-Shirts',
      defaultUnitPrice: 320,
      unitLabel: 'per piece',
      defaultMaterial: '220 GSM Cotton Polo',
    },
    {
      id: 'pp-11',
      serviceGroup: 'Corporate Gifting',
      productName: 'Corporate Gift Sets',
      defaultUnitPrice: 750,
      unitLabel: 'per set',
      defaultMaterial: 'Diary + Metal Pen + Bottle Box',
    },
    {
      id: 'pp-12',
      serviceGroup: 'Corporate Gifting',
      productName: 'Bottles',
      defaultUnitPrice: 290,
      unitLabel: 'per bottle',
      defaultMaterial: 'Stainless Steel 750ml Laser Engraved',
    },
    {
      id: 'pp-13',
      serviceGroup: 'Xerox & Other Services',
      productName: 'Black & White Xerox',
      defaultUnitPrice: 1.5,
      unitLabel: 'per page',
      defaultMaterial: '75 GSM A4 Bond Paper',
    },
    {
      id: 'pp-14',
      serviceGroup: 'Xerox & Other Services',
      productName: 'Colour Xerox',
      defaultUnitPrice: 10,
      unitLabel: 'per page',
      defaultMaterial: '100 GSM JK Copier',
    },
    {
      id: 'pp-15',
      serviceGroup: 'Xerox & Other Services',
      productName: 'Binding',
      defaultUnitPrice: 45,
      unitLabel: 'per book',
      defaultMaterial: 'Spiral / Soft Cover Binding',
    },
    {
      id: 'pp-16',
      serviceGroup: 'Xerox & Other Services',
      productName: 'Lamination',
      defaultUnitPrice: 20,
      unitLabel: 'per sheet',
      defaultMaterial: '125 Micron Gloss Pouch',
    },
  ],
};

export const DEFAULT_BRANCHES: Branch[] = [
  {
    id: 'branch-1',
    name: 'Main Branch',
    code: 'MAIN',
    address: 'Shop 12, Station Road, Shivajinagar',
    city: 'Pune',
    phone: '+91 98220 45101',
    email: 'main@shivparvatiprint.in',
    managerName: 'Rajesh Kulkarni',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'branch-2',
    name: 'Branch 2',
    code: 'BR-02',
    address: 'G-4, Commercial Plaza, Kothrud',
    city: 'Pune',
    phone: '+91 98220 45102',
    email: 'branch2@shivparvatiprint.in',
    managerName: 'Sneha Deshmukh',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'branch-3',
    name: 'Branch 3',
    code: 'BR-03',
    address: 'Plot 8, IT Park Road, Hinjewadi',
    city: 'Pune',
    phone: '+91 98220 45103',
    email: 'branch3@shivparvatiprint.in',
    managerName: 'Amit Joshi',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export function buildDemoSeedDataset(ownerUid: string, ownerEmail: string) {
  const nowIso = new Date().toISOString();
  const d0 = todayIST(0);
  const dMinus1 = todayIST(-1);
  const dMinus2 = todayIST(-2);
  const dMinus4 = todayIST(-4);
  const dMinus6 = todayIST(-6);
  const dMinus10 = todayIST(-10);
  const dMinus15 = todayIST(-15);
  const dMinus22 = todayIST(-22);
  const dPlus1 = todayIST(1);
  const dPlus2 = todayIST(2);
  const dPlus4 = todayIST(4);

  const branches: Branch[] = DEFAULT_BRANCHES.map((b) => ({ ...b, createdAt: nowIso }));

  const employees: Employee[] = [
    {
      id: 'emp-owner',
      uid: ownerUid,
      name: 'Palash Borgave (Owner)',
      email: ownerEmail,
      phone: '+91 98220 45100',
      role: 'super_admin',
      branchId: 'branch-1',
      permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
      active: true,
      joiningDate: '2022-01-10',
      salesHandledCount: 4,
      totalSalesAmount: 42500,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-2',
      name: 'Rajesh Kulkarni',
      email: 'rajesh.main@shivparvatiprint.in',
      phone: '+91 98231 11001',
      role: 'branch_manager',
      branchId: 'branch-1',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_manager,
      active: true,
      joiningDate: '2022-04-15',
      salesHandledCount: 5,
      totalSalesAmount: 38200,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-3',
      name: 'Pooja Sawant',
      email: 'pooja.main@shivparvatiprint.in',
      phone: '+91 98231 11002',
      role: 'branch_employee',
      branchId: 'branch-1',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_employee,
      active: true,
      joiningDate: '2023-02-01',
      salesHandledCount: 3,
      totalSalesAmount: 19400,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-4',
      name: 'Vikram Pawar',
      email: 'vikram.main@shivparvatiprint.in',
      phone: '+91 98231 11003',
      role: 'cashier',
      branchId: 'branch-1',
      permissions: DEFAULT_ROLE_PERMISSIONS.cashier,
      active: true,
      joiningDate: '2023-09-12',
      salesHandledCount: 2,
      totalSalesAmount: 9800,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-5',
      name: 'Sneha Deshmukh',
      email: 'sneha.b2@shivparvatiprint.in',
      phone: '+91 98231 22001',
      role: 'branch_manager',
      branchId: 'branch-2',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_manager,
      active: true,
      joiningDate: '2022-08-20',
      salesHandledCount: 4,
      totalSalesAmount: 31800,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-6',
      name: 'Rohan Shinde',
      email: 'rohan.b2@shivparvatiprint.in',
      phone: '+91 98231 22002',
      role: 'branch_employee',
      branchId: 'branch-2',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_employee,
      active: true,
      joiningDate: '2024-01-05',
      salesHandledCount: 3,
      totalSalesAmount: 14750,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-7',
      name: 'Neha Chavan',
      email: 'neha.b2@shivparvatiprint.in',
      phone: '+91 98231 22003',
      role: 'cashier',
      branchId: 'branch-2',
      permissions: DEFAULT_ROLE_PERMISSIONS.cashier,
      active: true,
      joiningDate: '2024-05-18',
      salesHandledCount: 2,
      totalSalesAmount: 8200,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-8',
      name: 'Amit Joshi',
      email: 'amit.b3@shivparvatiprint.in',
      phone: '+91 98231 33001',
      role: 'branch_manager',
      branchId: 'branch-3',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_manager,
      active: true,
      joiningDate: '2023-03-11',
      salesHandledCount: 4,
      totalSalesAmount: 46200,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-9',
      name: 'Kiran Bhosale',
      email: 'kiran.b3@shivparvatiprint.in',
      phone: '+91 98231 33002',
      role: 'branch_employee',
      branchId: 'branch-3',
      permissions: DEFAULT_ROLE_PERMISSIONS.branch_employee,
      active: true,
      joiningDate: '2024-07-01',
      salesHandledCount: 3,
      totalSalesAmount: 21500,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 'emp-10',
      name: 'Manisha Kale',
      email: 'manisha.b3@shivparvatiprint.in',
      phone: '+91 98231 33003',
      role: 'cashier',
      branchId: 'branch-3',
      permissions: DEFAULT_ROLE_PERMISSIONS.cashier,
      active: true,
      joiningDate: '2025-01-10',
      salesHandledCount: 2,
      totalSalesAmount: 11300,
      lastActiveAt: nowIso,
      createdAt: nowIso,
    },
  ];

  const customerSpecs: Array<[string, string, string, string, string]> = [
    ['branch-1', 'Suresh Patil', '9822011101', 'Patil Associates', 'Station Road, Pune'],
    ['branch-1', 'Anjali Mehta', '9822011102', 'Mehta Coaching Classes', 'FC Road, Pune'],
    ['branch-1', 'Prakash Gokhale', '9822011103', 'Gokhale Builders', 'Deccan, Pune'],
    ['branch-1', 'Kavita Rane', '9822011104', 'Rane Diagnostics', 'Shivajinagar, Pune'],
    ['branch-1', 'Deepak Tiwari', '9822011105', 'Apex Legal Consultants', 'Camp, Pune'],
    ['branch-1', 'Nitin Verma', '9822011106', '', 'Sadashiv Peth, Pune'],
    ['branch-1', 'Swati Kulkarni', '9822011107', 'Lotus Events', 'JM Road, Pune'],
    ['branch-1', 'Harish Nair', '9822011108', 'Nair Foods Pvt Ltd', 'Bhandarkar Road, Pune'],
    ['branch-2', 'Mahesh Deshpande', '9822022201', 'Sahyadri Academy', 'Kothrud, Pune'],
    ['branch-2', 'Priya Gadgil', '9822022202', 'Gadgil Jewellers', 'Paud Road, Pune'],
    ['branch-2', 'Omkar Phadke', '9822022203', 'BrightTech Systems', 'Karve Nagar, Pune'],
    ['branch-2', 'Sunita Jadhav', '9822022204', 'Jadhav Clinics', 'Bavdhan, Pune'],
    ['branch-2', 'Ramesh Gupta', '9822022205', 'Gupta Hardware', 'Warje, Pune'],
    ['branch-2', 'Meera Joshi', '9822022206', '', 'Vanaz, Pune'],
    ['branch-2', 'Tushar Mane', '9822022207', 'Mane Motors', 'Chandni Chowk, Pune'],
    ['branch-3', 'Siddharth Rao', '9822033301', 'CloudNine Infotech', 'Hinjewadi Phase 1, Pune'],
    ['branch-3', 'Nandini Iyer', '9822033302', 'Iyer HR Solutions', 'Wakad, Pune'],
    ['branch-3', 'Vivek Agarwal', '9822033303', 'NextGen Logistics', 'Hinjewadi Phase 2, Pune'],
    ['branch-3', 'Pallavi Bansal', '9822033304', 'Bansal Dental Care', 'Baner, Pune'],
    ['branch-3', 'Gaurav Malhotra', '9822033305', 'FinEdge Advisory', 'Balewadi, Pune'],
    ['branch-3', 'Aarti Saxena', '9822033306', 'Zenith Co-Working', 'Hinjewadi Phase 3, Pune'],
    ['branch-3', 'Kunal Chatterjee', '9822033307', 'Spark Robotics', 'Tathawade, Pune'],
    ['branch-3', 'Devika Menon', '9822033308', '', 'Punawale, Pune'],
  ];

  const customers: Customer[] = customerSpecs.map(([branchId, name, phone, companyName, address], idx) => ({
    id: `cust-${idx + 1}`,
    branchId,
    name,
    phone,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.in`,
    companyName,
    address,
    totalOrders: 0,
    totalPurchaseAmount: 0,
    outstandingBalance: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  const invSpecs: Array<[string, string, string, InventoryItem['category'], string, number, number, number, number, string]> = [
    // Branch 1 (12 items)
    ['branch-1', 'JK Copier A4 75 GSM (Ream)', 'PAP-A4-75', 'Paper', 'Ream', 64, 20, 235, 310, 'Shree Paper Traders'],
    ['branch-1', 'Art Card 350 GSM (100 Sheets)', 'PSH-350-ART', 'Printing Sheets', 'Pack', 14, 15, 620, 900, 'Shree Paper Traders'],
    ['branch-1', 'Glossy Photo Paper A4 (50s)', 'PHO-A4-GL', 'Photo Paper', 'Pack', 28, 10, 290, 450, 'Pune Photo Hub'],
    ['branch-1', 'Cyan Eco-Solvent Ink 1L', 'INK-EC-CYN', 'Ink', 'Bottle', 5, 4, 1450, 0, 'ColorJet Supplies'],
    ['branch-1', 'Konica Black Toner TN-619', 'TON-KM-BLK', 'Toner', 'Cartridge', 3, 4, 3800, 0, 'Konica Care Pune'],
    ['branch-1', 'A4 Lamination Pouches 125mic', 'LAM-A4-125', 'Lamination Sheets', 'Box', 19, 8, 410, 650, 'BindWell India'],
    ['branch-1', 'Spiral Binding Coils 12mm', 'BND-SPR-12', 'Binding Materials', 'Box', 22, 10, 320, 500, 'BindWell India'],
    ['branch-1', 'PVC ID Card Blanks (100s)', 'ACC-PVC-ID', 'Printing Accessories', 'Pack', 9, 5, 550, 950, 'SmartCard Depot'],
    ['branch-1', 'White Sublimation Mugs 11oz', 'GFT-MUG-WH', 'Corporate Gift Products', 'Box (36)', 4, 5, 2340, 3600, 'GiftCraft Wholesale'],
    ['branch-1', 'Cotton Polo T-Shirts (L/XL)', 'GFT-TSH-PL', 'Corporate Gift Products', 'Piece', 42, 15, 195, 320, 'Tirupur Corp Tees'],
    ['branch-1', 'Corrugated Mug Gift Boxes', 'PKG-BOX-MG', 'Packaging Materials', 'Pack (50)', 12, 8, 450, 0, 'PackRight Pune'],
    ['branch-1', 'Visiting Card Plastic Boxes', 'OTH-CRD-BX', 'Other Supplies', 'Pack (100)', 18, 10, 280, 0, 'PackRight Pune'],
    // Branch 2 (11 items)
    ['branch-2', 'JK Copier A4 75 GSM (Ream)', 'PAP-A4-75', 'Paper', 'Ream', 45, 20, 235, 310, 'Shree Paper Traders'],
    ['branch-2', '130 GSM Glossy Art Paper (100s)', 'PSH-130-GL', 'Printing Sheets', 'Pack', 18, 10, 480, 720, 'Shree Paper Traders'],
    ['branch-2', 'Matte Photo Paper A4 (50s)', 'PHO-A4-MT', 'Photo Paper', 'Pack', 7, 10, 310, 480, 'Pune Photo Hub'],
    ['branch-2', 'Magenta Dye Ink 500ml', 'INK-DY-MAG', 'Ink', 'Bottle', 8, 4, 720, 0, 'ColorJet Supplies'],
    ['branch-2', 'Xerox WorkCentre Black Toner', 'TON-XR-BLK', 'Toner', 'Cartridge', 6, 3, 3400, 0, 'Xerox Partner West'],
    ['branch-2', 'A3 Lamination Pouches 125mic', 'LAM-A3-125', 'Lamination Sheets', 'Box', 11, 6, 780, 1150, 'BindWell India'],
    ['branch-2', 'Wiro Binding Loops 10mm', 'BND-WIR-10', 'Binding Materials', 'Box', 15, 6, 490, 750, 'BindWell India'],
    ['branch-2', 'Lanyards with Metal Hook (50s)', 'ACC-LAN-50', 'Printing Accessories', 'Pack', 14, 5, 420, 700, 'SmartCard Depot'],
    ['branch-2', 'Customized Metal Pens (50s)', 'GFT-PEN-MT', 'Corporate Gift Products', 'Box', 10, 4, 1750, 2900, 'GiftCraft Wholesale'],
    ['branch-2', 'Bubble Wrap Roll 100m', 'PKG-BUB-100', 'Packaging Materials', 'Roll', 5, 3, 650, 0, 'PackRight Pune'],
    ['branch-2', 'Double-Sided Foam Tape', 'OTH-TAP-DS', 'Other Supplies', 'Roll', 25, 10, 85, 0, 'PackRight Pune'],
    // Branch 3 (11 items)
    ['branch-3', 'JK Copier A4 75 GSM (Ream)', 'PAP-A4-75', 'Paper', 'Ream', 78, 25, 235, 310, 'Shree Paper Traders'],
    ['branch-3', 'A3 170 GSM Matte Sheet (100s)', 'PSH-A3-170', 'Printing Sheets', 'Pack', 24, 10, 760, 1100, 'Shree Paper Traders'],
    ['branch-3', 'Star Flex Roll 440 GSM (10ft)', 'PSH-FLX-440', 'Printing Sheets', 'Roll', 9, 4, 4200, 0, 'SignMedia India'],
    ['branch-3', 'Photo Paper Glossy A3 (50s)', 'PHO-A3-GL', 'Photo Paper', 'Pack', 12, 5, 590, 900, 'Pune Photo Hub'],
    ['branch-3', 'Yellow Eco-Solvent Ink 1L', 'INK-EC-YLW', 'Ink', 'Bottle', 2, 4, 1450, 0, 'ColorJet Supplies'],
    ['branch-3', 'Canon ImageRunner Toner', 'TON-CN-BLK', 'Toner', 'Cartridge', 7, 3, 3100, 0, 'Canon Enterprise'],
    ['branch-3', 'Matte BOPP Thermal Lamination Roll', 'LAM-ROL-MT', 'Lamination Sheets', 'Roll', 8, 4, 980, 0, 'BindWell India'],
    ['branch-3', 'Hardcover Binding Boards A4', 'BND-HRD-A4', 'Binding Materials', 'Pack (50)', 16, 6, 850, 1300, 'BindWell India'],
    ['branch-3', 'Stainless Steel 750ml Bottles', 'GFT-BTL-SS', 'Corporate Gift Products', 'Box (24)', 6, 5, 3840, 6960, 'GiftCraft Wholesale'],
    ['branch-3', 'Corporate Gift Box (3-in-1)', 'GFT-SET-31', 'Corporate Gift Products', 'Set', 34, 15, 480, 750, 'GiftCraft Wholesale'],
    ['branch-3', '5-Ply Shipping Cartons (25s)', 'PKG-CRN-5P', 'Packaging Materials', 'Bundle', 14, 6, 820, 0, 'PackRight Pune'],
  ];

  const inventory: InventoryItem[] = invSpecs.map(
    ([branchId, name, sku, category, unit, quantity, minStockLevel, purchasePrice, sellingPrice, supplierName], i) => ({
      id: `inv-${i + 1}`,
      branchId,
      name,
      sku,
      category,
      unit,
      quantity,
      minStockLevel,
      purchasePrice,
      sellingPrice,
      supplierName,
      supplierPhone: '+91 98200 100' + String(10 + i),
      updatedAt: nowIso,
      updatedBy: 'Seed System',
    })
  );

  const branchNameOf = (id: string) => branches.find((b) => b.id === id)?.name || id;
  const custOf = (id: string) => customers.find((c) => c.id === id)!;
  const empOf = (id: string) => employees.find((e) => e.id === id)!;

  type OrderSeedSpec = {
    branchId: string;
    custId: string;
    empId: string;
    serviceGroup: Order['serviceGroup'];
    productName: string;
    qty: number;
    unitPrice: number;
    discount: number;
    advance: number;
    status: Order['orderStatus'];
    orderDate: string;
    deliveryDate: string;
    specs: string;
    material: string;
    invId?: string;
    invConsume?: number;
  };

  const orderSpecs: OrderSeedSpec[] = [
    { branchId: 'branch-1', custId: 'cust-1', empId: 'emp-2', serviceGroup: 'Printing Services', productName: 'Business Cards', qty: 1000, unitPrice: 2.5, discount: 100, advance: 2832, status: 'Delivered', orderDate: dMinus15, deliveryDate: dMinus10, specs: '3.5 x 2 in, Double Side', material: '350 GSM Matte Laminated', invId: 'inv-2', invConsume: 2 },
    { branchId: 'branch-1', custId: 'cust-2', empId: 'emp-3', serviceGroup: 'Printing Services', productName: 'Pamphlets', qty: 2000, unitPrice: 3, discount: 300, advance: 4000, status: 'Printing in Progress', orderDate: dMinus2, deliveryDate: dPlus1, specs: 'A4 Single Side Multi-colour', material: '130 GSM Glossy Art Paper' },
    { branchId: 'branch-1', custId: 'cust-3', empId: 'emp-2', serviceGroup: 'Printing Services', productName: 'Brochures', qty: 250, unitPrice: 18, discount: 0, advance: 2500, status: 'Design Approved', orderDate: dMinus1, deliveryDate: dPlus2, specs: 'A4 Bi-Fold 8 Pages', material: '250 GSM Cover + 130 GSM Inner' },
    { branchId: 'branch-1', custId: 'cust-4', empId: 'emp-4', serviceGroup: 'Xerox & Other Services', productName: 'Black & White Xerox', qty: 1200, unitPrice: 1.5, discount: 0, advance: 2124, status: 'Delivered', orderDate: d0, deliveryDate: d0, specs: 'A4 Back-to-Back', material: '75 GSM JK Copier', invId: 'inv-1', invConsume: 3 },
    { branchId: 'branch-1', custId: 'cust-5', empId: 'emp-2', serviceGroup: 'Printing Services', productName: 'Letterheads', qty: 500, unitPrice: 5.5, discount: 150, advance: 3068, status: 'Ready for Pickup', orderDate: dMinus4, deliveryDate: d0, specs: 'A4 Bond Multi-colour Logo', material: '100 GSM Alabaster Bond' },
    { branchId: 'branch-1', custId: 'cust-6', empId: 'emp-4', serviceGroup: 'Xerox & Other Services', productName: 'Binding', qty: 18, unitPrice: 45, discount: 0, advance: 955.8, status: 'Delivered', orderDate: dMinus6, deliveryDate: dMinus6, specs: 'Spiral Binding + Transparent Cover', material: '12mm Spiral Coil', invId: 'inv-7', invConsume: 1 },
    { branchId: 'branch-1', custId: 'cust-7', empId: 'emp-3', serviceGroup: 'Corporate Gifting', productName: 'Customized Mugs', qty: 60, unitPrice: 180, discount: 400, advance: 6000, status: 'Processing', orderDate: dMinus1, deliveryDate: dPlus2, specs: 'Full Wrap Event Logo', material: '11oz White Ceramic Mug', invId: 'inv-9', invConsume: 2 },
    { branchId: 'branch-1', custId: 'cust-8', empId: 'emp-owner', serviceGroup: 'Corporate Gifting', productName: 'T-Shirts', qty: 40, unitPrice: 320, discount: 500, advance: 7500, status: 'Design Pending', orderDate: d0, deliveryDate: dPlus4, specs: 'Front Pocket + Back Print', material: '220 GSM Navy Cotton Polo' },
    { branchId: 'branch-1', custId: 'cust-1', empId: 'emp-3', serviceGroup: 'Printing Services', productName: 'ID Cards', qty: 80, unitPrice: 65, discount: 200, advance: 3000, status: 'New Order', orderDate: d0, deliveryDate: dPlus2, specs: 'Vertical PVC + Printed Lanyard', material: '800 Micron PVC' },

    // Branch 2 (8 orders)
    { branchId: 'branch-2', custId: 'cust-9', empId: 'emp-5', serviceGroup: 'Printing Services', productName: 'Flyers', qty: 1500, unitPrice: 4, discount: 200, advance: 6844, status: 'Delivered', orderDate: dMinus22, deliveryDate: dMinus15, specs: 'A5 Double Side', material: '170 GSM Art Paper' },
    { branchId: 'branch-2', custId: 'cust-10', empId: 'emp-5', serviceGroup: 'Corporate Gifting', productName: 'Customized Pens', qty: 200, unitPrice: 58, discount: 400, advance: 8000, status: 'Ready for Pickup', orderDate: dMinus4, deliveryDate: d0, specs: 'Laser Engraved Store Name', material: 'Matte Black Metal Pen' },
    { branchId: 'branch-2', custId: 'cust-11', empId: 'emp-6', serviceGroup: 'Printing Services', productName: 'Stickers', qty: 300, unitPrice: 12, discount: 0, advance: 2000, status: 'Printing in Progress', orderDate: dMinus1, deliveryDate: dPlus1, specs: '3x3 in Die-Cut Round', material: 'Waterproof PVC Vinyl' },
    { branchId: 'branch-2', custId: 'cust-12', empId: 'emp-7', serviceGroup: 'Xerox & Other Services', productName: 'Colour Xerox', qty: 240, unitPrice: 10, discount: 0, advance: 2832, status: 'Delivered', orderDate: d0, deliveryDate: d0, specs: 'A4 Report Charts', material: '100 GSM JK Copier' },
    { branchId: 'branch-2', custId: 'cust-13', empId: 'emp-6', serviceGroup: 'Printing Services', productName: 'Envelopes', qty: 1000, unitPrice: 4.5, discount: 0, advance: 2500, status: 'Design Approved', orderDate: dMinus2, deliveryDate: dPlus2, specs: '9x4 in Window Envelope', material: '100 GSM Maplitho' },
    { branchId: 'branch-2', custId: 'cust-14', empId: 'emp-7', serviceGroup: 'Xerox & Other Services', productName: 'Lamination', qty: 45, unitPrice: 20, discount: 0, advance: 1062, status: 'Delivered', orderDate: dMinus10, deliveryDate: dMinus10, specs: 'A4 Certificate Pouch', material: '125 Micron Gloss' },
    { branchId: 'branch-2', custId: 'cust-15', empId: 'emp-5', serviceGroup: 'Printing Services', productName: 'Flex Printing', qty: 180, unitPrice: 25, discount: 300, advance: 4956, status: 'Delivered', orderDate: dMinus6, deliveryDate: dMinus4, specs: '15x12 ft Showroom Backlit', material: 'Star Flex 440 GSM' },
    { branchId: 'branch-2', custId: 'cust-9', empId: 'emp-6', serviceGroup: 'Xerox & Other Services', productName: 'Document Printing', qty: 850, unitPrice: 2, discount: 100, advance: 1000, status: 'New Order', orderDate: d0, deliveryDate: dPlus1, specs: 'Exam Booklets', material: '75 GSM A4' },

    // Branch 3 (9 orders)
    { branchId: 'branch-3', custId: 'cust-16', empId: 'emp-8', serviceGroup: 'Corporate Gifting', productName: 'Corporate Gift Sets', qty: 45, unitPrice: 750, discount: 1500, advance: 25000, status: 'Processing', orderDate: dMinus2, deliveryDate: dPlus1, specs: '3-in-1 Onboarding Kit', material: 'Diary + Pen + Steel Bottle', invId: 'inv-33', invConsume: 45 },
    { branchId: 'branch-3', custId: 'cust-17', empId: 'emp-9', serviceGroup: 'Corporate Gifting', productName: 'Bottles', qty: 50, unitPrice: 290, discount: 500, advance: 16520, status: 'Delivered', orderDate: dMinus15, deliveryDate: dMinus10, specs: 'Laser Engraved Logo', material: 'SS 750ml Matte Black' },
    { branchId: 'branch-3', custId: 'cust-18', empId: 'emp-8', serviceGroup: 'Printing Services', productName: 'Banners', qty: 120, unitPrice: 35, discount: 200, advance: 4720, status: 'Delivered', orderDate: dMinus6, deliveryDate: dMinus4, specs: '10x12 ft Warehouse Safety', material: 'Blackout Vinyl Banner' },
    { branchId: 'branch-3', custId: 'cust-19', empId: 'emp-10', serviceGroup: 'Printing Services', productName: 'Posters', qty: 150, unitPrice: 22, discount: 0, advance: 3894, status: 'Delivered', orderDate: d0, deliveryDate: d0, specs: 'A3 Clinic Awareness', material: '170 GSM Matte Art', invId: 'inv-25', invConsume: 2 },
    { branchId: 'branch-3', custId: 'cust-20', empId: 'emp-9', serviceGroup: 'Printing Services', productName: 'Business Cards', qty: 2000, unitPrice: 2.5, discount: 250, advance: 3000, status: 'Ready for Pickup', orderDate: dMinus4, deliveryDate: d0, specs: 'Spot UV Matte Finish', material: '350 GSM Art Card' },
    { branchId: 'branch-3', custId: 'cust-21', empId: 'emp-8', serviceGroup: 'Corporate Gifting', productName: 'Diaries', qty: 70, unitPrice: 210, discount: 700, advance: 8000, status: 'Design Pending', orderDate: d0, deliveryDate: dPlus4, specs: 'Debossed Leatherette A5', material: 'PU Leatherette Cover' },
    { branchId: 'branch-3', custId: 'cust-22', empId: 'emp-9', serviceGroup: 'Printing Services', productName: 'Invitations', qty: 300, unitPrice: 16, discount: 300, advance: 5310, status: 'Delivered', orderDate: dMinus22, deliveryDate: dMinus15, specs: 'Gold Foil Annual Gala', material: '300 GSM Metallic Card' },
    { branchId: 'branch-3', custId: 'cust-23', empId: 'emp-10', serviceGroup: 'Xerox & Other Services', productName: 'Scanning', qty: 180, unitPrice: 5, discount: 0, advance: 1062, status: 'Delivered', orderDate: dMinus1, deliveryDate: dMinus1, specs: '300 DPI Archival PDF', material: 'Digital Scan' },
    { branchId: 'branch-3', custId: 'cust-16', empId: 'emp-owner', serviceGroup: 'Corporate Gifting', productName: 'Promotional Products', qty: 100, unitPrice: 120, discount: 500, advance: 0, status: 'Cancelled', orderDate: dMinus10, deliveryDate: dMinus4, specs: 'Laptop Sleeves Cancelled', material: 'Neoprene' },
  ];

  const orders: Order[] = [];
  const invoices: Invoice[] = [];
  const payments: Payment[] = [];

  orderSpecs.forEach((spec, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const orderNumber = `ORD-2026-${num}`;
    const invoiceNumber = `INV-2026-${num}`;
    const cust = custOf(spec.custId);
    const emp = empOf(spec.empId);
    const totals = calculateOrderTotals({
      quantity: spec.qty,
      unitPrice: spec.unitPrice,
      discount: spec.discount,
      gstRate: 18,
      advancePayment: spec.advance,
    });

    const isCancelled = spec.status === 'Cancelled';
    const order: Order = {
      id: `ord-${idx + 1}`,
      orderNumber,
      branchId: spec.branchId,
      branchName: branchNameOf(spec.branchId),
      customerId: cust.id,
      customerName: cust.name,
      customerPhone: cust.phone,
      customerCompany: cust.companyName,
      serviceGroup: spec.serviceGroup,
      productCategory: spec.serviceGroup,
      productName: spec.productName,
      quantity: spec.qty,
      specifications: spec.specs,
      materialDetails: spec.material,
      printingDetails: 'CMYK Digital / Offset',
      designRequirements: 'Print-ready artwork verified',
      unitPrice: spec.unitPrice,
      discount: totals.discount,
      gstRate: 18,
      gstAmount: totals.gstAmount,
      subtotal: totals.subtotal,
      totalAmount: totals.totalAmount,
      advancePayment: totals.advancePayment,
      paidAmount: totals.paidAmount,
      remainingBalance: isCancelled ? 0 : totals.remainingBalance,
      paymentStatus: isCancelled ? 'unpaid' : totals.paymentStatus,
      orderStatus: spec.status,
      orderDate: spec.orderDate,
      expectedDeliveryDate: spec.deliveryDate,
      assignedEmployeeId: emp.id,
      assignedEmployeeName: emp.name,
      inventoryItemId: spec.invId,
      inventoryConsumeQty: spec.invConsume,
      stockDeducted: Boolean(spec.invId),
      internalNotes: '',
      createdById: emp.id,
      createdByName: emp.name,
      createdAt: `${spec.orderDate}T10:30:00.000Z`,
      updatedAt: nowIso,
    };
    orders.push(order);

    if (!isCancelled) {
      cust.totalOrders += 1;
      cust.totalPurchaseAmount = Math.round((cust.totalPurchaseAmount + order.totalAmount) * 100) / 100;
      cust.outstandingBalance = Math.round((cust.outstandingBalance + order.remainingBalance) * 100) / 100;

      const invoice: Invoice = {
        id: `inv-doc-${idx + 1}`,
        invoiceNumber,
        orderId: order.id,
        orderNumber,
        branchId: order.branchId,
        branchName: order.branchName,
        customerId: cust.id,
        customerName: cust.name,
        customerPhone: cust.phone,
        customerCompany: cust.companyName,
        customerAddress: cust.address,
        productName: order.productName,
        serviceGroup: order.serviceGroup,
        quantity: order.quantity,
        unitPrice: order.unitPrice,
        subtotal: order.subtotal,
        discount: order.discount,
        gstRate: order.gstRate,
        gstAmount: order.gstAmount,
        totalAmount: order.totalAmount,
        paidAmount: order.paidAmount,
        remainingBalance: order.remainingBalance,
        paymentStatus: order.paymentStatus,
        issuedAt: order.orderDate,
        createdByName: emp.name,
      };
      invoices.push(invoice);

      if (order.paidAmount > 0) {
        const modes: Payment['mode'][] = ['UPI', 'Cash', 'Bank Transfer', 'Card'];
        payments.push({
          id: `pay-${idx + 1}`,
          branchId: order.branchId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          customerId: cust.id,
          customerName: cust.name,
          amount: order.paidAmount,
          mode: modes[idx % modes.length],
          referenceNo: `TXN${202600 + idx}`,
          notes: order.remainingBalance === 0 ? 'Full settlement' : 'Advance received at order booking',
          receivedById: emp.id,
          receivedByName: emp.name,
          paidAt: `${order.orderDate}T11:00:00.000Z`,
        });
      }
    }
  });

  const expenses: Expense[] = [
    { id: 'exp-1', branchId: 'branch-1', branchName: 'Main Branch', title: 'Monthly Shop Rent - Dec', category: 'Rent', amount: 28000, date: dMinus6, paymentMethod: 'Bank Transfer', description: 'Main outlet shop rent', addedById: 'emp-2', addedByName: 'Rajesh Kulkarni', createdAt: nowIso },
    { id: 'exp-2', branchId: 'branch-1', branchName: 'Main Branch', title: 'MSEB Electricity Bill', category: 'Electricity', amount: 6450, date: dMinus2, paymentMethod: 'UPI', description: 'Heavy Konica press load', addedById: 'emp-2', addedByName: 'Rajesh Kulkarni', createdAt: nowIso },
    { id: 'exp-3', branchId: 'branch-1', branchName: 'Main Branch', title: 'A4 Paper & Art Card Restock', category: 'Raw Materials', amount: 9200, date: d0, paymentMethod: 'Bank Transfer', description: 'Shree Paper Traders batch', addedById: 'emp-3', addedByName: 'Pooja Sawant', createdAt: nowIso },
    { id: 'exp-4', branchId: 'branch-1', branchName: 'Main Branch', title: 'Courier & Local Rickshaw Delivery', category: 'Transportation', amount: 480, date: d0, paymentMethod: 'Cash', description: 'Pamphlet dispatch', addedById: 'emp-4', addedByName: 'Vikram Pawar', createdAt: nowIso },

    { id: 'exp-5', branchId: 'branch-2', branchName: 'Branch 2', title: 'Kothrud Outlet Rent', category: 'Rent', amount: 21000, date: dMinus6, paymentMethod: 'Bank Transfer', description: 'Commercial Plaza rent', addedById: 'emp-5', addedByName: 'Sneha Deshmukh', createdAt: nowIso },
    { id: 'exp-6', branchId: 'branch-2', branchName: 'Branch 2', title: 'Xerox Drum Maintenance', category: 'Maintenance', amount: 3200, date: dMinus1, paymentMethod: 'UPI', description: 'Service technician visit', addedById: 'emp-5', addedByName: 'Sneha Deshmukh', createdAt: nowIso },
    { id: 'exp-7', branchId: 'branch-2', branchName: 'Branch 2', title: 'Bubble Wrap & Cartons', category: 'Packaging', amount: 1450, date: d0, paymentMethod: 'Cash', description: 'Corporate pen box packing', addedById: 'emp-6', addedByName: 'Rohan Shinde', createdAt: nowIso },

    { id: 'exp-8', branchId: 'branch-3', branchName: 'Branch 3', title: 'Hinjewadi Outlet Rent', category: 'Rent', amount: 25000, date: dMinus6, paymentMethod: 'Bank Transfer', description: 'IT Park shop lease', addedById: 'emp-8', addedByName: 'Amit Joshi', createdAt: nowIso },
    { id: 'exp-9', branchId: 'branch-3', branchName: 'Branch 3', title: 'Staff Overtime & Tea', category: 'Staff Salary', amount: 1850, date: dMinus2, paymentMethod: 'UPI', description: 'Late shift for corporate gift kits', addedById: 'emp-8', addedByName: 'Amit Joshi', createdAt: nowIso },
    { id: 'exp-10', branchId: 'branch-3', branchName: 'Branch 3', title: 'Electricity & DG Backup', category: 'Electricity', amount: 5400, date: d0, paymentMethod: 'Card', description: 'Monthly power bill', addedById: 'emp-10', addedByName: 'Manisha Kale', createdAt: nowIso },
  ];

  const stockMovements: StockMovement[] = [
    { id: 'sm-1', branchId: 'branch-1', inventoryId: 'inv-1', itemName: 'JK Copier A4 75 GSM (Ream)', sku: 'PAP-A4-75', type: 'order_deduction', quantityDelta: -3, previousQty: 67, newQty: 64, referenceId: 'ORD-2026-004', note: 'Auto deducted for Xerox order', performedById: 'emp-4', performedByName: 'Vikram Pawar', createdAt: nowIso },
    { id: 'sm-2', branchId: 'branch-1', inventoryId: 'inv-5', itemName: 'Konica Black Toner TN-619', sku: 'TON-KM-BLK', type: 'stock_out', quantityDelta: -1, previousQty: 4, newQty: 3, note: 'Loaded on Press #1', performedById: 'emp-2', performedByName: 'Rajesh Kulkarni', createdAt: nowIso },
    { id: 'sm-3', branchId: 'branch-2', inventoryId: 'inv-13', itemName: 'JK Copier A4 75 GSM (Ream)', sku: 'PAP-A4-75', type: 'stock_in', quantityDelta: 20, previousQty: 25, newQty: 45, note: 'Weekly supplier delivery', performedById: 'emp-5', performedByName: 'Sneha Deshmukh', createdAt: nowIso },
    { id: 'sm-4', branchId: 'branch-3', inventoryId: 'inv-28', itemName: 'Yellow Eco-Solvent Ink 1L', sku: 'INK-EC-YLW', type: 'stock_out', quantityDelta: -2, previousQty: 4, newQty: 2, note: 'Banner printing run', performedById: 'emp-9', performedByName: 'Kiran Bhosale', createdAt: nowIso },
  ];

  const stockTransfers: StockTransfer[] = [
    {
      id: 'tr-1',
      fromBranchId: 'branch-3',
      fromBranchName: 'Branch 3',
      toBranchId: 'branch-1',
      toBranchName: 'Main Branch',
      inventoryId: 'inv-24',
      itemName: 'JK Copier A4 75 GSM (Ream)',
      sku: 'PAP-A4-75',
      unit: 'Ream',
      quantity: 10,
      status: 'pending',
      requestedById: 'emp-2',
      requestedByName: 'Rajesh Kulkarni',
      note: 'Urgent bulk xerox job at Main Branch',
      createdAt: nowIso,
    },
    {
      id: 'tr-2',
      fromBranchId: 'branch-1',
      fromBranchName: 'Main Branch',
      toBranchId: 'branch-2',
      toBranchName: 'Branch 2',
      inventoryId: 'inv-1',
      itemName: 'JK Copier A4 75 GSM (Ream)',
      sku: 'PAP-A4-75',
      unit: 'Ream',
      quantity: 5,
      status: 'completed',
      requestedById: 'emp-5',
      requestedByName: 'Sneha Deshmukh',
      approvedByName: 'Palash Borgave (Owner)',
      note: 'Stock balanced between outlets',
      createdAt: `${dMinus4}T09:00:00.000Z`,
      completedAt: `${dMinus4}T12:00:00.000Z`,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-1',
      branchId: 'branch-1',
      targetRole: 'all',
      type: 'low_stock',
      title: 'Low Stock: Konica Black Toner TN-619',
      message: 'Main Branch has 3 Cartridges left (minimum 4).',
      link: '/inventory',
      readBy: [],
      createdAt: nowIso,
    },
    {
      id: 'notif-2',
      branchId: 'branch-3',
      targetRole: 'all',
      type: 'low_stock',
      title: 'Low Stock: Yellow Eco-Solvent Ink 1L',
      message: 'Branch 3 has 2 Bottles left (minimum 4).',
      link: '/inventory',
      readBy: [],
      createdAt: nowIso,
    },
    {
      id: 'notif-3',
      branchId: 'all',
      targetRole: 'super_admin',
      type: 'stock_transfer',
      title: 'Pending Stock Transfer Request',
      message: 'Main Branch requested 10 Reams of JK Copier A4 from Branch 3.',
      link: '/transfers',
      readBy: [],
      createdAt: nowIso,
    },
    {
      id: 'notif-4',
      branchId: 'branch-1',
      targetRole: 'all',
      type: 'delivery_due',
      title: 'Delivery Due Today: ORD-2026-005',
      message: 'Letterheads (500 pcs) for Deepak Tiwari are Ready for Pickup.',
      link: '/orders',
      readBy: [],
      createdAt: nowIso,
    },
    {
      id: 'notif-5',
      branchId: 'all',
      targetRole: 'super_admin',
      type: 'high_expense',
      title: 'High Expense Recorded (₹9,200)',
      message: 'Main Branch recorded "A4 Paper & Art Card Restock" by Pooja Sawant.',
      link: '/expenses',
      readBy: [],
      createdAt: nowIso,
    },
  ];

  return {
    settings: DEFAULT_SETTINGS,
    branches,
    employees,
    customers,
    inventory,
    orders,
    invoices,
    payments,
    expenses,
    stockMovements,
    stockTransfers,
    notifications,
  };
}
