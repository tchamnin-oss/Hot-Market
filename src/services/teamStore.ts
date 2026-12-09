import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_CATEGORIES, DEFAULT_ITEMS } from '../data/defaults';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  CartLine,
  Category,
  ColorTone,
  IngredientItem,
  OrderStatus,
  SavedOrderLine,
} from '../types';
import {
  LIMITS,
  PATTERNS,
  VALID_TONES,
  generateInviteCode,
  generateSafeId,
  getTodayIso,
  sanitizeInviteCode,
  sanitizeOrderQty,
  sanitizeQty,
  sanitizeText,
} from '../utils/validation';

function safeDocId(candidate: string, prefix: string): string {
  const trimmed = candidate.trim().slice(0, LIMITS.ID_MAX);
  return PATTERNS.ID.test(trimmed) ? trimmed : generateSafeId(prefix);
}

function safeDisplayName(raw: string): string {
  return sanitizeText(raw, LIMITS.DISPLAY_NAME_MAX) || 'สมาชิกทีม';
}

function safeTone(tone: ColorTone): ColorTone {
  return VALID_TONES.includes(tone) ? tone : 'slate';
}

function safeIsoDate(dateStr: string): string {
  return PATTERNS.ISO_DATE.test(dateStr) ? dateStr : getTodayIso();
}

export async function getUserActiveTeamId(uid: string): Promise<string> {
  const path = `userMeta/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userMeta', uid));
    if (!snap.exists()) return '';
    const data = snap.data();
    return typeof data.activeTeamId === 'string' ? data.activeTeamId : '';
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function checkTeamMembership(teamId: string, uid: string): Promise<boolean> {
  if (!teamId || !PATTERNS.ID.test(teamId)) return false;
  const path = `teams/${teamId}/members/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'teams', teamId, 'members', uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function clearUserActiveTeam(uid: string): Promise<void> {
  const path = `userMeta/${uid}`;
  try {
    const metaRef = doc(db, 'userMeta', uid);
    const snap = await getDoc(metaRef);
    if (!snap.exists()) return;
    await updateDoc(metaRef, {
      activeTeamId: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createKitchenTeam(params: {
  uid: string;
  teamName: string;
  displayName: string;
  importLocalData: boolean;
  localCategories: Category[];
  localItems: IngredientItem[];
  localCart: CartLine[];
  localOrderDate: string;
  localOrderNote: string;
}): Promise<{ teamId: string; inviteCode: string }> {
  const cleanTeamName = sanitizeText(params.teamName, LIMITS.TEAM_NAME_MAX) || 'ทีมครัวร้อน';
  const cleanDisplayName = safeDisplayName(params.displayName);
  const teamId = generateSafeId('team');

  // Pick a unique invite code
  let inviteCode = generateInviteCode(6);
  try {
    const existingInvite = await getDoc(doc(db, 'teamInvites', inviteCode));
    if (existingInvite.exists()) {
      inviteCode = generateInviteCode(8);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `teamInvites/${inviteCode}`);
  }

  const metaRef = doc(db, 'userMeta', params.uid);
  let metaExists = false;
  try {
    const metaSnap = await getDoc(metaRef);
    metaExists = metaSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userMeta/${params.uid}`);
  }

  const sourceCats =
    params.importLocalData && params.localCategories.length > 0
      ? params.localCategories
      : DEFAULT_CATEGORIES;
  const sourceItems =
    params.importLocalData && params.localItems.length > 0
      ? params.localItems
      : DEFAULT_ITEMS;

  const catIdMap = new Map<string, string>();
  const normalizedCats = sourceCats.slice(0, 100).map((c, idx) => {
    const nextId = safeDocId(c.id, 'cat');
    catIdMap.set(c.id, nextId);
    return {
      ...c,
      id: nextId,
      name: sanitizeText(c.name, LIMITS.CATEGORY_NAME_MAX) || 'หมวดหมู่',
      description: sanitizeText(c.description, LIMITS.CATEGORY_DESC_MAX),
      imageUrl: PATTERNS.IMAGE_URL.test(c.imageUrl) ? c.imageUrl : '',
      colorTone: safeTone(c.colorTone),
      sortOrder: Math.min(Math.max(Math.round(c.sortOrder ?? idx), 0), LIMITS.SORT_ORDER_CAT_MAX),
    };
  });

  const activeOrderDate = params.importLocalData
    ? safeIsoDate(params.localOrderDate)
    : getTodayIso();
  const activeOrderNote = params.importLocalData
    ? sanitizeText(params.localOrderNote, LIMITS.ORDER_NOTE_MAX)
    : '';

  // Batch 1: team + owner member + invite + userMeta + categories
  try {
    const batch1 = writeBatch(db);
    batch1.set(doc(db, 'teams', teamId), {
      ownerId: params.uid,
      name: cleanTeamName,
      inviteCode,
      activeOrderDate,
      activeOrderNote,
      updatedBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch1.set(doc(db, 'teams', teamId, 'members', params.uid), {
      userId: params.uid,
      displayName: cleanDisplayName,
      role: 'owner',
      joinedViaCode: inviteCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch1.set(doc(db, 'teamInvites', inviteCode), {
      teamId,
      teamName: cleanTeamName,
      inviteCode,
      ownerId: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (metaExists) {
      batch1.update(metaRef, {
        activeTeamId: teamId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch1.set(metaRef, {
        ownerId: params.uid,
        activeTeamId: teamId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const cat of normalizedCats) {
      batch1.set(doc(db, 'teams', teamId, 'categories', cat.id), {
        createdBy: params.uid,
        updatedBy: params.uid,
        name: cat.name,
        description: cat.description,
        imageUrl: cat.imageUrl,
        colorTone: cat.colorTone,
        sortOrder: cat.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch1.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `teams/${teamId}`);
  }

  // Batch 2+: items and optional cart lines
  const fallbackCatId = normalizedCats[0]?.id ?? '';
  if (fallbackCatId) {
    const validItems = sourceItems.slice(0, LIMITS.TOTAL_ITEMS_MAX);
    const CHUNK = 400;
    for (let i = 0; i < validItems.length; i += CHUNK) {
      const slice = validItems.slice(i, i + CHUNK);
      try {
        const itemBatch = writeBatch(db);
        slice.forEach((it, idx) => {
          const itemId = safeDocId(it.id, 'item');
          const mappedCatId = catIdMap.get(it.categoryId) ?? fallbackCatId;
          itemBatch.set(doc(db, 'teams', teamId, 'items', itemId), {
            createdBy: params.uid,
            updatedBy: params.uid,
            categoryId: mappedCatId,
            name: sanitizeText(it.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
            unit: sanitizeText(it.unit, LIMITS.UNIT_MAX) || 'กก.',
            defaultQty: sanitizeQty(it.defaultQty, 1),
            note: sanitizeText(it.note, LIMITS.ITEM_NOTE_MAX),
            sortOrder: Math.min(Math.max(Math.round(it.sortOrder ?? i + idx), 0), LIMITS.SORT_ORDER_ITEM_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await itemBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `teams/${teamId}/items`);
      }
    }

    if (params.importLocalData && params.localCart.length > 0) {
      const cartSlice = params.localCart.slice(0, LIMITS.TOTAL_ITEMS_MAX);
      try {
        const cartBatch = writeBatch(db);
        cartSlice.forEach((line) => {
          const itemId = safeDocId(line.itemId, 'item');
          const catId = catIdMap.get(line.categoryId) ?? fallbackCatId;
          cartBatch.set(doc(db, 'teams', teamId, 'cartLines', itemId), {
            createdBy: params.uid,
            updatedBy: params.uid,
            updatedByName: cleanDisplayName,
            itemId,
            itemName: sanitizeText(line.itemName, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
            categoryId: catId,
            categoryName: sanitizeText(line.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
            qty: sanitizeOrderQty(line.qty),
            unit: sanitizeText(line.unit, LIMITS.UNIT_MAX) || 'กก.',
            note: sanitizeText(line.note, LIMITS.ITEM_NOTE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await cartBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `teams/${teamId}/cartLines`);
      }
    }
  }

  return { teamId, inviteCode };
}

export async function joinTeamByInviteCode(params: {
  uid: string;
  displayName: string;
  rawCode: string;
}): Promise<{ teamId: string; teamName: string }> {
  const code = sanitizeInviteCode(params.rawCode);
  if (!PATTERNS.INVITE_CODE.test(code)) {
    throw new Error('INVALID_INVITE_CODE');
  }

  let inviteData: { teamId: string; teamName: string } | null = null;
  try {
    const inviteSnap = await getDoc(doc(db, 'teamInvites', code));
    if (inviteSnap.exists()) {
      const d = inviteSnap.data();
      if (typeof d.teamId === 'string') {
        inviteData = {
          teamId: d.teamId,
          teamName: typeof d.teamName === 'string' ? d.teamName : 'ทีมครัวร้อน',
        };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `teamInvites/${code}`);
  }

  if (!inviteData) {
    throw new Error('INVITE_NOT_FOUND');
  }

  const { teamId, teamName } = inviteData;
  const alreadyMember = await checkTeamMembership(teamId, params.uid);

  const metaRef = doc(db, 'userMeta', params.uid);
  let metaExists = false;
  try {
    const metaSnap = await getDoc(metaRef);
    metaExists = metaSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userMeta/${params.uid}`);
  }

  try {
    const batch = writeBatch(db);
    if (!alreadyMember) {
      batch.set(doc(db, 'teams', teamId, 'members', params.uid), {
        userId: params.uid,
        displayName: safeDisplayName(params.displayName),
        role: 'member',
        joinedViaCode: code,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (metaExists) {
      batch.update(metaRef, {
        activeTeamId: teamId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(metaRef, {
        ownerId: params.uid,
        activeTeamId: teamId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `teams/${teamId}/members/${params.uid}`);
  }

  return { teamId, teamName };
}

export async function leaveKitchenTeam(uid: string, teamId: string): Promise<void> {
  const path = `teams/${teamId}/members/${uid}`;
  try {
    const metaRef = doc(db, 'userMeta', uid);
    const metaSnap = await getDoc(metaRef);
    const batch = writeBatch(db);
    if (metaSnap.exists()) {
      batch.update(metaRef, {
        activeTeamId: '',
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(doc(db, 'teams', teamId, 'members', uid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function removeTeamMember(teamId: string, memberUid: string): Promise<void> {
  const path = `teams/${teamId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'members', memberUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function renameKitchenTeam(params: {
  teamId: string;
  inviteCode: string;
  uid: string;
  newName: string;
}): Promise<void> {
  const clean = sanitizeText(params.newName, LIMITS.TEAM_NAME_MAX);
  if (!clean) return;
  const path = `teams/${params.teamId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'teams', params.teamId), {
      name: clean,
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'teamInvites', params.inviteCode), {
      teamName: clean,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTeamDraftHeader(
  teamId: string,
  uid: string,
  fields: { activeOrderDate?: string; activeOrderNote?: string },
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  if (fields.activeOrderDate !== undefined) {
    payload.activeOrderDate = safeIsoDate(fields.activeOrderDate);
  }
  if (fields.activeOrderNote !== undefined) {
    payload.activeOrderNote = sanitizeText(fields.activeOrderNote, LIMITS.ORDER_NOTE_MAX);
  }
  const path = `teams/${teamId}`;
  try {
    await updateDoc(doc(db, 'teams', teamId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveTeamCategory(params: {
  teamId: string;
  uid: string;
  categoryId: string | null;
  sortOrder: number;
  data: {
    name: string;
    description: string;
    imageUrl: string;
    colorTone: ColorTone;
  };
}): Promise<void> {
  const cleanName = sanitizeText(params.data.name, LIMITS.CATEGORY_NAME_MAX) || 'หมวดหมู่';
  const cleanDesc = sanitizeText(params.data.description, LIMITS.CATEGORY_DESC_MAX);
  const cleanImg = PATTERNS.IMAGE_URL.test(params.data.imageUrl) ? params.data.imageUrl : '';
  const cleanTone = safeTone(params.data.colorTone);

  if (params.categoryId) {
    const path = `teams/${params.teamId}/categories/${params.categoryId}`;
    try {
      await updateDoc(doc(db, 'teams', params.teamId, 'categories', params.categoryId), {
        name: cleanName,
        description: cleanDesc,
        imageUrl: cleanImg,
        colorTone: cleanTone,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    const newId = generateSafeId('cat');
    const path = `teams/${params.teamId}/categories/${newId}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'categories', newId), {
        createdBy: params.uid,
        updatedBy: params.uid,
        name: cleanName,
        description: cleanDesc,
        imageUrl: cleanImg,
        colorTone: cleanTone,
        sortOrder: Math.min(Math.max(Math.round(params.sortOrder), 0), LIMITS.SORT_ORDER_CAT_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function deleteTeamCategory(params: {
  teamId: string;
  uid: string;
  catId: string;
  moveItemsToCatId: string | null;
  affectedItemIds: string[];
  affectedCartIds: string[];
  targetCatName: string;
}): Promise<void> {
  const path = `teams/${params.teamId}/categories/${params.catId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'teams', params.teamId, 'categories', params.catId));

    for (const itemId of params.affectedItemIds) {
      const ref = doc(db, 'teams', params.teamId, 'items', itemId);
      if (params.moveItemsToCatId) {
        batch.update(ref, {
          categoryId: params.moveItemsToCatId,
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(ref);
      }
    }

    for (const cartItemId of params.affectedCartIds) {
      const ref = doc(db, 'teams', params.teamId, 'cartLines', cartItemId);
      if (params.moveItemsToCatId) {
        batch.update(ref, {
          categoryId: params.moveItemsToCatId,
          categoryName: sanitizeText(params.targetCatName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.delete(ref);
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTeamItem(params: {
  teamId: string;
  uid: string;
  itemId: string | null;
  sortOrder: number;
  inCart: boolean;
  targetCatName: string;
  data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  };
}): Promise<void> {
  const cleanName = sanitizeText(params.data.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ';
  const cleanUnit = sanitizeText(params.data.unit, LIMITS.UNIT_MAX) || 'กก.';
  const cleanNote = sanitizeText(params.data.note, LIMITS.ITEM_NOTE_MAX);
  const cleanDefaultQty = sanitizeQty(params.data.defaultQty, 1);

  if (params.itemId) {
    const path = `teams/${params.teamId}/items/${params.itemId}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'teams', params.teamId, 'items', params.itemId), {
        categoryId: params.data.categoryId,
        name: cleanName,
        unit: cleanUnit,
        defaultQty: cleanDefaultQty,
        note: cleanNote,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
      if (params.inCart) {
        batch.update(doc(db, 'teams', params.teamId, 'cartLines', params.itemId), {
          itemName: cleanName,
          categoryId: params.data.categoryId,
          categoryName: sanitizeText(params.targetCatName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
          unit: cleanUnit,
          updatedBy: params.uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  } else {
    const newId = generateSafeId('item');
    const path = `teams/${params.teamId}/items/${newId}`;
    try {
      await setDoc(doc(db, 'teams', params.teamId, 'items', newId), {
        createdBy: params.uid,
        updatedBy: params.uid,
        categoryId: params.data.categoryId,
        name: cleanName,
        unit: cleanUnit,
        defaultQty: cleanDefaultQty,
        note: cleanNote,
        sortOrder: Math.min(Math.max(Math.round(params.sortOrder), 0), LIMITS.SORT_ORDER_ITEM_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function deleteTeamItem(params: {
  teamId: string;
  itemId: string;
  inCart: boolean;
}): Promise<void> {
  const path = `teams/${params.teamId}/items/${params.itemId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'teams', params.teamId, 'items', params.itemId));
    if (params.inCart) {
      batch.delete(doc(db, 'teams', params.teamId, 'cartLines', params.itemId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertTeamCartLine(params: {
  teamId: string;
  uid: string;
  displayName: string;
  item: IngredientItem;
  catName: string;
  nextQty: number;
  existingLine?: CartLine;
}): Promise<void> {
  const safeQty = sanitizeOrderQty(params.nextQty);
  const path = `teams/${params.teamId}/cartLines/${params.item.id}`;
  const ref = doc(db, 'teams', params.teamId, 'cartLines', params.item.id);
  const cleanUser = safeDisplayName(params.displayName);

  try {
    if (params.existingLine) {
      await updateDoc(ref, {
        itemName: sanitizeText(params.item.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
        categoryId: params.item.categoryId,
        categoryName: sanitizeText(params.catName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
        qty: safeQty,
        unit: sanitizeText(params.item.unit, LIMITS.UNIT_MAX) || 'กก.',
        updatedBy: params.uid,
        updatedByName: cleanUser,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        createdBy: params.uid,
        updatedBy: params.uid,
        updatedByName: cleanUser,
        itemId: params.item.id,
        itemName: sanitizeText(params.item.name, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
        categoryId: params.item.categoryId,
        categoryName: sanitizeText(params.catName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
        qty: safeQty,
        unit: sanitizeText(params.item.unit, LIMITS.UNIT_MAX) || 'กก.',
        note: sanitizeText(params.item.note, LIMITS.ITEM_NOTE_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateTeamCartLineFields(params: {
  teamId: string;
  uid: string;
  displayName: string;
  itemId: string;
  qty?: number;
  note?: string;
}): Promise<void> {
  const path = `teams/${params.teamId}/cartLines/${params.itemId}`;
  const payload: Record<string, unknown> = {
    updatedBy: params.uid,
    updatedByName: safeDisplayName(params.displayName),
    updatedAt: serverTimestamp(),
  };
  if (params.qty !== undefined) {
    payload.qty = sanitizeOrderQty(params.qty);
  }
  if (params.note !== undefined) {
    payload.note = sanitizeText(params.note, LIMITS.ITEM_NOTE_MAX);
  }
  try {
    await updateDoc(doc(db, 'teams', params.teamId, 'cartLines', params.itemId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeTeamCartLine(teamId: string, itemId: string): Promise<void> {
  const path = `teams/${teamId}/cartLines/${itemId}`;
  try {
    await deleteDoc(doc(db, 'teams', teamId, 'cartLines', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearTeamCart(
  teamId: string,
  uid: string,
  cartItemIds: string[],
): Promise<void> {
  const path = `teams/${teamId}/cartLines`;
  try {
    const batch = writeBatch(db);
    for (const id of cartItemIds) {
      batch.delete(doc(db, 'teams', teamId, 'cartLines', id));
    }
    batch.update(doc(db, 'teams', teamId), {
      activeOrderNote: '',
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTeamOrder(params: {
  teamId: string;
  uid: string;
  orderDate: string;
  title: string;
  note: string;
  lines: CartLine[];
}): Promise<void> {
  const orderId = generateSafeId('ord');
  const boundedLines = params.lines.slice(0, 220);
  const path = `teams/${params.teamId}/orders/${orderId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'teams', params.teamId, 'orders', orderId), {
      createdBy: params.uid,
      updatedBy: params.uid,
      orderDate: safeIsoDate(params.orderDate),
      title: sanitizeText(params.title, LIMITS.ORDER_TITLE_MAX) || 'ใบสั่งตลาด',
      status: 'ordered',
      note: sanitizeText(params.note, LIMITS.ORDER_NOTE_MAX),
      totalItems: boundedLines.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const l of boundedLines) {
      const lineId = generateSafeId('ln');
      batch.set(doc(db, 'teams', params.teamId, 'orders', orderId, 'lines', lineId), {
        createdBy: params.uid,
        updatedBy: params.uid,
        itemId: safeDocId(l.itemId, 'item'),
        itemName: sanitizeText(l.itemName, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
        categoryId: safeDocId(l.categoryId, 'cat'),
        categoryName: sanitizeText(l.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
        qty: sanitizeOrderQty(l.qty),
        unit: sanitizeText(l.unit, LIMITS.UNIT_MAX) || 'กก.',
        note: sanitizeText(l.note, LIMITS.ITEM_NOTE_MAX),
        checked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.delete(doc(db, 'teams', params.teamId, 'cartLines', l.itemId));
    }

    batch.update(doc(db, 'teams', params.teamId), {
      activeOrderNote: '',
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchTeamOrderLines(
  teamId: string,
  orderId: string,
): Promise<SavedOrderLine[]> {
  const path = `teams/${teamId}/orders/${orderId}/lines`;
  try {
    const q = query(
      collection(db, 'teams', teamId, 'orders', orderId, 'lines'),
      orderBy('createdAt', 'asc'),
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
        unit: String(data.unit ?? 'กก.'),
        note: String(data.note ?? ''),
        checked: Boolean(data.checked),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleTeamOrderLineChecked(params: {
  teamId: string;
  uid: string;
  orderId: string;
  lineId: string;
  checked: boolean;
}): Promise<void> {
  const path = `teams/${params.teamId}/orders/${params.orderId}/lines/${params.lineId}`;
  try {
    await updateDoc(
      doc(db, 'teams', params.teamId, 'orders', params.orderId, 'lines', params.lineId),
      {
        checked: params.checked,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function changeTeamOrderStatus(params: {
  teamId: string;
  uid: string;
  orderId: string;
  status: OrderStatus;
}): Promise<void> {
  const path = `teams/${params.teamId}/orders/${params.orderId}`;
  try {
    await updateDoc(doc(db, 'teams', params.teamId, 'orders', params.orderId), {
      status: params.status,
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function repeatTeamOrderToCart(params: {
  teamId: string;
  uid: string;
  displayName: string;
  lines: SavedOrderLine[];
  orderNote: string;
}): Promise<void> {
  const path = `teams/${params.teamId}/cartLines`;
  const cleanUser = safeDisplayName(params.displayName);
  try {
    const batch = writeBatch(db);
    for (const l of params.lines.slice(0, 350)) {
      const itemId = safeDocId(l.itemId, 'item');
      batch.set(doc(db, 'teams', params.teamId, 'cartLines', itemId), {
        createdBy: params.uid,
        updatedBy: params.uid,
        updatedByName: cleanUser,
        itemId,
        itemName: sanitizeText(l.itemName, LIMITS.ITEM_NAME_MAX) || 'วัตถุดิบ',
        categoryId: safeDocId(l.categoryId, 'cat'),
        categoryName: sanitizeText(l.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'อื่นๆ',
        qty: sanitizeOrderQty(l.qty),
        unit: sanitizeText(l.unit, LIMITS.UNIT_MAX) || 'กก.',
        note: sanitizeText(l.note, LIMITS.ITEM_NOTE_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'teams', params.teamId), {
      activeOrderDate: getTodayIso(),
      activeOrderNote: sanitizeText(params.orderNote, LIMITS.ORDER_NOTE_MAX),
      updatedBy: params.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteTeamOrder(teamId: string, orderId: string): Promise<void> {
  const path = `teams/${teamId}/orders/${orderId}`;
  try {
    const linesSnap = await getDocs(
      query(collection(db, 'teams', teamId, 'orders', orderId, 'lines'), limit(LIMITS.TOTAL_ITEMS_MAX)),
    );
    const batch = writeBatch(db);
    linesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'teams', teamId, 'orders', orderId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
