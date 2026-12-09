import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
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
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  changeTeamOrderStatus,
  checkTeamMembership,
  clearTeamCart,
  clearUserActiveTeam,
  createKitchenTeam,
  deleteTeamCategory,
  deleteTeamItem,
  deleteTeamOrder,
  getUserActiveTeamId,
  joinTeamByInviteCode,
  leaveKitchenTeam,
  removeTeamCartLine,
  removeTeamMember,
  renameKitchenTeam,
  repeatTeamOrderToCart,
  saveTeamCategory,
  saveTeamItem,
  saveTeamOrder,
  toggleTeamOrderLineChecked,
  updateTeamCartLineFields,
  updateTeamDraftHeader,
  upsertTeamCartLine,
} from './services/teamStore';
import type {
  AppTab,
  CartLine,
  Category,
  ColorTone,
  IngredientItem,
  OrderStatus,
  SavedOrder,
  SavedOrderLine,
  TeamInfo,
  TeamMember,
} from './types';
import {
  LIMITS,
  PATTERNS,
  buildLineOrderMessage,
  formatThaiDate,
  generateSafeId,
  getTodayIso,
  sanitizeInviteCode,
  sanitizeOrderQty,
  sanitizeText,
} from './utils/validation';
import { exportOrderAsImage } from './utils/exportOrderImage';
import { TopBar } from './components/TopBar';
import { OrderView } from './components/OrderView';
import { OrderPanel } from './components/OrderPanel';
import { HistoryView } from './components/HistoryView';
import { CategoryModal } from './components/CategoryModal';
import { ItemModal } from './components/ItemModal';
import { TeamModal } from './components/TeamModal';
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

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Auth & Team Workspace state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTeamId, setActiveTeamId] = useState<string>('');
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [pendingInviteCode, setPendingInviteCode] = useState<string>(() => {
    try {
      const codeParam = new URLSearchParams(window.location.search).get('team');
      if (!codeParam) return '';
      const clean = sanitizeInviteCode(codeParam);
      return PATTERNS.INVITE_CODE.test(clean) ? clean : '';
    } catch {
      return '';
    }
  });

  // Live synced Team state
  const [teamInfo, setTeamInfo] = useState<TeamInfo | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamCategories, setTeamCategories] = useState<Category[]>([]);
  const [teamItems, setTeamItems] = useState<IngredientItem[]>([]);
  const [teamCart, setTeamCart] = useState<Record<string, CartLine>>({});
  const [teamOrders, setTeamOrders] = useState<SavedOrder[]>([]);
  const [teamOrderLinesMap, setTeamOrderLinesMap] = useState<Record<string, SavedOrderLine[]>>({});
  const [expandedHistoryOrderId, setExpandedHistoryOrderId] = useState<string | null>(null);
  const [loadingLinesFor, setLoadingLinesFor] = useState<string | null>(null);

  // Local draft buffers for debounced Firestore writes in Team mode
  const [teamNoteDraft, setTeamNoteDraft] = useState<string | null>(null);
  const noteDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lineNoteDrafts, setLineNoteDrafts] = useState<Record<string, string>>({});
  const lineNoteDebouncesRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Local Catalog & order history (used when not in a team)
  const [localCategories, setLocalCategories] = useState<Category[]>(() => {
    let saved = loadLocal<Category[]>(LS_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
    try {
      if (
        !localStorage.getItem(LS_KEYS.MIGRATED_SEAFOOD) &&
        !saved.some(
          (c) => c.id === SEAFOOD_CATEGORY.id || c.name.trim().toLowerCase() === 'seafood',
        )
      ) {
        const next = [...saved];
        const meatIdx = next.findIndex((c) => c.id === 'cat_meat' || c.name === 'เนื้อสัตว์');
        const insertAt = meatIdx >= 0 ? meatIdx + 1 : next.length;
        next.splice(insertAt, 0, SEAFOOD_CATEGORY);
        saved = next.map((c, i) => ({ ...c, sortOrder: i }));
      }
      if (!localStorage.getItem(LS_KEYS.MIGRATED_ARAB)) {
        saved = saved.map((c) =>
          c.name.trim().toLowerCase() === 'arub' ? { ...c, name: 'Arab' } : c,
        );
      }
      if (!localStorage.getItem(LS_KEYS.MIGRATED_DAIRY_AYCE)) {
        const toInsert: Category[] = [];
        if (
          !saved.some(
            (c) =>
              c.id === DAIRY_PRODUCT_CATEGORY.id ||
              c.name.trim().toLowerCase() === 'dairy product',
          )
        ) {
          toInsert.push(DAIRY_PRODUCT_CATEGORY);
        }
        if (
          !saved.some(
            (c) =>
              c.id === ALL_YOU_CAN_EAT_CATEGORY.id ||
              c.name.trim().toLowerCase() === 'all you can eat',
          )
        ) {
          toInsert.push(ALL_YOU_CAN_EAT_CATEGORY);
        }
        if (toInsert.length > 0) {
          const next = [...saved];
          const othersIdx = next.findIndex(
            (c) => c.id === 'cat_others' || c.name.trim() === 'อื่นๆ',
          );
          const insertAt = othersIdx >= 0 ? othersIdx : next.length;
          next.splice(insertAt, 0, ...toInsert);
          saved = next.map((c, i) => ({ ...c, sortOrder: i }));
        }
      }
    } catch {
      // ignore
    }
    return saved;
  });

  const [localItems, setLocalItems] = useState<IngredientItem[]>(() => {
    let saved = loadLocal<IngredientItem[]>(LS_KEYS.ITEMS, DEFAULT_ITEMS);
    try {
      if (!localStorage.getItem(LS_KEYS.MIGRATED_SEAFOOD)) {
        localStorage.setItem(LS_KEYS.MIGRATED_SEAFOOD, '1');
        const hasSeafoodItems = saved.some((it) => it.categoryId === SEAFOOD_CATEGORY.id);
        if (!hasSeafoodItems) {
          saved = [...saved, ...SEAFOOD_DEFAULT_ITEMS];
        }
      }
      if (!localStorage.getItem(LS_KEYS.MIGRATED_DAIRY_AYCE)) {
        localStorage.setItem(LS_KEYS.MIGRATED_DAIRY_AYCE, '1');
        const additions: IngredientItem[] = [];
        if (!saved.some((it) => it.categoryId === DAIRY_PRODUCT_CATEGORY.id)) {
          additions.push(...DAIRY_PRODUCT_DEFAULT_ITEMS);
        }
        if (!saved.some((it) => it.categoryId === ALL_YOU_CAN_EAT_CATEGORY.id)) {
          additions.push(...ALL_YOU_CAN_EAT_DEFAULT_ITEMS);
        }
        if (additions.length > 0) {
          saved = [...saved, ...additions];
        }
      }
    } catch {
      // ignore
    }
    return saved;
  });

  const [localOrders, setLocalOrders] = useState<SavedOrder[]>(() =>
    loadLocal(LS_KEYS.ORDERS, []),
  );

  const [localCart, setLocalCart] = useState<Record<string, CartLine>>(() => {
    const saved = loadLocal<Record<string, CartLine>>(LS_KEYS.CART, {});
    try {
      if (!localStorage.getItem(LS_KEYS.MIGRATED_ARAB)) {
        localStorage.setItem(LS_KEYS.MIGRATED_ARAB, '1');
        const next: Record<string, CartLine> = {};
        for (const [k, v] of Object.entries(saved)) {
          next[k] =
            v.categoryName.trim().toLowerCase() === 'arub'
              ? { ...v, categoryName: 'Arab' }
              : v;
        }
        return next;
      }
    } catch {
      // ignore
    }
    return saved;
  });

  const [localOrderDate, setLocalOrderDate] = useState<string>(() =>
    loadLocal(LS_KEYS.DATE, getTodayIso()),
  );
  const [localOrderNote, setLocalOrderNote] = useState<string>(() =>
    loadLocal(LS_KEYS.NOTE, ''),
  );

  const [copied, setCopied] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);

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

  // Open TeamModal automatically if opened via ?team=CODE invite link
  useEffect(() => {
    if (pendingInviteCode) {
      setTeamModalOpen(true);
    }
  }, [pendingInviteCode]);

  // Auth listener & active team lookup
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setActiveTeamId('');
        setTeamInfo(null);
        setTeamMembers([]);
        setTeamCategories([]);
        setTeamItems([]);
        setTeamCart({});
        setTeamOrders([]);
        setTeamOrderLinesMap({});
        return;
      }
      const teamId = await getUserActiveTeamId(nextUser.uid);
      if (teamId) {
        const memberOk = await checkTeamMembership(teamId, nextUser.uid);
        if (memberOk) {
          setActiveTeamId(teamId);
        } else {
          await clearUserActiveTeam(nextUser.uid);
          setActiveTeamId('');
        }
      } else {
        setActiveTeamId('');
      }
    });
    return unsub;
  }, []);

  // Live Firestore subscriptions when user is in a team
  const uid = user?.uid ?? '';
  useEffect(() => {
    if (!authReady || !uid || !activeTeamId) return;

    const handleTeamListenerError = async (
      err: unknown,
      op: OperationType,
      path: string,
    ) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        const stillMember = await checkTeamMembership(activeTeamId, uid).catch(() => false);
        if (!stillMember) {
          await clearUserActiveTeam(uid).catch(() => undefined);
          setActiveTeamId('');
          setTeamInfo(null);
          showToast('คุณไม่ได้อยู่ในทีมนี้แล้ว ระบบสลับกลับเป็นข้อมูลในเครื่อง');
          return;
        }
      }
      handleFirestoreError(err, op, path);
    };

    const unsubTeam = onSnapshot(
      doc(db, 'teams', activeTeamId),
      (snap) => {
        if (!snap.exists()) {
          setActiveTeamId('');
          setTeamInfo(null);
          return;
        }
        const d = snap.data();
        setTeamInfo({
          id: snap.id,
          ownerId: String(d.ownerId ?? ''),
          name: String(d.name ?? 'ทีมครัวร้อน'),
          inviteCode: String(d.inviteCode ?? ''),
          activeOrderDate: String(d.activeOrderDate ?? getTodayIso()),
          activeOrderNote: String(d.activeOrderNote ?? ''),
        });
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.GET, `teams/${activeTeamId}`);
      },
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'members'), limit(50)),
      (snap) => {
        const list: TeamMember[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              userId: String(data.userId ?? d.id),
              displayName: String(data.displayName ?? 'สมาชิกทีม'),
              role: (data.role === 'owner' ? 'owner' : 'member') as TeamMember['role'],
              joinedViaCode: String(data.joinedViaCode ?? ''),
            };
          })
          .sort((a, b) => (a.role === b.role ? a.displayName.localeCompare(b.displayName, 'th') : a.role === 'owner' ? -1 : 1));
        setTeamMembers(list);
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.LIST, `teams/${activeTeamId}/members`);
      },
    );

    const unsubCats = onSnapshot(
      query(
        collection(db, 'teams', activeTeamId, 'categories'),
        orderBy('sortOrder', 'asc'),
        limit(100),
      ),
      (snap) => {
        setTeamCategories(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name ?? ''),
              description: String(data.description ?? ''),
              imageUrl: String(data.imageUrl ?? ''),
              colorTone: (data.colorTone as ColorTone) ?? 'slate',
              sortOrder: Number(data.sortOrder ?? 0),
            };
          }),
        );
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.LIST, `teams/${activeTeamId}/categories`);
      },
    );

    const unsubItems = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'items'), limit(LIMITS.TOTAL_ITEMS_MAX)),
      (snap) => {
        setTeamItems(
          snap.docs.map((d) => {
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
          }),
        );
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.LIST, `teams/${activeTeamId}/items`);
      },
    );

    const unsubCart = onSnapshot(
      query(collection(db, 'teams', activeTeamId, 'cartLines'), limit(LIMITS.TOTAL_ITEMS_MAX)),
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
            unit: String(data.unit ?? 'กก.'),
            note: String(data.note ?? ''),
            updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : undefined,
          };
        });
        setTeamCart(next);
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.LIST, `teams/${activeTeamId}/cartLines`);
      },
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'teams', activeTeamId, 'orders'),
        orderBy('createdAt', 'desc'),
        limit(50),
      ),
      (snap) => {
        setTeamOrders(
          snap.docs.map((d) => {
            const data = d.data();
            const ts = data.createdAt as { toMillis?: () => number } | undefined;
            return {
              id: d.id,
              orderDate: String(data.orderDate ?? getTodayIso()),
              title: String(data.title ?? ''),
              status: (data.status as OrderStatus) ?? 'ordered',
              note: String(data.note ?? ''),
              totalItems: Number(data.totalItems ?? 0),
              createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
            };
          }),
        );
      },
      (err) => {
        void handleTeamListenerError(err, OperationType.LIST, `teams/${activeTeamId}/orders`);
      },
    );

    return () => {
      unsubTeam();
      unsubMembers();
      unsubCats();
      unsubItems();
      unsubCart();
      unsubOrders();
    };
  }, [authReady, uid, activeTeamId, showToast]);

  // Live subcollection listener ONLY for the currently expanded order in HistoryView
  useEffect(() => {
    if (!authReady || !uid || !activeTeamId || !expandedHistoryOrderId) return;
    setLoadingLinesFor(expandedHistoryOrderId);
    const path = `teams/${activeTeamId}/orders/${expandedHistoryOrderId}/lines`;
    const unsub = onSnapshot(
      query(
        collection(db, 'teams', activeTeamId, 'orders', expandedHistoryOrderId, 'lines'),
        orderBy('createdAt', 'asc'),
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
            unit: String(data.unit ?? 'กก.'),
            note: String(data.note ?? ''),
            checked: Boolean(data.checked),
          };
        });
        setTeamOrderLinesMap((prev) => ({ ...prev, [expandedHistoryOrderId]: lines }));
        setLoadingLinesFor((cur) => (cur === expandedHistoryOrderId ? null : cur));
      },
      (err) => {
        setLoadingLinesFor(null);
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [authReady, uid, activeTeamId, expandedHistoryOrderId]);

  // Persist local mode state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.CATEGORIES, JSON.stringify(localCategories));
    } catch {
      // ignore storage quota errors
    }
  }, [localCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.ITEMS, JSON.stringify(localItems));
    } catch {
      // ignore
    }
  }, [localItems]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.ORDERS, JSON.stringify(localOrders));
    } catch {
      // ignore
    }
  }, [localOrders]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.CART, JSON.stringify(localCart));
    } catch {
      // ignore
    }
  }, [localCart]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.DATE, JSON.stringify(localOrderDate));
    } catch {
      // ignore
    }
  }, [localOrderDate]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.NOTE, JSON.stringify(localOrderNote));
    } catch {
      // ignore
    }
  }, [localOrderNote]);

  // Active Workspace Mode Resolution
  const isTeamMode = Boolean(user && activeTeamId);
  const currentUserDisplayName = useMemo(() => {
    if (!user) return 'สมาชิกทีม';
    const member = teamMembers.find((m) => m.userId === user.uid);
    return member?.displayName || user.displayName || user.email?.split('@')[0] || 'สมาชิกทีม';
  }, [user, teamMembers]);

  const categories = isTeamMode ? teamCategories : localCategories;
  const items = isTeamMode ? teamItems : localItems;
  const rawCart = isTeamMode ? teamCart : localCart;

  const cart = useMemo(() => {
    if (!isTeamMode || Object.keys(lineNoteDrafts).length === 0) return rawCart;
    const merged: Record<string, CartLine> = {};
    for (const [k, v] of Object.entries(rawCart)) {
      merged[k] = k in lineNoteDrafts ? { ...v, note: lineNoteDrafts[k] } : v;
    }
    return merged;
  }, [isTeamMode, rawCart, lineNoteDrafts]);

  const cartLines = useMemo(() => Object.values(cart), [cart]);

  const orders = useMemo(() => {
    if (!isTeamMode) return localOrders;
    return teamOrders.map((o) => ({
      ...o,
      lines: teamOrderLinesMap[o.id],
    }));
  }, [isTeamMode, localOrders, teamOrders, teamOrderLinesMap]);

  const orderDate = isTeamMode
    ? teamInfo?.activeOrderDate || getTodayIso()
    : localOrderDate;
  const orderNote = isTeamMode
    ? teamNoteDraft !== null
      ? teamNoteDraft
      : teamInfo?.activeOrderNote ?? ''
    : localOrderNote;

  // Keep selectedCategoryId valid if a category is deleted
  useEffect(() => {
    if (
      selectedCategoryId &&
      !categories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId('');
    }
  }, [categories, selectedCategoryId]);

  // Team Modal Handlers
  async function handleSignIn() {
    await signInWithGoogle();
    showToast('เข้าสู่ระบบด้วย Google เรียบร้อยแล้ว');
  }

  async function handleSignOut() {
    if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
    setTeamNoteDraft(null);
    setLineNoteDrafts({});
    await signOutUser();
    setTeamModalOpen(false);
    showToast('ออกจากระบบแล้ว');
  }

  async function handleCreateTeam(opts: {
    teamName: string;
    displayName: string;
    importLocalData: boolean;
  }) {
    if (!user) return;
    const res = await createKitchenTeam({
      uid: user.uid,
      teamName: opts.teamName,
      displayName: opts.displayName,
      importLocalData: opts.importLocalData,
      localCategories,
      localItems,
      localCart: Object.values(localCart),
      localOrderDate,
      localOrderNote,
    });
    setActiveTeamId(res.teamId);
    setSelectedCategoryId('');
    showToast(`สร้างทีม "${opts.teamName}" แล้ว รหัสเชิญคือ ${res.inviteCode}`);
  }

  async function handleJoinTeam(opts: { inviteCode: string; displayName: string }) {
    if (!user) return;
    const res = await joinTeamByInviteCode({
      uid: user.uid,
      displayName: opts.displayName,
      rawCode: opts.inviteCode,
    });
    setActiveTeamId(res.teamId);
    setSelectedCategoryId('');
    if (pendingInviteCode) {
      setPendingInviteCode('');
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore
      }
    }
    setTeamModalOpen(false);
    showToast(`เข้าร่วมทีม "${res.teamName}" เรียบร้อยแล้ว`);
  }

  async function handleRenameTeam(newName: string) {
    if (!user || !teamInfo) return;
    await renameKitchenTeam({
      teamId: teamInfo.id,
      inviteCode: teamInfo.inviteCode,
      uid: user.uid,
      newName,
    });
    showToast(`เปลี่ยนชื่อทีมเป็น "${newName}" แล้ว`);
  }

  async function handleRemoveMember(memberUid: string) {
    if (!teamInfo) return;
    await removeTeamMember(teamInfo.id, memberUid);
    showToast('นำสมาชิกออกจากทีมแล้ว');
  }

  async function handleLeaveTeam() {
    if (!user || !teamInfo) return;
    await leaveKitchenTeam(user.uid, teamInfo.id);
    setActiveTeamId('');
    setTeamInfo(null);
    setTeamMembers([]);
    setTeamCategories([]);
    setTeamItems([]);
    setTeamCart({});
    setTeamOrders([]);
    setTeamOrderLinesMap({});
    setTeamNoteDraft(null);
    setLineNoteDrafts({});
    setTeamModalOpen(false);
    showToast('ออกจากทีมแล้ว กลับมาใช้ข้อมูลในเครื่องนี้');
  }

  // Category CRUD
  async function handleSaveCategory(data: {
    name: string;
    description: string;
    imageUrl: string;
    colorTone: ColorTone;
  }) {
    if (isTeamMode && user) {
      const nextSort =
        categories.length > 0
          ? Math.min(
              Math.max(...categories.map((c) => c.sortOrder)) + 1,
              LIMITS.SORT_ORDER_CAT_MAX,
            )
          : 0;
      await saveTeamCategory({
        teamId: activeTeamId,
        uid: user.uid,
        categoryId: editingCategory ? editingCategory.id : null,
        sortOrder: editingCategory ? editingCategory.sortOrder : nextSort,
        data,
      });
      showToast(
        editingCategory ? `บันทึกหมวดหมู่ "${data.name}" แล้ว` : `เพิ่มหมวดหมู่ "${data.name}" แล้ว`,
      );
      return;
    }

    if (editingCategory) {
      setLocalCategories((prev) =>
        prev.map((c) => (c.id === editingCategory.id ? { ...c, ...data } : c)),
      );
      setLocalCart((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key].categoryId === editingCategory.id) {
            next[key] = { ...next[key], categoryName: data.name };
          }
        }
        return next;
      });
      showToast(`บันทึกหมวดหมู่ "${data.name}" แล้ว`);
    } else {
      const nextSort =
        localCategories.length > 0
          ? Math.min(
              Math.max(...localCategories.map((c) => c.sortOrder)) + 1,
              LIMITS.SORT_ORDER_CAT_MAX,
            )
          : 0;
      const newId = generateSafeId('cat');
      setLocalCategories((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
      showToast(`เพิ่มหมวดหมู่ "${data.name}" แล้ว`);
    }
  }

  async function handleDeleteCategory(catId: string, moveItemsToCatId: string | null) {
    const targetCatName =
      categories.find((c) => c.id === moveItemsToCatId)?.name ?? 'อื่นๆ';

    if (isTeamMode && user) {
      const affectedItemIds = items.filter((it) => it.categoryId === catId).map((it) => it.id);
      const affectedCartIds = Object.values(rawCart)
        .filter((c) => c.categoryId === catId)
        .map((c) => c.itemId);
      await deleteTeamCategory({
        teamId: activeTeamId,
        uid: user.uid,
        catId,
        moveItemsToCatId,
        affectedItemIds,
        affectedCartIds,
        targetCatName,
      });
      showToast('ลบหมวดหมู่เรียบร้อยแล้ว');
      return;
    }

    setLocalCategories((prev) => prev.filter((c) => c.id !== catId));
    if (moveItemsToCatId) {
      setLocalItems((prev) =>
        prev.map((it) =>
          it.categoryId === catId ? { ...it, categoryId: moveItemsToCatId } : it,
        ),
      );
    } else {
      setLocalItems((prev) => prev.filter((it) => it.categoryId !== catId));
    }

    setLocalCart((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (next[key].categoryId === catId) {
          if (moveItemsToCatId) {
            next[key] = {
              ...next[key],
              categoryId: moveItemsToCatId,
              categoryName: targetCatName,
            };
          } else {
            delete next[key];
          }
        }
      }
      return next;
    });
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
    const targetCatName =
      categories.find((c) => c.id === data.categoryId)?.name ?? 'อื่นๆ';

    if (isTeamMode && user) {
      const catItems = items.filter((it) => it.categoryId === data.categoryId);
      const nextSort =
        catItems.length > 0
          ? Math.min(
              Math.max(...catItems.map((it) => it.sortOrder)) + 1,
              LIMITS.SORT_ORDER_ITEM_MAX,
            )
          : 0;
      await saveTeamItem({
        teamId: activeTeamId,
        uid: user.uid,
        itemId: editingItem ? editingItem.id : null,
        sortOrder: editingItem ? editingItem.sortOrder : nextSort,
        inCart: Boolean(editingItem && rawCart[editingItem.id]),
        targetCatName,
        data,
      });
      showToast(editingItem ? `บันทึก "${data.name}" แล้ว` : `เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
      return;
    }

    if (editingItem) {
      setLocalItems((prev) =>
        prev.map((it) => (it.id === editingItem.id ? { ...it, ...data } : it)),
      );
      setLocalCart((prev) => {
        if (!prev[editingItem.id]) return prev;
        return {
          ...prev,
          [editingItem.id]: {
            ...prev[editingItem.id],
            itemName: data.name,
            categoryId: data.categoryId,
            categoryName: targetCatName,
            unit: data.unit,
          },
        };
      });
      showToast(`บันทึก "${data.name}" แล้ว`);
    } else {
      const catItems = localItems.filter((it) => it.categoryId === data.categoryId);
      const nextSort =
        catItems.length > 0
          ? Math.min(
              Math.max(...catItems.map((it) => it.sortOrder)) + 1,
              LIMITS.SORT_ORDER_ITEM_MAX,
            )
          : 0;
      const newId = generateSafeId('item');
      setLocalItems((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
      showToast(`เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
    }
  }

  async function handleQuickAddItem(data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  }) {
    const catItems = items.filter((it) => it.categoryId === data.categoryId);
    const nextSort =
      catItems.length > 0
        ? Math.min(
            Math.max(...catItems.map((it) => it.sortOrder)) + 1,
            LIMITS.SORT_ORDER_ITEM_MAX,
          )
        : 0;

    if (isTeamMode && user) {
      await saveTeamItem({
        teamId: activeTeamId,
        uid: user.uid,
        itemId: null,
        sortOrder: nextSort,
        inCart: false,
        targetCatName: '',
        data,
      });
      showToast(`เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
      return;
    }

    const newId = generateSafeId('item');
    setLocalItems((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
    showToast(`เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
  }

  async function handleDeleteItem(itemId: string) {
    if (isTeamMode) {
      await deleteTeamItem({
        teamId: activeTeamId,
        itemId,
        inCart: Boolean(rawCart[itemId]),
      });
      showToast('ลบรายการสินค้าแล้ว');
      return;
    }

    setLocalItems((prev) => prev.filter((it) => it.id !== itemId));
    setLocalCart((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    showToast('ลบรายการสินค้าแล้ว');
  }

  // Cart & Order Draft handlers
  function handleChangeOrderDate(nextDate: string) {
    if (isTeamMode && user) {
      void updateTeamDraftHeader(activeTeamId, user.uid, { activeOrderDate: nextDate });
      return;
    }
    setLocalOrderDate(nextDate);
  }

  function handleChangeOrderNote(nextNote: string) {
    if (isTeamMode && user) {
      setTeamNoteDraft(nextNote);
      if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
      const targetTeamId = activeTeamId;
      const targetUid = user.uid;
      noteDebounceRef.current = setTimeout(() => {
        void updateTeamDraftHeader(targetTeamId, targetUid, {
          activeOrderNote: nextNote,
        }).then(() => {
          setTeamNoteDraft(null);
        });
      }, 650);
      return;
    }
    setLocalOrderNote(nextNote);
  }

  function handleSetItemQty(item: IngredientItem, nextQty: number) {
    const safeQty = sanitizeOrderQty(nextQty);
    const catName =
      categories.find((c) => c.id === item.categoryId)?.name ?? 'อื่นๆ';

    if (isTeamMode && user) {
      void upsertTeamCartLine({
        teamId: activeTeamId,
        uid: user.uid,
        displayName: currentUserDisplayName,
        item,
        catName,
        nextQty: safeQty,
        existingLine: rawCart[item.id],
      });
      return;
    }

    setLocalCart((prev) => {
      const existing = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          itemId: item.id,
          itemName: item.name,
          categoryId: item.categoryId,
          categoryName: catName,
          qty: safeQty,
          unit: item.unit,
          note: existing ? existing.note : item.note || '',
        },
      };
    });
  }

  function handleUpdateCartQty(itemId: string, nextQty: number) {
    const safeQty = sanitizeOrderQty(nextQty);
    if (isTeamMode && user) {
      void updateTeamCartLineFields({
        teamId: activeTeamId,
        uid: user.uid,
        displayName: currentUserDisplayName,
        itemId,
        qty: safeQty,
      });
      return;
    }

    setLocalCart((prev) => {
      const cur = prev[itemId];
      if (!cur) return prev;
      return {
        ...prev,
        [itemId]: { ...cur, qty: safeQty },
      };
    });
  }

  function handleUpdateCartLineNote(itemId: string, note: string) {
    const clipped = note.slice(0, LIMITS.ITEM_NOTE_MAX);
    if (isTeamMode && user) {
      setLineNoteDrafts((prev) => ({ ...prev, [itemId]: clipped }));
      if (lineNoteDebouncesRef.current[itemId]) {
        clearTimeout(lineNoteDebouncesRef.current[itemId]);
      }
      const targetTeamId = activeTeamId;
      const targetUid = user.uid;
      const targetName = currentUserDisplayName;
      lineNoteDebouncesRef.current[itemId] = setTimeout(() => {
        void updateTeamCartLineFields({
          teamId: targetTeamId,
          uid: targetUid,
          displayName: targetName,
          itemId,
          note: clipped,
        }).then(() => {
          setLineNoteDrafts((prev) => {
            if (!(itemId in prev)) return prev;
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        });
      }, 650);
      return;
    }

    setLocalCart((prev) => {
      const cur = prev[itemId];
      if (!cur) return prev;
      return {
        ...prev,
        [itemId]: { ...cur, note: clipped },
      };
    });
  }

  function handleRemoveCartLine(itemId: string) {
    if (isTeamMode) {
      void removeTeamCartLine(activeTeamId, itemId);
      return;
    }

    setLocalCart((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  function handleClearCart() {
    if (isTeamMode && user) {
      if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
      setTeamNoteDraft(null);
      setLineNoteDrafts({});
      void clearTeamCart(activeTeamId, user.uid, Object.keys(rawCart));
      showToast('ล้างใบสั่งตลาดแล้ว');
      return;
    }

    setLocalCart({});
    setLocalOrderNote('');
    showToast('ล้างใบสั่งตลาดแล้ว');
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
      title: teamInfo ? `ใบสั่งตลาด ${teamInfo.name}` : 'ใบสั่งตลาด ครัวร้อน',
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

  // Save current cart to History
  async function handleSaveOrder() {
    if (cartLines.length === 0 || savingOrder) return;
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

      if (isTeamMode && user) {
        if (noteDebounceRef.current) clearTimeout(noteDebounceRef.current);
        setTeamNoteDraft(null);
        setLineNoteDrafts({});
        await saveTeamOrder({
          teamId: activeTeamId,
          uid: user.uid,
          orderDate: cleanDate,
          title,
          note: cleanNote,
          lines: cartLines,
        });
        setMobileCartOpen(false);
        showToast('บันทึกใบสั่งตลาดลงประวัติทีมแล้ว');
        setActiveTab('history');
        return;
      }

      const orderId = generateSafeId('ord');
      const boundedLines = cartLines.slice(0, LIMITS.TOTAL_ITEMS_MAX);

      const saved: SavedOrder = {
        id: orderId,
        orderDate: cleanDate,
        title,
        status: 'ordered',
        note: cleanNote,
        totalItems: boundedLines.length,
        createdAtMs: Date.now(),
        lines: boundedLines.map((l) => ({
          ...l,
          id: generateSafeId('ln'),
          checked: false,
        })),
      };
      setLocalOrders((prev) => [saved, ...prev]);
      setLocalCart({});
      setLocalOrderNote('');
      setMobileCartOpen(false);
      showToast('บันทึกใบสั่งตลาดลงประวัติแล้ว');
      setActiveTab('history');
    } finally {
      setSavingOrder(false);
    }
  }

  // History handlers
  async function handleLoadOrderLines(orderId: string) {
    if (!isTeamMode) return;
    setExpandedHistoryOrderId(orderId);
  }

  async function handleToggleLineChecked(
    orderId: string,
    lineId: string,
    checked: boolean,
  ) {
    if (isTeamMode && user) {
      await toggleTeamOrderLineChecked({
        teamId: activeTeamId,
        uid: user.uid,
        orderId,
        lineId,
        checked,
      });
      return;
    }

    setLocalOrders((prev) =>
      prev.map((o) =>
        o.id === orderId && o.lines
          ? {
              ...o,
              lines: o.lines.map((l) => (l.id === lineId ? { ...l, checked } : l)),
            }
          : o,
      ),
    );
  }

  async function handleChangeOrderStatus(orderId: string, status: OrderStatus) {
    if (isTeamMode && user) {
      await changeTeamOrderStatus({
        teamId: activeTeamId,
        uid: user.uid,
        orderId,
        status,
      });
      showToast('อัปเดตสถานะใบสั่งแล้ว');
      return;
    }

    setLocalOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o)),
    );
    showToast('อัปเดตสถานะใบสั่งแล้ว');
  }

  function handleRepeatOrder(order: SavedOrder, lines: SavedOrderLine[]) {
    if (isTeamMode && user) {
      void repeatTeamOrderToCart({
        teamId: activeTeamId,
        uid: user.uid,
        displayName: currentUserDisplayName,
        lines,
        orderNote: order.note || '',
      }).then(() => {
        setActiveTab('order');
        showToast(`โหลดรายการซ้ำ ${lines.length} รายการเข้าใบสั่งทีมวันนี้แล้ว`);
      });
      return;
    }

    const nextCart: Record<string, CartLine> = {};
    for (const l of lines) {
      nextCart[l.itemId] = {
        itemId: l.itemId,
        itemName: l.itemName,
        categoryId: l.categoryId,
        categoryName: l.categoryName,
        qty: l.qty,
        unit: l.unit,
        note: l.note,
      };
    }
    setLocalCart(nextCart);
    setLocalOrderDate(getTodayIso());
    setLocalOrderNote(order.note || '');
    setActiveTab('order');
    showToast(`โหลดรายการซ้ำ ${lines.length} รายการเข้าใบสั่งวันนี้แล้ว`);
  }

  async function handleDeleteOrder(orderId: string) {
    if (isTeamMode) {
      await deleteTeamOrder(activeTeamId, orderId);
      showToast('ลบใบสั่งตลาดแล้ว');
      return;
    }

    setLocalOrders((prev) => prev.filter((o) => o.id !== orderId));
    showToast('ลบใบสั่งตลาดแล้ว');
  }

  function handleOpenOrderFromTopBar() {
    setActiveTab('order');
    if (window.innerWidth < 1024) {
      setMobileCartOpen(true);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const orderHeadingTitle = teamInfo ? `ใบสั่งตลาด ${teamInfo.name}` : 'ใบสั่งตลาด ครัวร้อน';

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
        teamName={isTeamMode ? teamInfo?.name ?? 'ทีมครัว' : null}
        memberCount={isTeamMode ? teamMembers.length : 0}
        onOpenTeam={() => setTeamModalOpen(true)}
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
                    title: orderHeadingTitle,
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                onPrint={() =>
                  triggerPrint({
                    title: orderHeadingTitle,
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                savingOrder={savingOrder}
                exportingImage={exportingImage}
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
            onToggleLineChecked={handleToggleLineChecked}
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
                  title: orderHeadingTitle,
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              onPrint={() =>
                triggerPrint({
                  title: orderHeadingTitle,
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              savingOrder={savingOrder}
              exportingImage={exportingImage}
              copied={copied}
              onCloseDrawer={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Team Collaboration Modal */}
      {teamModalOpen && (
        <TeamModal
          user={user}
          authReady={authReady}
          team={isTeamMode ? teamInfo : null}
          members={teamMembers}
          initialInviteCode={pendingInviteCode}
          onClose={() => setTeamModalOpen(false)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onCreateTeam={handleCreateTeam}
          onJoinTeam={handleJoinTeam}
          onRenameTeam={handleRenameTeam}
          onRemoveMember={handleRemoveMember}
          onLeaveTeam={handleLeaveTeam}
          onCopyInviteCode={async (code) => {
            await copyText(code);
            showToast(`คัดลอกรหัสทีม ${code} แล้ว`);
          }}
          onCopyInviteLink={async (code) => {
            const url = `${window.location.origin}${window.location.pathname}?team=${code}`;
            await copyText(url);
            showToast('คัดลอกลิงก์เชิญเข้าร่วมทีมแล้ว');
          }}
        />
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
