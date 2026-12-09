import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { COMMON_UNITS } from '../data/defaults';
import type { CartLine, Category, IngredientItem } from '../types';
import { LIMITS, formatQty, sanitizeText } from '../utils/validation';
import { CategoryImage } from './CategoryImage';

interface OrderViewProps {
  categories: Category[];
  items: IngredientItem[];
  cart: Record<string, CartLine>;
  selectedCategoryId: string; // '' when none selected, or category.id
  searchQuery: string;
  onSelectCategory: (id: string) => void;
  onChangeSearch: (q: string) => void;
  onSetItemQty: (item: IngredientItem, nextQty: number) => void;
  onRemoveLine: (itemId: string) => void;
  onOpenNewItem: (defaultCategoryId?: string) => void;
  onOpenEditItem: (item: IngredientItem) => void;
  onDeleteItem: (itemId: string) => Promise<void>;
  onQuickAddItem: (data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  }) => Promise<void>;
  onOpenNewCategory: () => void;
  onOpenEditCategory: (cat: Category) => void;
}

export function OrderView({
  categories,
  items,
  cart,
  selectedCategoryId,
  searchQuery,
  onSelectCategory,
  onChangeSearch,
  onSetItemQty,
  onRemoveLine,
  onOpenNewItem,
  onOpenEditItem,
  onDeleteItem,
  onQuickAddItem,
  onOpenNewCategory,
  onOpenEditCategory,
}: OrderViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickUnit, setQuickUnit] = useState('กก.');
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});
  const itemsSectionRef = useRef<HTMLElement>(null);

  const activeCategory = categories.find((c) => c.id === selectedCategoryId) ?? null;
  const trimmedQuery = searchQuery.trim();
  const shouldShowItems = Boolean(activeCategory || trimmedQuery);

  const categoryStats = useMemo(() => {
    const counts = new Map<string, { total: number; selected: number }>();
    for (const cat of categories) {
      counts.set(cat.id, { total: 0, selected: 0 });
    }
    for (const item of items) {
      const entry = counts.get(item.categoryId);
      if (entry) {
        entry.total += 1;
        if (cart[item.id]) entry.selected += 1;
      }
    }
    return counts;
  }, [categories, items, cart]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    if (!shouldShowItems) return [];
    const q = trimmedQuery.toLowerCase();
    return items
      .filter((item) => {
        if (activeCategory && item.categoryId !== activeCategory.id) {
          return false;
        }
        if (q) {
          const catName = (categoryNameMap.get(item.categoryId) || '').toLowerCase();
          return (
            item.name.toLowerCase().includes(q) ||
            item.unit.toLowerCase().includes(q) ||
            item.note.toLowerCase().includes(q) ||
            catName.includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (!activeCategory && a.categoryId !== b.categoryId) {
          const ca = categories.findIndex((c) => c.id === a.categoryId);
          const cb = categories.findIndex((c) => c.id === b.categoryId);
          return ca - cb;
        }
        return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'th');
      });
  }, [shouldShowItems, items, activeCategory, trimmedQuery, categories, categoryNameMap]);

  function handleCategoryClick(catId: string) {
    if (selectedCategoryId === catId) {
      onSelectCategory('');
      return;
    }
    onSelectCategory(catId);
    onChangeSearch('');
    setConfirmDeleteId(null);
    setTimeout(() => {
      itemsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }

  async function handleQuickAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeCategory) return;
    const cleanName = sanitizeText(quickName, LIMITS.ITEM_NAME_MAX);
    if (!cleanName) return;
    await onQuickAddItem({
      name: cleanName,
      categoryId: activeCategory.id,
      unit: sanitizeText(quickUnit, LIMITS.UNIT_MAX) || 'กก.',
      defaultQty: 1,
      note: '',
    });
    setQuickName('');
  }

  function clearDraft(itemId: string) {
    setDraftQty((prev) => {
      if (!(itemId in prev)) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  function handleQtyChange(itemId: string, raw: string) {
    if (raw !== '' && !/^\d*\.?\d{0,2}$/.test(raw)) return;
    setDraftQty((prev) => ({ ...prev, [itemId]: raw }));
  }

  function handleConfirmOrder(item: IngredientItem) {
    const inCart = cart[item.id];
    const hasDraft = item.id in draftQty;
    const raw = hasDraft
      ? draftQty[item.id]
      : inCart && inCart.qty > 0
        ? formatQty(inCart.qty)
        : '';

    if (raw === '' || raw === '.') {
      onSetItemQty(item, 0);
      clearDraft(item.id);
      return;
    }

    const parsed = parseFloat(raw);
    const nextQty = Number.isNaN(parsed) || parsed <= 0 ? 0 : parsed;
    onSetItemQty(item, nextQty);
    clearDraft(item.id);
  }

  return (
    <div className="space-y-8">
      {/* Category Visual Grid */}
      <section aria-label="หมวดหมู่วัตถุดิบ">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 text-balance">
              เลือกหมวดหมู่วัตถุดิบ
            </h1>
            <p className="text-sm text-zinc-500 mt-1">
              แตะเลือกหมวดหมู่ กดสั่งได้เลย หรือกรอกจำนวนที่ต้องการ
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Quick Search across all categories */}
            <div className="relative flex-1 sm:w-52">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="ค้นหาวัตถุดิบ..."
                aria-label="ค้นหาวัตถุดิบ"
                className="w-full h-9 pl-9 pr-7 text-xs sm:text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearch('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenNewCategory}
              className="h-9 flex items-center gap-1.5 px-3.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>เพิ่มหมวดหมู่</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            const stats = categoryStats.get(cat.id) || { total: 0, selected: 0 };

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryClick(cat.id)}
                className={`group relative aspect-[4/3] w-full rounded-xl overflow-hidden text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 ${
                  isSelected
                    ? 'ring-2 ring-emerald-800 ring-offset-2 ring-offset-[#F6F7F6]'
                    : 'hover:-translate-y-0.5'
                }`}
              >
                <CategoryImage
                  src={cat.imageUrl}
                  alt={`หมวดหมู่ ${cat.name}`}
                  tone={cat.colorTone}
                  className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                />
                {/* Measured contrast scrim */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
                />

                {/* Selected indicator check */}
                {isSelected && (
                  <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-emerald-700 text-white flex items-center justify-center shadow-sm">
                    <Check className="w-4 h-4" strokeWidth={2.5} />
                  </div>
                )}

                {/* Title & clean unboxed metadata */}
                <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4">
                  <p className="font-display text-base sm:text-lg font-semibold text-white leading-tight truncate">
                    {cat.name}
                  </p>
                  <p className="text-xs text-white/85 mt-0.5 tabular-nums truncate">
                    {stats.total} รายการ
                    {stats.selected > 0 ? ` · เลือกแล้ว ${stats.selected}` : ''}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Ingredient List Section — shown ONLY when a category is selected or user is searching */}
      {shouldShowItems && (
        <section ref={itemsSectionRef} aria-label="รายการวัตถุดิบ">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200">
            <div className="min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="font-display text-lg font-semibold text-zinc-900">
                  {activeCategory
                    ? `หมวด: ${activeCategory.name}`
                    : `ผลการค้นหา "${trimmedQuery}"`}
                </h2>
                {activeCategory && (
                  <button
                    type="button"
                    onClick={() => onOpenEditCategory(activeCategory)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-emerald-900 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>แก้หมวดนี้</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                {activeCategory?.description
                  ? `${activeCategory.description} · ${filteredItems.length} รายการ`
                  : `พบ ${filteredItems.length} รายการ`}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => onOpenNewItem(activeCategory.id)}
                  className="h-9 flex items-center gap-1.5 px-3.5 text-xs sm:text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มใน{activeCategory.name}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('');
                  onChangeSearch('');
                }}
                className="h-9 px-3 text-xs font-medium text-zinc-600 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                ปิดรายการ
              </button>
            </div>
          </div>

          {/* Fast Inline Quick-Add Bar */}
          {activeCategory && (
            <form
              onSubmit={handleQuickAddSubmit}
              className="mt-3 bg-white border border-zinc-200 rounded-xl p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
            >
              <input
                type="text"
                maxLength={LIMITS.ITEM_NAME_MAX}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={`เพิ่มวัตถุดิบด่วนในหมวด ${activeCategory.name}...`}
                aria-label="ชื่อวัตถุดิบใหม่"
                className="flex-1 h-9 px-3 text-xs sm:text-[13px] bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800"
              />
              <div className="flex items-center gap-1.5">
                <select
                  value={quickUnit}
                  onChange={(e) => setQuickUnit(e.target.value)}
                  aria-label="หน่วยนับ"
                  className="h-9 px-2.5 text-xs sm:text-[13px] bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                >
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!quickName.trim()}
                  className="h-9 px-3 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:bg-zinc-100 disabled:text-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  + เพิ่มเลย
                </button>
              </div>
            </form>
          )}

          {/* Rows */}
          {filteredItems.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl mt-3 py-10 px-5 text-center">
              <p className="text-sm font-medium text-zinc-700">
                {trimmedQuery
                  ? `ไม่พบวัตถุดิบที่ตรงกับ "${trimmedQuery}"`
                  : `ยังไม่มีวัตถุดิบในหมวด ${activeCategory?.name ?? ''}`}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {trimmedQuery
                  ? 'ลองเปลี่ยนคำค้นหา หรือเลือกหมวดหมู่ด้านบน'
                  : 'พิมพ์ชื่อวัตถุดิบในช่องด้านบน หรือกดปุ่มเพิ่มเพื่อสร้างรายการใหม่'}
              </p>
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => onOpenNewItem(activeCategory.id)}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มวัตถุดิบแบบละเอียด</span>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-3 bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100 overflow-hidden">
              {filteredItems.map((item) => {
                const inCart = cart[item.id];
                const catName = categoryNameMap.get(item.categoryId) || '';
                const isConfirmingDelete = confirmDeleteId === item.id;
                const hasDraft = item.id in draftQty;
                const inputVal = hasDraft
                  ? draftQty[item.id]
                  : inCart && inCart.qty > 0
                    ? formatQty(inCart.qty)
                    : '';

                const parsedDraft = parseFloat(inputVal);
                const targetQty =
                  inputVal === '' || inputVal === '.' || Number.isNaN(parsedDraft) || parsedDraft <= 0
                    ? 0
                    : Math.round(parsedDraft * 100) / 100;
                const isDirty = Boolean(
                  hasDraft &&
                    ((inCart && Math.abs(targetQty - inCart.qty) > 0.0001) ||
                      (!inCart && targetQty > 0)),
                );

                const subtitleParts: string[] = [];
                if (!activeCategory && catName) subtitleParts.push(catName);
                if (item.note) subtitleParts.push(item.note);

                return (
                  <div
                    key={item.id}
                    className={`px-3 sm:px-4 py-2 sm:py-2.5 transition-colors ${
                      inCart ? 'bg-emerald-50/45' : 'hover:bg-zinc-50/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {/* Item Info */}
                      <div className="min-w-0 flex-1 pr-1">
                        <p className="text-[13px] sm:text-sm font-medium text-zinc-900 leading-snug line-clamp-2 sm:truncate">
                          {item.name}
                        </p>
                        {subtitleParts.length > 0 && (
                          <p className="text-[11px] text-zinc-500 leading-tight mt-0.5 truncate">
                            {subtitleParts.join(' · ')}
                          </p>
                        )}
                      </div>

                      {/* Edit / Delete + Qty Input + Order Button */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center pr-1 border-r border-zinc-200">
                          <button
                            type="button"
                            onClick={() => onOpenEditItem(item)}
                            title={`แก้ไข ${item.name}`}
                            aria-label={`แก้ไข ${item.name}`}
                            className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-emerald-900 hover:bg-emerald-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(isConfirmingDelete ? null : item.id)
                            }
                            title={`ลบ ${item.name}`}
                            aria-label={`ลบ ${item.name}`}
                            className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={inputVal}
                            placeholder="—"
                            onChange={(e) => handleQtyChange(item.id, e.target.value)}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmOrder(item);
                              }
                            }}
                            aria-label={`กรอกจำนวนสั่ง ${item.name} (${item.unit})`}
                            className={`w-12 sm:w-14 h-8 px-1.5 text-center text-xs sm:text-[13px] font-semibold tabular-nums rounded-md border transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-800 ${
                              isDirty
                                ? 'bg-white border-emerald-800 text-zinc-900'
                                : inCart
                                  ? 'bg-white border-emerald-600/60 text-emerald-950'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:bg-white'
                            }`}
                          />

                          <span className="w-9 sm:w-10 text-[11px] sm:text-xs text-zinc-500 truncate">
                            {item.unit}
                          </span>

                          {inCart && !isDirty ? (
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveLine(item.id);
                                clearDraft(item.id);
                              }}
                              title="กดเพื่อยกเลิกการสั่งรายการนี้"
                              className="h-8 min-w-[58px] sm:min-w-[68px] px-2 inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-medium text-emerald-900 bg-emerald-100 hover:bg-rose-100 hover:text-rose-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3 h-3 shrink-0" strokeWidth={2.5} />
                              <span>สั่งแล้ว</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleConfirmOrder(item)}
                              className="h-8 min-w-[58px] sm:min-w-[68px] px-2.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {inCart ? 'อัปเดต' : 'สั่ง'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline Delete Confirmation */}
                    {isConfirmingDelete && (
                      <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-2">
                        <span className="text-[11px] sm:text-xs font-medium text-rose-900 truncate">
                          ยืนยันลบ &ldquo;{item.name}&rdquo;?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] font-medium bg-white border border-zinc-200 text-zinc-700 rounded hover:bg-zinc-50 cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteItem(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 text-[11px] font-medium bg-rose-700 hover:bg-rose-800 text-white rounded cursor-pointer"
                          >
                            ลบ
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
