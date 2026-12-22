import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ShoppingBasket } from 'lucide-react';
import {
  ALL_YOU_CAN_EAT_CATEGORY,
  ALL_YOU_CAN_EAT_DEFAULT_ITEMS,
  DAIRY_PRODUCT_CATEGORY,
  DAIRY_PRODUCT_DEFAULT_ITEMS,
  DEFAULT_CATEGORIES,
  DEFAULT_ITEMS,
  SEAFOOD_CATEGORY,
  SEAFOOD_DEFAULT_ITEMS,
} from './data/defaults';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  WORKSPACE_ID,
  changeFirebaseOrderStatus,
  clearFirebaseCart,
  deleteFirebaseCategory,
  deleteFirebaseItem,
  deleteFirebaseOrder,
  ensureWorkspaceSeeded,
  fetchFirebaseOrderLines,
  removeFirebaseCartLine,
  repeatFirebaseOrderToCart,
  saveFirebaseCategory,
  saveFirebaseItem,
  saveFirebaseOrder,
  timestampToMs,
  toggleFirebaseOrderLineChecked,
  updateFirebaseCartLineFields,
  updateFirebaseDraftHeader,
  updateFirebaseOrderLine,
  upsertFirebaseCartLine,
} from './services/firebaseStore';
import type {
  AppTab,
  CartLine,
  Category,
  ColorTone,
  IngredientItem,
  OrderStatus,
  SavedOrder,
  SavedOrderLine,
} from './types';
import {
  LIMITS,
  buildLineOrderMessage,
  formatThaiDate,
  getTodayIso,
  sanitizeOrderQty,
  sanitizeText,
} from './utils/validation';
import { exportOrderAsImage } from './utils/exportOrderImage';
import { exportOrderAsPdf } from './utils/exportOrderPdf';
import { TopBar } from './components/TopBar';
import { OrderView } from './components/OrderView';
import { OrderPanel } from './components/OrderPanel';
import { HistoryView } from './components/HistoryView';
import { CategoryModal } from './components/CategoryModal';
import { ItemModal } from './components/ItemModal';
import { PrintSheet } from './components/PrintSheet';

const LS_KEYS = {
  CATEGORIES: 'krua_order_categories_v1',
  ITEMS: 'krua_order_items_v1',
  CART: 'krua_order_cart_v1',
  ORDERS: 'krua_order_history_v1',
  DATE: 'krua_order_date_v1',
  NOTE: 'krua_order_note_v1',
  MIGRATED_SEAFOOD: 'krua_order_migrated_seafood_v1',
  MIGRATED_ARAB: 'krua_order_migrated_arab_v1',
  MIGRATED_DAIRY_AYCE: 'krua_order_migrated_dairy_ayce_v1',
};

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  // Navigation & view state
  const [activeTab, setActiveTab] = useState<AppTab>('order');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Initial local seed snapshot (also displayed briefly while Firebase connects)
  const [seedFallback] = useState(() => {
    let cats = loadLocal<Category[]>(LS_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
    let its = loadLocal<IngredientItem[]>(LS_KEYS.ITEMS, DEFAULT_ITEMS);
    let crt = loadLocal<Record<string, CartLine>>(LS_KEYS.CART, {});
    const ords = loadLocal<SavedOrder[]>(LS_KEYS.ORDERS, []);
    const dt = loadLocal<string>(LS_KEYS.DATE, getTodayIso());
    const nt = loadLocal<string>(LS_KEYS.NOTE, '');

    try {
      if (
        !localStorage.getItem(LS_KEYS.MIGRATED_SEAFOOD) &&
        !cats.some(
          (c) => c.id === SEAFOOD_CATEGORY.id || c.name.trim().toLowerCase() === 'seafood',
        )
      ) {
        const next = [...cats];
        const meatIdx = next.findIndex((c) => c.id === 'cat_meat' || c.name === 'เนื้อสัตว์');
        const insertAt = meatIdx >= 0 ? meatIdx + 1 : next.length;
        next.splice(insertAt, 0, SEAFOOD_CATEGORY);
        cats = next.map((c, i) => ({ ...c, sortOrder: i }));
        if (!its.some((it) => it.categoryId === SEAFOOD_CATEGORY.id)) {
          its = [...its, ...SEAFOOD_DEFAULT_ITEMS];
        }
      }
      if (!localStorage.getItem(LS_KEYS.MIGRATED_ARAB)) {
        cats = cats.map((c) =>
          c.name.trim().toLowerCase() === 'arub' ? { ...c, name: 'Arab' } : c,
        );
        const nextCart: Record<string, CartLine> = {};
        for (const [k, v] of Object.entries(crt)) {
          nextCart[k] =
            v.categoryName.trim().toLowerCase() === 'arub'
              ? { ...v, categoryName: 'Arab' }
              : v;
        }
        crt = nextCart;
      }
      if (!localStorage.getItem(LS_KEYS.MIGRATED_DAIRY_AYCE)) {
        const toInsert: Category[] = [];
        if (
          !cats.some(
            (c) =>
              c.id === DAIRY_PRODUCT_CATEGORY.id ||
              c.name.trim().toLowerCase() === 'dairy product',
          )
        ) {
          toInsert.push(DAIRY_PRODUCT_CATEGORY);
        }
        if (
          !cats.some(
            (c) =>
              c.id === ALL_YOU_CAN_EAT_CATEGORY.id ||
              c.name.trim().toLowerCase() === 'all you can eat',
          )
        ) {
          toInsert.push(ALL_YOU_CAN_EAT_CATEGORY);
        }
        if (toInsert.length > 0) {
          const next = [...cats];
          const othersIdx = next.findIndex(
            (c) => c.id === 'cat_others' || c.name.trim() === 'อื่นๆ',
          );
          const insertAt = othersIdx >= 0 ? othersIdx : next.length;
          next.splice(insertAt, 0, ...toInsert);
          cats = next.map((c, i) => ({ ...c, sortOrder: i }));
        }
        const additions: IngredientItem[] = [];
        if (!its.some((it) => it.categoryId === DAIRY_PRODUCT_CATEGORY.id)) {
          additions.push(...DAIRY_PRODUCT_DEFAULT_ITEMS);
        }
        if (!its.some((it) => it.categoryId === ALL_YOU_CAN_EAT_CATEGORY.id)) {
          additions.push(...ALL_YOU_CAN_EAT_DEFAULT_ITEMS);
        }
        if (additions.length > 0) {
          its = [...its, ...additions];
        }
      }
    } catch {
      // ignore
    }

    return {
      categories: cats,
      items: its,
      cart: crt,
      orders: ords,
      orderDate: dt,
      orderNote: nt,
    };
  });

  // Firebase synced state (no login required)
  const [workspaceSeeded, setWorkspaceSeeded] = useState(false);
  const [fbReadyFlags, setFbReadyFlags] = useState({
    meta: false,
    cats: false,
    items: false,
    cart: false,
    orders: false,
  });
  const [fbCategories, setFbCategories] = useState<Category[]>(seedFallback.categories);
  const [fbItems, setFbItems] = useState<IngredientItem[]>(seedFallback.items);
  const [fbCart, setFbCart] = useState<Record<string, CartLine>>(seedFallback.cart);
  const [fbOrders, setFbOrders] = useState<SavedOrder[]>(seedFallback.orders);
  const [fbOrderDate, setFbOrderDate] = useState<string>(seedFallback.orderDate);
  const [fbOrderNote, setFbOrderNote] = useState<string>(seedFallback.orderNote);
  const [loadedOrderLines, setLoadedOrderLines] = useState<Record<string, SavedOrderLine[]>>({});
  const [loadingLinesFor, setLoadingLinesFor] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Optimistic / debounced draft overrides while typing
  const [draftOrderNote, setDraftOrderNote] = useState<string | null>(null);
  const [draftLineNotes, setDraftLineNotes] = useState<Record<string, string>>({});
  const [draftLineQtys, setDraftLineQtys] = useState<Record<string, number>>({});
  const orderNoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lineNoteTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lineQtyTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const autoFetchedOrderIdsRef = useRef<Set<string>>(new Set());

  // UI operation flags
  const [copied, setCopied] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Modals
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IngredientItem | null>(null);
  const [itemDefaultCatId, setItemDefaultCatId] = useState<string | undefined>(undefined);

  // Print payload
  const [printPayload, setPrintPayload] = useState<{
    title: string;
    orderDate: string;
    orderNote: string;
    lines: CartLine[];
  } | null>(null);

  const clearPendingDraftTimers = useCallback(() => {
    if (orderNoteTimerRef.current) {
      clearTimeout(orderNoteTimerRef.current);
      orderNoteTimerRef.current = null;
    }
    for (const key of Object.keys(lineNoteTimersRef.current)) {
      clearTimeout(lineNoteTimersRef.current[key]);
      delete lineNoteTimersRef.current[key];
    }
    for (const key of Object.keys(lineQtyTimersRef.current)) {
      clearTimeout(lineQtyTimersRef.current[key]);
      delete lineQtyTimersRef.current[key];
    }
    setDraftOrderNote(null);
    setDraftLineNotes({});
    setDraftLineQtys({});
  }, []);

  // Seed Firestore workspace on startup if not yet initialized
  useEffect(() => {
    let cancelled = false;
    ensureWorkspaceSeeded(seedFallback)
      .then(() => {
        if (!cancelled) {
          setWorkspaceSeeded(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [seedFallback]);

  // Attach real-time Firestore listeners once workspace is ready
  useEffect(() => {
    if (!workspaceSeeded) return;

    const unsubMeta = onSnapshot(
      doc(db, 'workspaceMeta', WORKSPACE_ID),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.activeOrderDate === 'string') {
            setFbOrderDate(data.activeOrderDate);
          }
          if (typeof data.activeOrderNote === 'string') {
            setFbOrderNote(data.activeOrderNote);
            if (!orderNoteTimerRef.current) {
              setDraftOrderNote(null);
            }
          }
        }
        setFbReadyFlags((prev) => ({ ...prev, meta: true }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `workspaceMeta/${WORKSPACE_ID}`);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    const unsubCats = onSnapshot(
      query(
        collection(db, 'categories'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100),
      ),
      (snap) => {
        const list: Category[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name ?? ''),
              description: String(data.description ?? ''),
              imageUrl: String(data.imageUrl ?? ''),
              colorTone: (data.colorTone ?? 'slate') as ColorTone,
              sortOrder: Number(data.sortOrder ?? 0),
            };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setFbCategories(list);
        setFbReadyFlags((prev) => ({ ...prev, cats: true }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'categories');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    const unsubItems = onSnapshot(
      query(collection(db, 'items'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
      (snap) => {
        const list: IngredientItem[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              categoryId: String(data.categoryId ?? ''),
              name: String(data.name ?? ''),
              unit: String(data.unit ?? 'กก.'),
              defaultQty: Number(data.defaultQty ?? 1),
              note: String(data.note ?? ''),
              sortOrder: Number(data.sortOrder ?? 0),
            };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setFbItems(list);
        setFbReadyFlags((prev) => ({ ...prev, items: true }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'items');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    const unsubCart = onSnapshot(
      query(
        collection(db, 'workspaceMeta', WORKSPACE_ID, 'cartLines'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(LIMITS.TOTAL_ITEMS_MAX),
      ),
      (snap) => {
        const next: Record<string, CartLine> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          const itemId = String(data.itemId ?? d.id);
          next[itemId] = {
            itemId,
            itemName: String(data.itemName ?? ''),
            categoryId: String(data.categoryId ?? ''),
            categoryName: String(data.categoryName ?? ''),
            qty: Number(data.qty ?? 0),
            unit: String(data.unit ?? ''),
            note: String(data.note ?? ''),
          };
        });
        setFbCart(next);
        setFbReadyFlags((prev) => ({ ...prev, cart: true }));
      },
      (err) => {
        try {
          handleFirestoreError(
            err,
            OperationType.LIST,
            `workspaceMeta/${WORKSPACE_ID}/cartLines`,
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
      (snap) => {
        const list: SavedOrder[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              orderDate: String(data.orderDate ?? ''),
              title: String(data.title ?? ''),
              status: (data.status ?? 'ordered') as OrderStatus,
              note: String(data.note ?? ''),
              totalItems: Number(data.totalItems ?? 0),
              createdAtMs: timestampToMs(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setFbOrders(list);
        setFbReadyFlags((prev) => ({ ...prev, orders: true }));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    return () => {
      unsubMeta();
      unsubCats();
      unsubItems();
      unsubCart();
      unsubOrders();
    };
  }, [workspaceSeeded]);

  const isFirebaseReady = Boolean(
    workspaceSeeded &&
      fbReadyFlags.meta &&
      fbReadyFlags.cats &&
      fbReadyFlags.items &&
      fbReadyFlags.cart &&
      fbReadyFlags.orders,
  );

  const categories = fbCategories;
  const items = fbItems;
  const orderDate = fbOrderDate;
  const orderNote = draftOrderNote !== null ? draftOrderNote : fbOrderNote;

  const cart = useMemo(() => {
    const merged: Record<string, CartLine> = {};
    for (const [id, line] of Object.entries(fbCart)) {
      merged[id] = {
        ...line,
        qty: draftLineQtys[id] !== undefined ? draftLineQtys[id] : line.qty,
        note: draftLineNotes[id] !== undefined ? draftLineNotes[id] : line.note,
      };
    }
    return merged;
  }, [fbCart, draftLineQtys, draftLineNotes]);

  const orders = useMemo(() => {
    return fbOrders.map((o) =>
      loadedOrderLines[o.id] ? { ...o, lines: loadedOrderLines[o.id] } : o,
    );
  }, [fbOrders, loadedOrderLines]);

  const cartLines = useMemo(() => Object.values(cart), [cart]);

  // Keep selectedCategoryId valid if a category is deleted
  useEffect(() => {
    if (selectedCategoryId && !categories.some((c) => c.id === selectedCategoryId)) {
      setSelectedCategoryId('');
    }
  }, [categories, selectedCategoryId]);

  const handleLoadOrderLines = useCallback(
    async (orderId: string) => {
      if (!isFirebaseReady) return;
      setLoadingLinesFor(orderId);
      try {
        const lines = await fetchFirebaseOrderLines(orderId);
        setLoadedOrderLines((prev) => ({ ...prev, [orderId]: lines }));
      } catch {
        showToast('ไม่สามารถโหลดรายการสินค้าในใบสั่งนี้ได้');
      } finally {
        setLoadingLinesFor((prev) => (prev === orderId ? null : prev));
      }
    },
    [isFirebaseReady, showToast],
  );

  // Real-time listener for currently expanded History order lines
  useEffect(() => {
    if (!isFirebaseReady || activeTab !== 'history' || !expandedOrderId) return;
    if (!fbOrders.some((o) => o.id === expandedOrderId)) return;

    const unsubLines = onSnapshot(
      query(
        collection(db, 'orders', expandedOrderId, 'lines'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(LIMITS.TOTAL_ITEMS_MAX),
      ),
      (snap) => {
        const lines: SavedOrderLine[] = snap.docs.map((d) => {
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
        setLoadedOrderLines((prev) => ({ ...prev, [expandedOrderId]: lines }));
        setLoadingLinesFor((prev) => (prev === expandedOrderId ? null : prev));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `orders/${expandedOrderId}/lines`);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      },
    );

    return () => unsubLines();
  }, [isFirebaseReady, activeTab, expandedOrderId, fbOrders]);

  // Auto-load lines for the first expanded order when entering History tab
  useEffect(() => {
    if (!isFirebaseReady || activeTab !== 'history' || orders.length === 0) return;
    const first = orders[0];
    if (!first.lines && !autoFetchedOrderIdsRef.current.has(first.id)) {
      autoFetchedOrderIdsRef.current.add(first.id);
      void handleLoadOrderLines(first.id);
    }
  }, [isFirebaseReady, activeTab, orders, handleLoadOrderLines]);

  function ensureReadyOrWarn(): boolean {
    if (!isFirebaseReady) {
      showToast('กำลังเชื่อมต่อ Firebase กรุณารอสักครู่');
      return false;
    }
    return true;
  }

  // Date & Note handlers
  function handleChangeOrderDate(nextDate: string) {
    if (!ensureReadyOrWarn()) return;
    setFbOrderDate(nextDate);
    void updateFirebaseDraftHeader({ activeOrderDate: nextDate }).catch(() => {
      showToast('ไม่สามารถอัปเดตวันที่ได้');
    });
  }

  function handleChangeOrderNote(nextNote: string) {
    if (!ensureReadyOrWarn()) return;
    const trimmed = nextNote.slice(0, LIMITS.ORDER_NOTE_MAX);
    setDraftOrderNote(trimmed);
    if (orderNoteTimerRef.current) {
      clearTimeout(orderNoteTimerRef.current);
    }
    orderNoteTimerRef.current = setTimeout(() => {
      orderNoteTimerRef.current = null;
      void updateFirebaseDraftHeader({ activeOrderNote: trimmed }).catch(() => {
        showToast('ไม่สามารถบันทึกหมายเหตุได้');
      });
    }, 650);
  }

  // Category CRUD
  async function handleSaveCategory(data: {
    name: string;
    description: string;
    imageUrl: string;
    colorTone: ColorTone;
  }) {
    if (!ensureReadyOrWarn()) return;
    const nextSort =
      categories.length > 0
        ? Math.min(
            Math.max(...categories.map((c) => c.sortOrder)) + 1,
            LIMITS.SORT_ORDER_CAT_MAX,
          )
        : 0;
    const affectedCartLineIds = editingCategory
      ? Object.values(cart)
          .filter((cl) => cl.categoryId === editingCategory.id)
          .map((cl) => cl.itemId)
      : [];
    await saveFirebaseCategory(data, editingCategory, nextSort, affectedCartLineIds);
    showToast(
      editingCategory
        ? `บันทึกหมวดหมู่ "${data.name}" แล้ว`
        : `เพิ่มหมวดหมู่ "${data.name}" แล้ว`,
    );
  }

  async function handleDeleteCategory(catId: string, moveItemsToCatId: string | null) {
    if (!ensureReadyOrWarn()) return;
    const targetCatName =
      categories.find((c) => c.id === moveItemsToCatId)?.name ?? 'อื่นๆ';
    const affectedItems = items.filter((it) => it.categoryId === catId);
    const affectedCartLineIds = Object.values(cart)
      .filter((cl) => cl.categoryId === catId)
      .map((cl) => cl.itemId);
    await deleteFirebaseCategory(
      catId,
      moveItemsToCatId,
      targetCatName,
      affectedItems,
      affectedCartLineIds,
    );
    showToast('ลบหมวดหมู่เรียบร้อยแล้ว');
  }

  // Item CRUD
  async function handleSaveItem(data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  }) {
    if (!ensureReadyOrWarn()) return;
    const targetCatName =
      categories.find((c) => c.id === data.categoryId)?.name ?? 'อื่นๆ';
    const catItems = items.filter((it) => it.categoryId === data.categoryId);
    const nextSort =
      catItems.length > 0
        ? Math.min(
            Math.max(...catItems.map((it) => it.sortOrder)) + 1,
            LIMITS.SORT_ORDER_ITEM_MAX,
          )
        : 0;
    const hasCartLine = Boolean(editingItem && cart[editingItem.id]);
    await saveFirebaseItem(data, editingItem, nextSort, targetCatName, hasCartLine);
    showToast(
      editingItem ? `บันทึก "${data.name}" แล้ว` : `เพิ่ม "${data.name}" เรียบร้อยแล้ว`,
    );
  }

  async function handleQuickAddItem(data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  }) {
    if (!ensureReadyOrWarn()) return;
    const catItems = items.filter((it) => it.categoryId === data.categoryId);
    const nextSort =
      catItems.length > 0
        ? Math.min(
            Math.max(...catItems.map((it) => it.sortOrder)) + 1,
            LIMITS.SORT_ORDER_ITEM_MAX,
          )
        : 0;
    const targetCatName =
      categories.find((c) => c.id === data.categoryId)?.name ?? 'อื่นๆ';
    await saveFirebaseItem(data, null, nextSort, targetCatName, false);
    showToast(`เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
  }

  async function handleDeleteItem(itemId: string) {
    if (!ensureReadyOrWarn()) return;
    await deleteFirebaseItem(itemId, Boolean(cart[itemId]));
    showToast('ลบรายการสินค้าแล้ว');
  }

  // Cart handlers
  function handleSetItemQty(item: IngredientItem, nextQty: number) {
    if (!ensureReadyOrWarn()) return;
    const safeQty = sanitizeOrderQty(nextQty);
    const catName =
      categories.find((c) => c.id === item.categoryId)?.name ?? 'อื่นๆ';
    const existing = cart[item.id];
    const nextLine: CartLine = {
      itemId: item.id,
      itemName: item.name,
      categoryId: item.categoryId,
      categoryName: catName,
      qty: safeQty,
      unit: item.unit,
      note: existing ? existing.note : item.note || '',
    };

    if (lineQtyTimersRef.current[item.id]) {
      clearTimeout(lineQtyTimersRef.current[item.id]);
      delete lineQtyTimersRef.current[item.id];
    }
    setDraftLineQtys((prev) => ({ ...prev, [item.id]: safeQty }));
    void upsertFirebaseCartLine(nextLine)
      .then(() => {
        setDraftLineQtys((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      })
      .catch(() => {
        showToast('ไม่สามารถบันทึกจำนวนรายการได้');
      });
  }

  function handleUpdateCartQty(itemId: string, nextQty: number) {
    if (!ensureReadyOrWarn()) return;
    const safeQty = sanitizeOrderQty(nextQty);
    setDraftLineQtys((prev) => ({ ...prev, [itemId]: safeQty }));
    if (lineQtyTimersRef.current[itemId]) {
      clearTimeout(lineQtyTimersRef.current[itemId]);
    }
    lineQtyTimersRef.current[itemId] = setTimeout(() => {
      delete lineQtyTimersRef.current[itemId];
      void updateFirebaseCartLineFields(itemId, { qty: safeQty })
        .then(() => {
          setDraftLineQtys((prev) => {
            const copy = { ...prev };
            delete copy[itemId];
            return copy;
          });
        })
        .catch(() => {
          showToast('ไม่สามารถอัปเดตจำนวนรายการได้');
        });
    }, 350);
  }

  function handleUpdateCartLineNote(itemId: string, note: string) {
    if (!ensureReadyOrWarn()) return;
    const trimmed = note.slice(0, LIMITS.ITEM_NOTE_MAX);
    setDraftLineNotes((prev) => ({ ...prev, [itemId]: trimmed }));
    if (lineNoteTimersRef.current[itemId]) {
      clearTimeout(lineNoteTimersRef.current[itemId]);
    }
    lineNoteTimersRef.current[itemId] = setTimeout(() => {
      delete lineNoteTimersRef.current[itemId];
      void updateFirebaseCartLineFields(itemId, { note: trimmed })
        .then(() => {
          setDraftLineNotes((prev) => {
            const copy = { ...prev };
            delete copy[itemId];
            return copy;
          });
        })
        .catch(() => {
          showToast('ไม่สามารถบันทึกหมายเหตุรายการได้');
        });
    }, 650);
  }

  function handleRemoveCartLine(itemId: string) {
    if (!ensureReadyOrWarn()) return;
    if (lineQtyTimersRef.current[itemId]) {
      clearTimeout(lineQtyTimersRef.current[itemId]);
      delete lineQtyTimersRef.current[itemId];
    }
    if (lineNoteTimersRef.current[itemId]) {
      clearTimeout(lineNoteTimersRef.current[itemId]);
      delete lineNoteTimersRef.current[itemId];
    }
    void removeFirebaseCartLine(itemId).catch(() => {
      showToast('ไม่สามารถลบรายการออกจากใบสั่งได้');
    });
  }

  function handleClearCart() {
    if (!ensureReadyOrWarn()) return;
    clearPendingDraftTimers();
    void clearFirebaseCart(Object.keys(fbCart))
      .then(() => {
        showToast('ล้างใบสั่งตลาดแล้ว');
      })
      .catch(() => {
        showToast('ไม่สามารถล้างใบสั่งตลาดได้');
      });
  }

  // Copy & Print
  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    }
  }

  async function handleCopyCurrentOrder() {
    if (cartLines.length === 0) return;
    const text = buildLineOrderMessage({
      orderDate,
      title: 'ใบสั่งตลาด Market-Hot',
      orderNote,
      lines: cartLines,
      categories,
    });
    await copyText(text);
    setCopied(true);
    showToast('คัดลอกข้อความใบสั่งตลาดแล้ว พร้อมวางส่งใน LINE');
    setTimeout(() => setCopied(false), 2200);
  }

  function triggerPrint(payload: {
    title: string;
    orderDate: string;
    orderNote: string;
    lines: CartLine[];
  }) {
    setPrintPayload(payload);
    setTimeout(() => {
      window.print();
    }, 80);
  }

  async function handleExportImage(payload: {
    title: string;
    orderDate: string;
    orderNote: string;
    lines: (CartLine & { checked?: boolean })[];
  }) {
    if (payload.lines.length === 0 || exportingImage) return;
    setExportingImage(true);
    try {
      await exportOrderAsImage({
        ...payload,
        categories,
      });
      showToast('บันทึกรูปภาพใบสั่งตลาด (PNG) เรียบร้อยแล้ว');
    } catch {
      showToast('ไม่สามารถสร้างรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExportingImage(false);
    }
  }

  async function handleExportPdf(payload: {
    title: string;
    orderDate: string;
    orderNote: string;
    lines: (CartLine & { checked?: boolean })[];
  }) {
    if (payload.lines.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportOrderAsPdf({
        ...payload,
        categories,
      });
      showToast('บันทึกไฟล์ PDF ใบสั่งตลาดเรียบร้อยแล้ว');
    } catch {
      showToast('ไม่สามารถสร้างไฟล์ PDF ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExportingPdf(false);
    }
  }

  // Save current cart to History
  async function handleSaveOrder() {
    if (cartLines.length === 0 || savingOrder || !ensureReadyOrWarn()) return;
    setSavingOrder(true);
    try {
      const cleanDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(orderDate)
        ? orderDate
        : getTodayIso();
      const title = sanitizeText(
        `ใบสั่งตลาด ${formatThaiDate(cleanDate)}`,
        LIMITS.ORDER_TITLE_MAX,
      );
      const cleanNote = sanitizeText(orderNote, LIMITS.ORDER_NOTE_MAX);
      const boundedLines = cartLines.slice(0, LIMITS.TOTAL_ITEMS_MAX);

      clearPendingDraftTimers();
      const { orderId, lines } = await saveFirebaseOrder({
        orderDate: cleanDate,
        title,
        note: cleanNote,
        lines: boundedLines,
      });
      setLoadedOrderLines((prev) => ({ ...prev, [orderId]: lines }));
      setMobileCartOpen(false);
      showToast('บันทึกใบสั่งตลาดลง Firebase แล้ว');
      setActiveTab('history');
    } catch {
      showToast('ไม่สามารถบันทึกใบสั่งตลาดได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSavingOrder(false);
    }
  }

  // History handlers
  async function handleToggleLineChecked(
    orderId: string,
    lineId: string,
    checked: boolean,
  ) {
    if (!ensureReadyOrWarn()) return;
    setLoadedOrderLines((prev) => {
      const list = prev[orderId];
      if (!list) return prev;
      return {
        ...prev,
        [orderId]: list.map((l) => (l.id === lineId ? { ...l, checked } : l)),
      };
    });
    try {
      await toggleFirebaseOrderLineChecked(orderId, lineId, checked);
    } catch {
      setLoadedOrderLines((prev) => {
        const list = prev[orderId];
        if (!list) return prev;
        return {
          ...prev,
          [orderId]: list.map((l) => (l.id === lineId ? { ...l, checked: !checked } : l)),
        };
      });
      showToast('ไม่สามารถอัปเดตสถานะรายการได้');
    }
  }

  async function handleUpdateOrderLine(
    orderId: string,
    lineId: string,
    fields: { qty?: number; note?: string },
  ) {
    if (!ensureReadyOrWarn()) return;
    try {
      await updateFirebaseOrderLine(orderId, lineId, fields);
      showToast('บันทึกการแก้ไขรายการแล้ว');
    } catch {
      showToast('ไม่สามารถแก้ไขรายการได้');
    }
  }

  async function handleChangeOrderStatus(orderId: string, status: OrderStatus) {
    if (!ensureReadyOrWarn()) return;
    try {
      await changeFirebaseOrderStatus(orderId, status);
      showToast('อัปเดตสถานะใบสั่งแล้ว');
    } catch {
      showToast('ไม่สามารถอัปเดตสถานะใบสั่งได้');
    }
  }

  function handleRepeatOrder(order: SavedOrder, lines: SavedOrderLine[]) {
    if (!ensureReadyOrWarn()) return;
    clearPendingDraftTimers();
    const today = getTodayIso();
    void repeatFirebaseOrderToCart(
      Object.keys(fbCart),
      lines,
      today,
      order.note || '',
    )
      .then(() => {
        setActiveTab('order');
        showToast(`โหลดรายการซ้ำ ${lines.length} รายการเข้าใบสั่งวันนี้แล้ว`);
      })
      .catch(() => {
        showToast('ไม่สามารถโหลดรายการซ้ำได้');
      });
  }

  async function handleDeleteOrder(orderId: string) {
    if (!ensureReadyOrWarn()) return;
    try {
      await deleteFirebaseOrder(orderId);
      setLoadedOrderLines((prev) => {
        const copy = { ...prev };
        delete copy[orderId];
        return copy;
      });
      showToast('ลบใบสั่งตลาดแล้ว');
    } catch {
      showToast('ไม่สามารถลบใบสั่งตลาดได้');
    }
  }

  function handleOpenOrderFromTopBar() {
    setActiveTab('order');
    if (window.innerWidth < 1024) {
      setMobileCartOpen(true);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  if (fatalError) {
    throw fatalError;
  }

  return (
    <div className="min-h-screen bg-[#F6F7F6] text-zinc-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onChangeTab={(t) => {
          setActiveTab(t);
          setMobileCartOpen(false);
        }}
        cartCount={cartLines.length}
        historyCount={orders.length}
        onOpenOrder={handleOpenOrderFromTopBar}
      />

      {/* Main Content */}
      <main className="no-print flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 lg:pb-12">
        {activeTab === 'order' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left/Main Catalog Column */}
            <div className="lg:col-span-8">
              <OrderView
                categories={categories}
                items={items}
                cart={cart}
                selectedCategoryId={selectedCategoryId}
                searchQuery={searchQuery}
                onSelectCategory={setSelectedCategoryId}
                onChangeSearch={setSearchQuery}
                onSetItemQty={handleSetItemQty}
                onRemoveLine={handleRemoveCartLine}
                onOpenNewItem={(catId) => {
                  setEditingItem(null);
                  setItemDefaultCatId(catId);
                  setItemModalOpen(true);
                }}
                onOpenEditItem={(it) => {
                  setEditingItem(it);
                  setItemDefaultCatId(it.categoryId);
                  setItemModalOpen(true);
                }}
                onDeleteItem={handleDeleteItem}
                onQuickAddItem={handleQuickAddItem}
                onOpenNewCategory={() => {
                  setEditingCategory(null);
                  setCatModalOpen(true);
                }}
                onOpenEditCategory={(cat) => {
                  setEditingCategory(cat);
                  setCatModalOpen(true);
                }}
              />
            </div>

            {/* Right Sticky Order Panel (Desktop) */}
            <aside className="hidden lg:block lg:col-span-4 sticky top-24 h-[calc(100vh-7.5rem)]">
              <OrderPanel
                lines={cartLines}
                categories={categories}
                orderDate={orderDate}
                orderNote={orderNote}
                onChangeDate={handleChangeOrderDate}
                onChangeOrderNote={handleChangeOrderNote}
                onUpdateQty={handleUpdateCartQty}
                onUpdateLineNote={handleUpdateCartLineNote}
                onRemoveLine={handleRemoveCartLine}
                onClearAll={handleClearCart}
                onCopyLine={handleCopyCurrentOrder}
                onSaveOrder={handleSaveOrder}
                onSaveImage={() =>
                  handleExportImage({
                    title: 'ใบสั่งตลาด Market-Hot',
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                onSavePdf={() =>
                  handleExportPdf({
                    title: 'ใบสั่งตลาด Market-Hot',
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                onPrint={() =>
                  triggerPrint({
                    title: 'ใบสั่งตลาด Market-Hot',
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                savingOrder={savingOrder}
                exportingImage={exportingImage}
                exportingPdf={exportingPdf}
                copied={copied}
              />
            </aside>
          </div>
        ) : (
          <HistoryView
            orders={orders}
            categories={categories}
            loadingLinesFor={loadingLinesFor}
            onLoadOrderLines={handleLoadOrderLines}
            onExpandedOrderChange={setExpandedOrderId}
            onToggleLineChecked={handleToggleLineChecked}
            onUpdateOrderLine={handleUpdateOrderLine}
            onChangeStatus={handleChangeOrderStatus}
            onRepeatOrder={handleRepeatOrder}
            onCopyOrder={async (ord, lines) => {
              const text = buildLineOrderMessage({
                orderDate: ord.orderDate,
                title: ord.title,
                orderNote: ord.note,
                lines,
                categories,
              });
              await copyText(text);
              showToast('คัดลอกข้อความใบสั่งตลาดแล้ว');
            }}
            onSaveImageOrder={(ord, lines) =>
              handleExportImage({
                title: ord.title,
                orderDate: ord.orderDate,
                orderNote: ord.note,
                lines,
              })
            }
            onSavePdfOrder={(ord, lines) =>
              handleExportPdf({
                title: ord.title,
                orderDate: ord.orderDate,
                orderNote: ord.note,
                lines,
              })
            }
            exportingPdf={exportingPdf}
            onPrintOrder={(ord, lines) =>
              triggerPrint({
                title: ord.title,
                orderDate: ord.orderDate,
                orderNote: ord.note,
                lines,
              })
            }
            onDeleteOrder={handleDeleteOrder}
          />
        )}
      </main>

      {/* Compact Mobile Bottom Bar (<= 15% viewport height) */}
      {activeTab === 'order' && (
        <div className="no-print lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white border-t border-zinc-200 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full h-11 px-4 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ShoppingBasket className="w-4 h-4" />
              <span>ดูใบสั่งตลาดวันนี้</span>
            </span>
            <span className="tabular-nums font-semibold">{cartLines.length} รายการ</span>
          </button>
        </div>
      )}

      {/* Mobile Slide-Over Order Drawer */}
      {mobileCartOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/45 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="ใบสั่งตลาดประจำวัน"
        >
          <div className="w-full max-w-md h-full p-2 sm:p-3">
            <OrderPanel
              lines={cartLines}
              categories={categories}
              orderDate={orderDate}
              orderNote={orderNote}
              onChangeDate={handleChangeOrderDate}
              onChangeOrderNote={handleChangeOrderNote}
              onUpdateQty={handleUpdateCartQty}
              onUpdateLineNote={handleUpdateCartLineNote}
              onRemoveLine={handleRemoveCartLine}
              onClearAll={handleClearCart}
              onCopyLine={handleCopyCurrentOrder}
              onSaveOrder={handleSaveOrder}
              onSaveImage={() =>
                handleExportImage({
                  title: 'ใบสั่งตลาด Market-Hot',
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              onSavePdf={() =>
                handleExportPdf({
                  title: 'ใบสั่งตลาด Market-Hot',
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              onPrint={() =>
                triggerPrint({
                  title: 'ใบสั่งตลาด Market-Hot',
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              savingOrder={savingOrder}
              exportingImage={exportingImage}
              exportingPdf={exportingPdf}
              copied={copied}
              onCloseDrawer={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <CategoryModal
          category={editingCategory}
          otherCategories={
            editingCategory
              ? categories.filter((c) => c.id !== editingCategory.id)
              : []
          }
          itemCount={
            editingCategory
              ? items.filter((it) => it.categoryId === editingCategory.id).length
              : 0
          }
          onClose={() => {
            setCatModalOpen(false);
            setEditingCategory(null);
          }}
          onSave={handleSaveCategory}
          onDelete={editingCategory ? handleDeleteCategory : undefined}
        />
      )}

      {/* Item Modal */}
      {itemModalOpen && (
        <ItemModal
          categories={categories}
          item={editingItem}
          defaultCategoryId={itemDefaultCatId}
          onClose={() => {
            setItemModalOpen(false);
            setEditingItem(null);
          }}
          onSave={handleSaveItem}
          onDelete={editingItem ? handleDeleteItem : undefined}
        />
      )}

      {/* Quiet Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-zinc-900 text-white text-xs sm:text-sm font-medium rounded-lg shadow-lg whitespace-nowrap max-w-[92vw] truncate"
        >
          {toast}
        </div>
      )}

      {/* Print-only A4 Sheet */}
      {printPayload && (
        <PrintSheet
          title={printPayload.title}
          orderDate={printPayload.orderDate}
          orderNote={printPayload.orderNote}
          lines={printPayload.lines}
          categories={categories}
        />
      )}
    </div>
  );
}
