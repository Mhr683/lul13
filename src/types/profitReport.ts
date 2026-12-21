// Answer of /api/seller/profit (server/sellerProfit.ts), shown by src/components/SellerProfitPanel.tsx. Amounts in rupees.

export type ProfitProduct = {
  productId: string;
  name: string;
  pieces: number;
  sales: number;
  commission: number;
  /** null = the cost price of at least one piece is not known */
  goodsCost: number | null;
  /** sales − commission − cost of goods; null while a cost is missing */
  profit: number | null;
  missingPieces: number;
};

export type ProfitReport = {
  from: string;
  to: string;
  orders: { delivered: number; onTheWay: number; cameBack: number; cancelled: number };
  pieces: number;
  sales: number;
  commission: number;
  deliveryKept: number;
  otherCorrections: number;
  earning: number;
  goodsCost: number;
  returnCharges: number;
  storeCharges: number;
  profit: number;
  /** Where the earning is now; adds up to it */
  money: { paidOut: number; ready: number; onHold: number; cashWithSeller: number };
  /** Earning of parcels that are still on the way (not part of the profit) */
  expected: number;
  products: ProfitProduct[];
  missingCost: { productId: string; name: string; pieces: number }[];
  /** Pieces whose cost was not recorded with the order: the cost price on the product today is used */
  costFromTodayPieces: number;
};
