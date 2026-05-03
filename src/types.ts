export interface StockEntry {
  name: string;
  quantity: number;
}

export interface WalletResponse {
  id: string;
  stocks: StockEntry[];
}

export interface BankResponse {
  stocks: StockEntry[];
}

export interface AuditEntry {
  type: "buy" | "sell";
  wallet_id: string;
  stock_name: string;
}

export interface LogResponse {
  log: AuditEntry[];
}

export interface TradeBody {
  type: "buy" | "sell";
}

export interface SetBankBody {
  stocks: StockEntry[];
}
