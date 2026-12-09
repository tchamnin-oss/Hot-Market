import { useCallback, useEffect, useMemo, useState } from 'react';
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
  generateSafeId,
  getTodayIso,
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
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Catalog & order history persisted locally (no login required)
  const [categories, setCategories] = useState<Category[]>(() => {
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

  const [items, setItems] = useState<IngredientItem[]>(() => {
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

  const [orders, setOrders] = useState<SavedOrder[]>(() =>
    loadLocal(LS_KEYS.ORDERS, []),
  );

  // Active daily order draft
  const [cart, setCart] = useState<Record<string, CartLine>>(() => {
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

  const [orderDate, setOrderDate] = useState<string>(() =>
    loadLocal(LS_KEYS.DATE, getTodayIso()),
  );
  const [orderNote, setOrderNote] = useState<string>(() =>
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

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.CATEGORIES, JSON.stringify(categories));
    } catch {
      // ignore storage quota errors
    }
  }, [categories]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.ITEMS, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.ORDERS, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.CART, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.DATE, JSON.stringify(orderDate));
    } catch {
      // ignore
    }
  }, [orderDate]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.NOTE, JSON.stringify(orderNote));
    } catch {
      // ignore
    }
  }, [orderNote]);

  const cartLines = useMemo(() => Object.values(cart), [cart]);

  // Keep selectedCategoryId valid if a category is deleted
  useEffect(() => {
    if (
      selectedCategoryId &&
      !categories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId('');
    }
  }, [categories, selectedCategoryId]);

  // Category CRUD
  async function handleSaveCategory(data: {
    name: string;
    description: string;
    imageUrl: string;
    colorTone: ColorTone;
  }) {
    if (editingCategory) {
      setCategories((prev) =>
        prev.map((c) => (c.id === editingCategory.id ? { ...c, ...data } : c)),
      );
      setCart((prev) => {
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
        categories.length > 0
          ? Math.min(
              Math.max(...categories.map((c) => c.sortOrder)) + 1,
              LIMITS.SORT_ORDER_CAT_MAX,
            )
          : 0;
      const newId = generateSafeId('cat');
      setCategories((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
      showToast(`เพิ่มหมวดหมู่ "${data.name}" แล้ว`);
    }
  }

  async function handleDeleteCategory(catId: string, moveItemsToCatId: string | null) {
    const targetCatName =
      categories.find((c) => c.id === moveItemsToCatId)?.name ?? 'อื่นๆ';

    setCategories((prev) => prev.filter((c) => c.id !== catId));
    if (moveItemsToCatId) {
      setItems((prev) =>
        prev.map((it) =>
          it.categoryId === catId ? { ...it, categoryId: moveItemsToCatId } : it,
        ),
      );
    } else {
      setItems((prev) => prev.filter((it) => it.categoryId !== catId));
    }

    setCart((prev) => {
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

    if (editingItem) {
      setItems((prev) =>
        prev.map((it) => (it.id === editingItem.id ? { ...it, ...data } : it)),
      );
      setCart((prev) => {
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
      const catItems = items.filter((it) => it.categoryId === data.categoryId);
      const nextSort =
        catItems.length > 0
          ? Math.min(
              Math.max(...catItems.map((it) => it.sortOrder)) + 1,
              LIMITS.SORT_ORDER_ITEM_MAX,
            )
          : 0;
      const newId = generateSafeId('item');
      setItems((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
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
    const newId = generateSafeId('item');
    setItems((prev) => [...prev, { id: newId, ...data, sortOrder: nextSort }]);
    showToast(`เพิ่ม "${data.name}" เรียบร้อยแล้ว`);
  }

  async function handleDeleteItem(itemId: string) {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
    setCart((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    showToast('ลบรายการสินค้าแล้ว');
  }

  // Cart handlers
  function handleSetItemQty(item: IngredientItem, nextQty: number) {
    const safeQty = sanitizeOrderQty(nextQty);
    const catName =
      categories.find((c) => c.id === item.categoryId)?.name ?? 'อื่นๆ';
    setCart((prev) => {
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
    setCart((prev) => {
      const cur = prev[itemId];
      if (!cur) return prev;
      return {
        ...prev,
        [itemId]: { ...cur, qty: safeQty },
      };
    });
  }

  function handleUpdateCartLineNote(itemId: string, note: string) {
    setCart((prev) => {
      const cur = prev[itemId];
      if (!cur) return prev;
      return {
        ...prev,
        [itemId]: { ...cur, note: note.slice(0, LIMITS.ITEM_NOTE_MAX) },
      };
    });
  }

  function handleRemoveCartLine(itemId: string) {
    setCart((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  function handleClearCart() {
    setCart({});
    setOrderNote('');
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
      title: 'ใบสั่งตลาด ครัวร้อน',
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
      const orderId = generateSafeId('ord');
      const cleanDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(orderDate)
        ? orderDate
        : getTodayIso();
      const title = sanitizeText(
        `ใบสั่งตลาด ${formatThaiDate(cleanDate)}`,
        LIMITS.ORDER_TITLE_MAX,
      );
      const cleanNote = sanitizeText(orderNote, LIMITS.ORDER_NOTE_MAX);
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
      setOrders((prev) => [saved, ...prev]);
      setCart({});
      setOrderNote('');
      setMobileCartOpen(false);
      showToast('บันทึกใบสั่งตลาดลงประวัติแล้ว');
      setActiveTab('history');
    } finally {
      setSavingOrder(false);
    }
  }

  // History handlers
  async function handleLoadOrderLines() {
    // Lines are already stored inline in local history
  }

  async function handleToggleLineChecked(
    orderId: string,
    lineId: string,
    checked: boolean,
  ) {
    setOrders((prev) =>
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
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o)),
    );
    showToast('อัปเดตสถานะใบสั่งแล้ว');
  }

  function handleRepeatOrder(order: SavedOrder, lines: SavedOrderLine[]) {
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
    setCart(nextCart);
    setOrderDate(getTodayIso());
    setOrderNote(order.note || '');
    setActiveTab('order');
    showToast(`โหลดรายการซ้ำ ${lines.length} รายการเข้าใบสั่งวันนี้แล้ว`);
  }

  async function handleDeleteOrder(orderId: string) {
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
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
                onChangeDate={setOrderDate}
                onChangeOrderNote={setOrderNote}
                onUpdateQty={handleUpdateCartQty}
                onUpdateLineNote={handleUpdateCartLineNote}
                onRemoveLine={handleRemoveCartLine}
                onClearAll={handleClearCart}
                onCopyLine={handleCopyCurrentOrder}
                onSaveOrder={handleSaveOrder}
                onSaveImage={() =>
                  handleExportImage({
                    title: 'ใบสั่งตลาด ครัวร้อน',
                    orderDate,
                    orderNote,
                    lines: cartLines,
                  })
                }
                onPrint={() =>
                  triggerPrint({
                    title: 'ใบสั่งตลาด ครัวร้อน',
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
            loadingLinesFor={null}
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
              onChangeDate={setOrderDate}
              onChangeOrderNote={setOrderNote}
              onUpdateQty={handleUpdateCartQty}
              onUpdateLineNote={handleUpdateCartLineNote}
              onRemoveLine={handleRemoveCartLine}
              onClearAll={handleClearCart}
              onCopyLine={handleCopyCurrentOrder}
              onSaveOrder={handleSaveOrder}
              onSaveImage={() =>
                handleExportImage({
                  title: 'ใบสั่งตลาด ครัวร้อน',
                  orderDate,
                  orderNote,
                  lines: cartLines,
                })
              }
              onPrint={() =>
                triggerPrint({
                  title: 'ใบสั่งตลาด ครัวร้อน',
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
