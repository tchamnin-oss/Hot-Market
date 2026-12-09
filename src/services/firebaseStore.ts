import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CartLine,
  Category,
  ColorTone,
  IngredientItem,
  OrderStatus,
  SavedOrder,
  SavedOrderLine,
} from '../types';
import {
  LIMITS,
  VALID_TONES,
  generateSafeId,
  getTodayIso,
  isValidImageUrl,
  sanitizeOrderQty,
  sanitizeQty,
  sanitizeText,
} from '../utils/validation';

export const WORKSPACE_ID = 'krua_main';

export interface SeedSourceData {
  categories: Category[];
  items: IngredientItem[];
  cart: Record<string, CartLine>;
  orderDate: string;
  orderNote: string;
  orders: SavedOrder[];
}

const VALID_ISO_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const MAX_BATCH_OPS = 400;

function safeIsoDate(input: string): string {
  return VALID_ISO_DATE.test(input) ? input : getTodayIso();
}

function safeTone(tone: ColorTone): ColorTone {
  return VALID_TONES.includes(tone) ? tone : 'slate';
}

function safeImageUrl(url: string): string {
  const clean = url.trim().slice(0, LIMITS.IMAGE_URL_MAX);
  return isValidImageUrl(clean) ? clean : '';
}

function safeCategoryPayload(data: {
  name: string;
  description: string;
  imageUrl: string;
  colorTone: ColorTone;
  sortOrder: number;
}) {
  return {
    workspaceId: WORKSPACE_ID,
    name: sanitizeText(data.name, LIMITS.CATEGORY_NAME_MAX) || 'หมวดหมู่',
    description: sanitizeText(data.description, LIMITS.CATEGORY_DESC_MAX),
    imageUrl: safeImageUrl(data.imageUrl),
    colorTone: safeTone(data.colorTone),
    sortOrder: Math.min(Math.max(Math.round(data.sortOrder), 0), LIMITS.SORT_ORDER_CAT_MAX),
  };
}

function safeItemPayload(data: {
  categoryId: string;
  name: string;
  unit: string;
  defaultQty: number;
  note: string;
  sortOrder: number;
}) {
  return {
    workspaceId: WORKSPACE_ID,
    categoryId: data.categoryId.slice(0, LIMITS.ID_MAX),
    name: sanitizeText(data.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
    unit: sanitizeText(data.unit, LIMITS.UNIT_MAX) || 'กก.',
    defaultQty: sanitizeQty(data.defaultQty, 1),
    note: sanitizeText(data.note, LIMITS.ITEM_NOTE_MAX),
    sortOrder: Math.min(Math.max(Math.round(data.sortOrder), 0), LIMITS.SORT_ORDER_ITEM_MAX),
  };
}

function safeCartLinePayload(
  line: {
    itemId: string;
    itemName: string;
    categoryId: string;
    categoryName: string;
    qty: number;
    unit: string;
    note: string;
  },
  preserveNoteWhitespace = false,
) {
  return {
    workspaceId: WORKSPACE_ID,
    itemId: line.itemId.slice(0, LIMITS.ID_MAX),
    itemName: sanitizeText(line.itemName, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
    categoryId: line.categoryId.slice(0, LIMITS.ID_MAX),
    categoryName: sanitizeText(line.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
    qty: sanitizeOrderQty(line.qty),
    unit: sanitizeText(line.unit, LIMITS.UNIT_MAX) || 'กก.',
    note: preserveNoteWhitespace
      ? line.note.slice(0, LIMITS.ITEM_NOTE_MAX)
      : sanitizeText(line.note, LIMITS.ITEM_NOTE_MAX),
  };
}

export function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

async function commitQueuedOps(
  ops: Array<(batch: WriteBatch) => void>,
  opPath: string,
): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    chunk.forEach((fn) => fn(batch));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, opPath);
    }
  }
}

export async function ensureWorkspaceSeeded(source: SeedSourceData): Promise<void> {
  const workspaceRef = doc(db, 'workspaceMeta', WORKSPACE_ID);
  let snap;
  try {
    snap = await getDoc(workspaceRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaceMeta/${WORKSPACE_ID}`);
  }

  if (snap.exists() && snap.data()?.seeded === true) {
    return;
  }

  // Prevent duplicate seeding if another visitor already created categories concurrently
  try {
    const existingCats = await getDocs(
      query(collection(db, 'categories'), where('workspaceId', '==', WORKSPACE_ID), limit(1)),
    );
    if (!existingCats.empty) {
      if (!snap.exists()) {
        await setDoc(workspaceRef, {
          workspaceId: WORKSPACE_ID,
          seeded: true,
          activeOrderDate: safeIsoDate(source.orderDate),
          activeOrderNote: sanitizeText(source.orderNote, LIMITS.ORDER_NOTE_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (snap.data()?.seeded !== true) {
        await updateDoc(workspaceRef, {
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }

  const cleanDate = safeIsoDate(source.orderDate);
  const cleanNote = sanitizeText(source.orderNote, LIMITS.ORDER_NOTE_MAX);

  const catIdMap = new Map<string, string>();
  const itemIdMap = new Map<string, string>();

  const toDeterministicId = (prefix: string, rawId: string) => {
    const cleaned = `${prefix}_${rawId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, LIMITS.ID_MAX);
    return cleaned || generateSafeId(prefix);
  };

  const mappedCats = source.categories.slice(0, 100).map((cat, idx) => {
    const newId = toDeterministicId('krua', cat.id);
    catIdMap.set(cat.id, newId);
    return {
      id: newId,
      data: safeCategoryPayload({
        name: cat.name,
        description: cat.description,
        imageUrl: cat.imageUrl,
        colorTone: cat.colorTone,
        sortOrder: idx,
      }),
    };
  });

  const fallbackCatId = mappedCats[0]?.id;
  const mappedItems = source.items
    .filter((it) => catIdMap.has(it.categoryId) || Boolean(fallbackCatId))
    .slice(0, 500)
    .map((it) => {
      const newId = toDeterministicId('krua', it.id);
      itemIdMap.set(it.id, newId);
      const targetCatId = catIdMap.get(it.categoryId) ?? fallbackCatId!;
      return {
        id: newId,
        data: safeItemPayload({
          categoryId: targetCatId,
          name: it.name,
          unit: it.unit,
          defaultQty: it.defaultQty,
          note: it.note,
          sortOrder: it.sortOrder,
        }),
      };
    });

  const mappedCartLines = Object.values(source.cart)
    .slice(0, LIMITS.TOTAL_ITEMS_MAX)
    .map((line) => {
      const targetItemId = itemIdMap.get(line.itemId) ?? toDeterministicId('krua', line.itemId);
      const targetCatId = catIdMap.get(line.categoryId) ?? fallbackCatId ?? generateSafeId('cat');
      return {
        id: targetItemId,
        data: safeCartLinePayload({
          ...line,
          itemId: targetItemId,
          categoryId: targetCatId,
        }),
      };
    });

  // Phase 1: workspaceMeta + categories
  const phase1Ops: Array<(batch: WriteBatch) => void> = [];
  if (!snap.exists()) {
    phase1Ops.push((batch) => {
      batch.set(workspaceRef, {
        workspaceId: WORKSPACE_ID,
        seeded: false,
        activeOrderDate: cleanDate,
        activeOrderNote: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }
  for (const c of mappedCats) {
    phase1Ops.push((batch) => {
      batch.set(doc(db, 'categories', c.id), {
        ...c.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }
  await commitQueuedOps(phase1Ops, `workspaceMeta/${WORKSPACE_ID}`);

  // Phase 2: items + cartLines
  const phase2Ops: Array<(batch: WriteBatch) => void> = [];
  for (const it of mappedItems) {
    phase2Ops.push((batch) => {
      batch.set(doc(db, 'items', it.id), {
        ...it.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }
  for (const cl of mappedCartLines) {
    phase2Ops.push((batch) => {
      batch.set(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', cl.id), {
        ...cl.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }
  if (phase2Ops.length > 0) {
    await commitQueuedOps(phase2Ops, 'items');
  }

  // Phase 3: migrate any pre-existing local order history into Firestore
  const completedOrderIdsToFinalize: string[] = [];
  if (source.orders.length > 0) {
    const orderOps: Array<(batch: WriteBatch) => void> = [];
    for (const ord of source.orders.slice(0, 50)) {
      const newOrderId = generateSafeId('ord');
      const lines = (ord.lines ?? []).slice(0, LIMITS.TOTAL_ITEMS_MAX);
      const initialStatus: OrderStatus =
        ord.status === 'completed' ? 'ordered' : ord.status === 'draft' ? 'draft' : 'ordered';
      if (ord.status === 'completed') {
        completedOrderIdsToFinalize.push(newOrderId);
      }

      orderOps.push((batch) => {
        batch.set(doc(db, 'orders', newOrderId), {
          workspaceId: WORKSPACE_ID,
          orderDate: safeIsoDate(ord.orderDate),
          title: sanitizeText(ord.title, LIMITS.ORDER_TITLE_MAX) || 'ใบสั่งตลาด',
          status: initialStatus,
          note: sanitizeText(ord.note, LIMITS.ORDER_NOTE_MAX),
          totalItems: lines.length || Math.min(Math.max(ord.totalItems, 0), LIMITS.TOTAL_ITEMS_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      for (const ln of lines) {
        const lineId = generateSafeId('ln');
        const targetItemId = itemIdMap.get(ln.itemId) ?? generateSafeId('item');
        const targetCatId = catIdMap.get(ln.categoryId) ?? fallbackCatId ?? generateSafeId('cat');
        orderOps.push((batch) => {
          batch.set(doc(db, 'orders', newOrderId, 'lines', lineId), {
            ...safeCartLinePayload({
              ...ln,
              itemId: targetItemId,
              categoryId: targetCatId,
            }),
            checked: Boolean(ln.checked),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
    }
    if (orderOps.length > 0) {
      await commitQueuedOps(orderOps, 'orders');
    }

    if (completedOrderIdsToFinalize.length > 0) {
      const completeOps: Array<(batch: WriteBatch) => void> = completedOrderIdsToFinalize.map(
        (orderId) => (batch) => {
          batch.update(doc(db, 'orders', orderId), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        },
      );
      await commitQueuedOps(completeOps, 'orders');
    }
  }

  try {
    await updateDoc(workspaceRef, {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaceMeta/${WORKSPACE_ID}`);
  }
}

export async function updateFirebaseDraftHeader(fields: {
  activeOrderDate?: string;
  activeOrderNote?: string;
}): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (fields.activeOrderDate !== undefined) {
    payload.activeOrderDate = safeIsoDate(fields.activeOrderDate);
  }
  if (fields.activeOrderNote !== undefined) {
    payload.activeOrderNote = fields.activeOrderNote.slice(0, LIMITS.ORDER_NOTE_MAX);
  }
  try {
    await updateDoc(doc(db, 'workspaceMeta', WORKSPACE_ID), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaceMeta/${WORKSPACE_ID}`);
  }
}

export async function saveFirebaseCategory(
  data: { name: string; description: string; imageUrl: string; colorTone: ColorTone },
  existingCategory: Category | null,
  nextSortOrder: number,
  affectedCartLineIds: string[],
): Promise<string> {
  const cleanName = sanitizeText(data.name, LIMITS.CATEGORY_NAME_MAX) || 'หมวดหมู่';
  const cleanDesc = sanitizeText(data.description, LIMITS.CATEGORY_DESC_MAX);
  const cleanUrl = safeImageUrl(data.imageUrl);
  const cleanTone = safeTone(data.colorTone);

  if (existingCategory) {
    const ops: Array<(batch: WriteBatch) => void> = [
      (batch) => {
        batch.update(doc(db, 'categories', existingCategory.id), {
          name: cleanName,
          description: cleanDesc,
          imageUrl: cleanUrl,
          colorTone: cleanTone,
          updatedAt: serverTimestamp(),
        });
      },
    ];
    for (const itemId of affectedCartLineIds) {
      ops.push((batch) => {
        batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId), {
          categoryName: cleanName,
          updatedAt: serverTimestamp(),
        });
      });
    }
    await commitQueuedOps(ops, `categories/${existingCategory.id}`);
    return existingCategory.id;
  }

  const newId = generateSafeId('cat');
  try {
    await setDoc(doc(db, 'categories', newId), {
      ...safeCategoryPayload({
        name: cleanName,
        description: cleanDesc,
        imageUrl: cleanUrl,
        colorTone: cleanTone,
        sortOrder: nextSortOrder,
      }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `categories/${newId}`);
  }
  return newId;
}

export async function deleteFirebaseCategory(
  catId: string,
  moveItemsToCatId: string | null,
  targetCatName: string,
  affectedItems: IngredientItem[],
  affectedCartLineIds: string[],
): Promise<void> {
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const it of affectedItems) {
    if (moveItemsToCatId) {
      ops.push((batch) => {
        batch.update(doc(db, 'items', it.id), {
          categoryId: moveItemsToCatId,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      ops.push((batch) => {
        batch.delete(doc(db, 'items', it.id));
      });
    }
  }

  for (const itemId of affectedCartLineIds) {
    if (moveItemsToCatId) {
      ops.push((batch) => {
        batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId), {
          categoryId: moveItemsToCatId,
          categoryName: sanitizeText(targetCatName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      ops.push((batch) => {
        batch.delete(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId));
      });
    }
  }

  ops.push((batch) => {
    batch.delete(doc(db, 'categories', catId));
  });

  await commitQueuedOps(ops, `categories/${catId}`);
}

export async function saveFirebaseItem(
  data: { name: string; categoryId: string; unit: string; defaultQty: number; note: string },
  existingItem: IngredientItem | null,
  nextSortOrder: number,
  targetCatName: string,
  hasCartLine: boolean,
): Promise<string> {
  const cleanName = sanitizeText(data.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ';
  const cleanUnit = sanitizeText(data.unit, LIMITS.UNIT_MAX) || 'กก.';
  const cleanQty = sanitizeQty(data.defaultQty, 1);
  const cleanNote = sanitizeText(data.note, LIMITS.ITEM_NOTE_MAX);
  const cleanCatName = sanitizeText(targetCatName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ';

  if (existingItem) {
    const ops: Array<(batch: WriteBatch) => void> = [
      (batch) => {
        batch.update(doc(db, 'items', existingItem.id), {
          categoryId: data.categoryId,
          name: cleanName,
          unit: cleanUnit,
          defaultQty: cleanQty,
          note: cleanNote,
          updatedAt: serverTimestamp(),
        });
      },
    ];
    if (hasCartLine) {
      ops.push((batch) => {
        batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', existingItem.id), {
          itemName: cleanName,
          categoryId: data.categoryId,
          categoryName: cleanCatName,
          unit: cleanUnit,
          updatedAt: serverTimestamp(),
        });
      });
    }
    await commitQueuedOps(ops, `items/${existingItem.id}`);
    return existingItem.id;
  }

  const newId = generateSafeId('item');
  try {
    await setDoc(doc(db, 'items', newId), {
      ...safeItemPayload({
        categoryId: data.categoryId,
        name: cleanName,
        unit: cleanUnit,
        defaultQty: cleanQty,
        note: cleanNote,
        sortOrder: nextSortOrder,
      }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `items/${newId}`);
  }
  return newId;
}

export async function deleteFirebaseItem(itemId: string, hasCartLine: boolean): Promise<void> {
  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => {
      batch.delete(doc(db, 'items', itemId));
    },
  ];
  if (hasCartLine) {
    ops.push((batch) => {
      batch.delete(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId));
    });
  }
  await commitQueuedOps(ops, `items/${itemId}`);
}

export async function upsertFirebaseCartLine(line: CartLine): Promise<void> {
  const ref = doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', line.itemId);
  const safe = safeCartLinePayload(line);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        itemName: safe.itemName,
        categoryId: safe.categoryId,
        categoryName: safe.categoryName,
        qty: safe.qty,
        unit: safe.unit,
        note: safe.note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...safe,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `workspaceMeta/${WORKSPACE_ID}/cartLines/${line.itemId}`,
    );
  }
}

export async function updateFirebaseCartLineFields(
  itemId: string,
  fields: { qty?: number; note?: string },
): Promise<void> {
  const ref = doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (fields.qty !== undefined) {
    payload.qty = sanitizeOrderQty(fields.qty);
  }
  if (fields.note !== undefined) {
    payload.note = fields.note.slice(0, LIMITS.ITEM_NOTE_MAX);
  }
  try {
    await updateDoc(ref, payload);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code === 'not-found') return;
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `workspaceMeta/${WORKSPACE_ID}/cartLines/${itemId}`,
    );
  }
}

export async function removeFirebaseCartLine(itemId: string): Promise<void> {
  const ref = doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId);
  try {
    const batch = writeBatch(db);
    batch.delete(ref);
    await batch.commit();
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code === 'not-found') return;
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `workspaceMeta/${WORKSPACE_ID}/cartLines/${itemId}`,
    );
  }
}

export async function clearFirebaseCart(cartItemIds: string[]): Promise<void> {
  const ops: Array<(batch: WriteBatch) => void> = cartItemIds.map((itemId) => (batch) => {
    batch.delete(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', itemId));
  });
  ops.push((batch) => {
    batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID), {
      activeOrderNote: '',
      updatedAt: serverTimestamp(),
    });
  });
  await commitQueuedOps(ops, `workspaceMeta/${WORKSPACE_ID}/cartLines`);
}

export async function saveFirebaseOrder(opts: {
  orderDate: string;
  title: string;
  note: string;
  lines: CartLine[];
}): Promise<{ orderId: string; lines: SavedOrderLine[] }> {
  const orderId = generateSafeId('ord');
  const cleanDate = safeIsoDate(opts.orderDate);
  const cleanTitle = sanitizeText(opts.title, LIMITS.ORDER_TITLE_MAX) || 'ใบสั่งตลาด';
  const cleanNote = sanitizeText(opts.note, LIMITS.ORDER_NOTE_MAX);
  const boundedLines = opts.lines.slice(0, LIMITS.TOTAL_ITEMS_MAX);

  const createdLines: SavedOrderLine[] = boundedLines.map((line) => ({
    ...line,
    id: generateSafeId('ln'),
    checked: false,
  }));

  const ops: Array<(batch: WriteBatch) => void> = [
    (batch) => {
      batch.set(doc(db, 'orders', orderId), {
        workspaceId: WORKSPACE_ID,
        orderDate: cleanDate,
        title: cleanTitle,
        status: 'ordered',
        note: cleanNote,
        totalItems: createdLines.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
  ];

  for (const ln of createdLines) {
    ops.push((batch) => {
      batch.set(doc(db, 'orders', orderId, 'lines', ln.id), {
        ...safeCartLinePayload(ln),
        checked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  for (const line of boundedLines) {
    ops.push((batch) => {
      batch.delete(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', line.itemId));
    });
  }

  ops.push((batch) => {
    batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID), {
      activeOrderNote: '',
      updatedAt: serverTimestamp(),
    });
  });

  await commitQueuedOps(ops, `orders/${orderId}`);
  return { orderId, lines: createdLines };
}

export async function fetchFirebaseOrderLines(orderId: string): Promise<SavedOrderLine[]> {
  try {
    const q = query(
      collection(db, 'orders', orderId, 'lines'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(LIMITS.TOTAL_ITEMS_MAX),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        itemId: String(data.itemId ?? ''),
        itemName: String(data.itemName ?? ''),
        categoryId: String(data.categoryId ?? ''),
        categoryName: String(data.categoryName ?? ''),
        qty: Number(data.qty ?? 0),
        unit: String(data.unit ?? ''),
        note: String(data.note ?? ''),
        checked: Boolean(data.checked),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/lines`);
  }
}

export async function toggleFirebaseOrderLineChecked(
  orderId: string,
  lineId: string,
  checked: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId, 'lines', lineId), {
      checked,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}/lines/${lineId}`);
  }
}

export async function updateFirebaseOrderLine(
  orderId: string,
  lineId: string,
  fields: { qty?: number; note?: string },
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (fields.qty !== undefined) {
    payload.qty = sanitizeOrderQty(fields.qty);
  }
  if (fields.note !== undefined) {
    payload.note = sanitizeText(fields.note, LIMITS.ITEM_NOTE_MAX);
  }
  try {
    await updateDoc(doc(db, 'orders', orderId, 'lines', lineId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}/lines/${lineId}`);
  }
}

export async function changeFirebaseOrderStatus(
  orderId: string,
  status: OrderStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function repeatFirebaseOrderToCart(
  existingCartItemIds: string[],
  lines: SavedOrderLine[],
  orderDate: string,
  orderNote: string,
): Promise<void> {
  if (existingCartItemIds.length > 0) {
    const deleteOps: Array<(batch: WriteBatch) => void> = existingCartItemIds.map(
      (oldId) => (batch) => {
        batch.delete(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', oldId));
      },
    );
    await commitQueuedOps(deleteOps, `workspaceMeta/${WORKSPACE_ID}/cartLines`);
  }

  const dedupedByItem = new Map<string, SavedOrderLine>();
  for (const line of lines.slice(0, LIMITS.TOTAL_ITEMS_MAX)) {
    if (line.itemId) {
      dedupedByItem.set(line.itemId, line);
    }
  }

  const writeOps: Array<(batch: WriteBatch) => void> = Array.from(dedupedByItem.values()).map(
    (line) => (batch) => {
      const safe = safeCartLinePayload(line);
      batch.set(doc(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines', safe.itemId), {
        ...safe,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
  );

  writeOps.push((batch) => {
    batch.update(doc(db, 'workspaceMeta', WORKSPACE_ID), {
      activeOrderDate: safeIsoDate(orderDate),
      activeOrderNote: sanitizeText(orderNote, LIMITS.ORDER_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  });

  await commitQueuedOps(writeOps, `workspaceMeta/${WORKSPACE_ID}/cartLines`);
}

export async function deleteFirebaseOrder(orderId: string): Promise<void> {
  let lineIds: string[] = [];
  try {
    const snap = await getDocs(
      query(
        collection(db, 'orders', orderId, 'lines'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(LIMITS.TOTAL_ITEMS_MAX),
      ),
    );
    lineIds = snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/lines`);
  }

  const ops: Array<(batch: WriteBatch) => void> = lineIds.map((lineId) => (batch) => {
    batch.delete(doc(db, 'orders', orderId, 'lines', lineId));
  });
  ops.push((batch) => {
    batch.delete(doc(db, 'orders', orderId));
  });

  await commitQueuedOps(ops, `orders/${orderId}`);
}
