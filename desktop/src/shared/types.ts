export interface DesktopStatus {
  online: boolean;
  pendingBills: number;
  lastSnapshotAt: string | null;
}

export interface PrinterInfo {
  name: string;
  isDefault: boolean;
}

export interface PrintReceiptOptions {
  printer?: string;
  silent?: boolean;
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
}
