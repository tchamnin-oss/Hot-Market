export type ColorTone = 'slate' | 'emerald' | 'amber' | 'rose' | 'sky' | 'stone';

export type OrderStatus = 'draft' | 'ordered' | 'completed';

export type AppTab = 'order' | 'history';

export type TeamRole = 'owner' | 'member';

export interface Category {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  colorTone: ColorTone;
  sortOrder: number;
}

export interface IngredientItem {
  id: string;
  categoryId: string;
  name: string;
  unit: string;
  defaultQty: number;
  note: string;
  sortOrder: number;
}

export interface CartLine {
  itemId: string;
  itemName: string;
  categoryId: string;
  categoryName: string;
  qty: number;
  unit: string;
  note: string;
  updatedByName?: string;
}

export interface SavedOrderLine extends CartLine {
  id: string;
  checked: boolean;
}

export interface SavedOrder {
  id: string;
  orderDate: string; // YYYY-MM-DD
  title: string;
  status: OrderStatus;
  note: string;
  totalItems: number;
  createdAtMs: number;
  lines?: SavedOrderLine[];
}

export interface TeamInfo {
  id: string;
  ownerId: string;
  name: string;
  inviteCode: string;
  activeOrderDate: string;
  activeOrderNote: string;
}

export interface TeamMember {
  userId: string;
  displayName: string;
  role: TeamRole;
  joinedViaCode: string;
}
