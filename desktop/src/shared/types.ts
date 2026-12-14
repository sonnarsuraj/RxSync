export interface DesktopStatus {
  online: boolean;
  pendingBills: number;
  lastSnapshotAt: string | null;
}

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
}

export interface PrinterSettings {
  printerName: string | null;
  paperSize: '80mm' | 'a4';
}

export interface PrintReceiptOptions {
  printer?: string;
  silent?: boolean;
}

export interface SnapshotStore {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  drugLicenseNo: string | null;
  invoiceTitle: string | null;
  invoiceFooterText: string | null;
  invoiceNotes: string | null;
  upiVpa: string | null;
  upiPayeeName: string | null;
  stateCode: string | null;
}

export interface SnapshotMedicine {
  id: number;
  name: string;
  generic_name: string | null;
  company: string | null;
  unit_label: string;
  pack_size: number;
  secondary_pack_size: number | null;
  secondary_unit_label: string | null;
  selling_price: number;
  gst_percent: number;
  hsn_code: string | null;
  drug_schedule: string | null;
  prescription_required: boolean;
  barcode: string | null;
  rack_location: string | null;
  /** Only in changes-only downloads: false = remove from this computer. */
  is_active?: boolean;
}

export interface SnapshotBatch {
  id: number;
  medicine_id: number;
  batch_no: string;
  expiry_date: string;
  mrp: number;
  purchase_price: number;
  quantity_on_hand: number;
  /** false when the batch's latest purchase bill had rates WITHOUT GST (cost is then GST-exclusive). Sent for staff only. */
  cost_includes_gst?: boolean;
}

export interface SnapshotCustomer {
  id: number;
  name: string;
  phone: string | null;
  credit_balance: number;
  credit_limit: number | null;
  /** Only in changes-only downloads: false = remove from this computer. */
  is_active?: boolean;
}

export interface SnapshotUser {
  id: string;
  name: string;
  role: string;
  canBill: boolean;
  canSellBelowCost: boolean;
}

export interface SnapshotAccount {
  status: string;
  trialEndsAt: string | null;
  checkedAt: string;
}

export interface DesktopSnapshotPayload {
  /** true when only rows changed since the last download were sent. */
  delta?: boolean;
  /** Active people who may bill (offline PINs of anyone else are removed). */
  team?: { id: string; name: string | null; role: string }[];
  store: SnapshotStore;
  medicines: SnapshotMedicine[];
  batches: SnapshotBatch[];
  customers: SnapshotCustomer[];
  user: SnapshotUser;
  account: SnapshotAccount;
  snapshotAt: string;
}

export interface OfflineMedicineSearchResult {
  medicine: SnapshotMedicine;
  totalStock: number;
  batches: SnapshotBatch[];
}

export interface OfflineSnapshotSummary {
  hasSnapshot: boolean;
  storeName: string | null;
  userName: string | null;
  canSellBelowCost: boolean;
  deviceNo: number | null;
  snapshotAt: string | null;
  lastOnlineCheckAt: string | null;
  medicineCount: number;
  batchCount: number;
  billingLockedReason: 'no_snapshot' | 'expired_72h' | 'account_blocked' | null;
  /** Some staff of this store set an offline PIN: billing needs "who is billing?" first. */
  pinRequired: boolean;
  /** Name of the person unlocked with their PIN (bills are recorded under them). */
  activeCashierName: string | null;
  /** The signed-in person already has an offline PIN on this computer. */
  signedInUserHasPin: boolean;
}

export interface UpdateStatus {
  /** dev = running unpackaged (no updates). ready = downloaded, restart to install. */
  state:
    | 'idle'
    | 'checking'
    | 'up-to-date'
    | 'downloading'
    | 'ready'
    | 'error'
    | 'dev';
  current: string;
  latest: string | null;
  /** Release notes ("What's new"), plain text / markdown from the GitHub release. */
  notes: string | null;
  publishedAt: string | null;
  checkedAt: string | null;
  error: string | null;
}

export interface OfflineCashier {
  userId: string;
  name: string;
  role: string;
}

export interface ActiveCashier extends OfflineCashier {
  storeId: number;
}

export interface SaveOfflineBillLineInput {
  medicineId: number;
  batchId: number;
  quantity: number;
  freeQuantity: number;
  discountPercent: number;
  unitPrice?: number;
}

export interface SaveOfflineBillInput {
  customerId: number | null;
  discountAmount: number;
  paymentMode: 'cash' | 'card' | 'upi' | 'credit';
  amountPaid: number;
  cashPortion: number | null;
  roundOff: boolean;
  prescriptionNote: string | null;
  doctorName: string | null;
  doctorRegNo: string | null;
  items: SaveOfflineBillLineInput[];
}

export interface SavedOfflineBillResult {
  clientRequestId: string;
  invoiceNo: string;
  soldAt: string;
  payable: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  roundOff: number;
}

export interface OutboxBillSummary {
  id: string;
  invoiceNo: string;
  soldAt: string;
  payable: number;
  paymentMode: string;
  customerName: string | null;
  itemCount: number;
  attempts: number;
  lastError: string | null;
  rejectedReason: string | null;
  payloadJson: string;
}

export interface RxDesktopBridge {
  readonly isDesktop: true;
  readonly version: string;
  getStatus(): Promise<DesktopStatus>;
  onStatus(cb: (status: DesktopStatus) => void): () => void;
  signInWithGoogle(): Promise<void>;
  cancelGoogleSignIn(): Promise<void>;
  printReceipt(html: string, opts?: PrintReceiptOptions): Promise<void>;
  listPrinters(): Promise<PrinterInfo[]>;
  getUpdateStatus(): Promise<UpdateStatus>;
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void;
  checkForUpdates(): Promise<void>;
  installUpdate(): Promise<{ ok: boolean; reason?: string }>;
  openAppSettings(): Promise<void>;
  openOfflineCounter(): Promise<void>;
  openOnlineSite(): Promise<void>;
  getOfflineSnapshotSummary(): Promise<OfflineSnapshotSummary>;
  searchOfflineMedicines(query: string): Promise<OfflineMedicineSearchResult[]>;
  searchOfflineCustomers(query: string): Promise<SnapshotCustomer[]>;
  saveOfflineBill(input: SaveOfflineBillInput): Promise<SavedOfflineBillResult>;
  listPendingBills(): Promise<OutboxBillSummary[]>;
  getPrinterSettings(): Promise<PrinterSettings>;
  savePrinterSettings(settings: PrinterSettings): Promise<void>;
  printOfflineBill(clientRequestId: string): Promise<void>;
  listCashiers(): Promise<OfflineCashier[]>;
  unlockCashier(userId: string, pin: string): Promise<OfflineCashier>;
  lockCashier(): Promise<void>;
  setOfflinePin(pin: string): Promise<void>;
  reportRendererError(message: string, stack?: string): Promise<void>;
}
