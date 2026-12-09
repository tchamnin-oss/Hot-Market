import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, IngredientItem } from '../types';
import { formatQty } from '../utils/validation';
import { CategoryImage } from './CategoryImage';

interface ManageViewProps {
  categories: Category[];
  items: IngredientItem[];
  onOpenNewCategory: () => void;
  onOpenEditCategory: (cat: Category) => void;
  onDeleteCategory: (catId: string, moveItemsToCatId: string | null) => Promise<void>;
  onMoveCategory: (catId: string, direction: 'up' | 'down') => Promise<void>;
  onOpenNewItem: (defaultCategoryId?: string) => void;
  onOpenEditItem: (item: IngredientItem) => void;
  onDeleteItem: (itemId: string) => Promise<void>;
}

export function ManageView({
  categories,
  items,
  onOpenNewCategory,
  onOpenEditCategory,
  onDeleteCategory,
  onMoveCategory,
  onOpenNewItem,
  onOpenEditItem,
  onDeleteItem,
}: ManageViewProps) {
  const [subTab, setSubTab] = useState<'categories' | 'items'>('categories');
  const [filterCatId, setFilterCatId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<string>('');
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const itemCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.categoryId, (map.get(item.categoryId) || 0) + 1);
    }
    return map;
  }, [items]);

  const catNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (filterCatId !== 'all' && it.categoryId !== filterCatId) return false;
        if (!q) return true;
        return (
          it.name.toLowerCase().includes(q) ||
          it.unit.toLowerCase().includes(q) ||
          it.note.toLowerCase().includes(q) ||
          (catNameMap.get(it.categoryId) || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'th'));
  }, [items, filterCatId, search, catNameMap]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header & Sub-tab Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
            จัดการหมวดหมู่และรายการสินค้า
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            เพิ่ม ลบ แก้ไข และจัดเรียงลำดับหมวดหมู่หรือวัตถุดิบที่ใช้สั่งตลาดเป็นประจำ
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/70 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              subTab === 'categories'
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            หมวดหมู่ ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('items')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
              subTab === 'items'
                ? 'bg-white text-zinc-900 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            รายการสินค้า ({items.length})
          </button>
        </div>
      </div>

      {/* Categories Panel */}
      {subTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-500">
              กดลูกศรขึ้น/ลง เพื่อจัดลำดับการแสดงผลในหน้าสั่งตลาดและในข้อความ LINE
            </p>
            <button
              type="button"
              onClick={onOpenNewCategory}
              className="flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              <span>เพิ่มหมวดหมู่</span>
            </button>
          </div>

          {categories.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl py-14 text-center">
              <p className="text-sm font-medium text-zinc-700">ยังไม่มีหมวดหมู่</p>
              <p className="text-xs text-zinc-500 mt-1">
                กดปุ่ม &ldquo;เพิ่มหมวดหมู่&rdquo; เพื่อเริ่มต้นสร้างหมวดหมู่วัตถุดิบ
              </p>
            </div>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100 overflow-hidden">
              {categories.map((cat, index) => {
                const count = itemCountByCat.get(cat.id) || 0;
                const isConfirming = deletingCatId === cat.id;
                const otherCats = categories.filter((c) => c.id !== cat.id);

                return (
                  <div key={cat.id} className="p-4 sm:p-5">
                    <div className="flex items-center gap-4">
                      {/* Thumbnail */}
                      <div className="w-20 sm:w-24 aspect-[4/3] rounded-lg overflow-hidden shrink-0 border border-zinc-200">
                        <CategoryImage
                          src={cat.imageUrl}
                          alt={cat.name}
                          tone={cat.colorTone}
                          className="w-full h-full"
                        />
                      </div>

                      {/* Info */}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-semibold text-zinc-900 truncate">
                          {cat.name}
                        </h3>
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">
                          {cat.description || 'ไม่มีคำอธิบาย'}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs tabular-nums">
                          <button
                            type="button"
                            onClick={() => {
                              setFilterCatId(cat.id);
                              setSubTab('items');
                            }}
                            className="font-medium text-emerald-800 hover:underline cursor-pointer"
                          >
                            ดู/แก้ไขวัตถุดิบ ({count})
                          </button>
                          <span aria-hidden="true" className="text-zinc-300">·</span>
                          <button
                            type="button"
                            onClick={() => onOpenNewItem(cat.id)}
                            className="font-medium text-zinc-600 hover:text-zinc-900 hover:underline cursor-pointer"
                          >
                            + เพิ่มวัตถุดิบในหมวดนี้
                          </button>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0 || busyId === cat.id}
                          onClick={async () => {
                            setBusyId(cat.id);
                            try {
                              await onMoveCategory(cat.id, 'up');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={`เลื่อน ${cat.name} ขึ้น`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={index === categories.length - 1 || busyId === cat.id}
                          onClick={async () => {
                            setBusyId(cat.id);
                            try {
                              await onMoveCategory(cat.id, 'down');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={`เลื่อน ${cat.name} ลง`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEditCategory(cat)}
                          aria-label={`แก้ไขหมวดหมู่ ${cat.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-600 hover:text-emerald-900 hover:bg-emerald-50 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingCatId(cat.id);
                            setMoveTargetId(otherCats[0]?.id ?? '');
                          }}
                          aria-label={`ลบหมวดหมู่ ${cat.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Delete Confirmation */}
                    {isConfirming && (
                      <div className="mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-rose-950 space-y-1.5">
                          <p className="font-semibold">
                            ยืนยันลบหมวดหมู่ &ldquo;{cat.name}&rdquo;?
                          </p>
                          {count > 0 && otherCats.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span>สินค้า {count} รายการในหมวดนี้:</span>
                              <select
                                value={moveTargetId}
                                onChange={(e) => setMoveTargetId(e.target.value)}
                                className="bg-white border border-rose-200 rounded px-2 py-1 text-xs text-zinc-900"
                              >
                                {otherCats.map((oc) => (
                                  <option key={oc.id} value={oc.id}>
                                    ย้ายไปหมวด &ldquo;{oc.name}&rdquo;
                                  </option>
                                ))}
                                <option value="__delete__">ลบสินค้าทั้งหมดในหมวดนี้ด้วย</option>
                              </select>
                            </div>
                          )}
                          {count > 0 && otherCats.length === 0 && (
                            <p>สินค้าทั้ง {count} รายการในหมวดนี้จะถูกลบออกด้วย</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDeletingCatId(null)}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-zinc-200 text-zinc-700 rounded-md hover:bg-zinc-50 cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            disabled={busyId === cat.id}
                            onClick={async () => {
                              setBusyId(cat.id);
                              try {
                                const target =
                                  count > 0 &&
                                  otherCats.length > 0 &&
                                  moveTargetId !== '__delete__'
                                    ? moveTargetId
                                    : null;
                                await onDeleteCategory(cat.id, target);
                                setDeletingCatId(null);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-medium bg-rose-700 hover:bg-rose-800 text-white rounded-md cursor-pointer"
                          >
                            {busyId === cat.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Items Panel */}
      {subTab === 'items' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
              <select
                value={filterCatId}
                onChange={(e) => setFilterCatId(e.target.value)}
                aria-label="กรองตามหมวดหมู่"
                className="h-10 px-3 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-800"
              >
                <option value="all">ทุกหมวดหมู่ ({items.length})</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({itemCountByCat.get(c.id) || 0})
                  </option>
                ))}
              </select>

              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อสินค้า..."
                  className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="ล้างคำค้นหา"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={categories.length === 0}
              onClick={() =>
                onOpenNewItem(filterCatId === 'all' ? categories[0]?.id : filterCatId)
              }
              className="h-10 flex items-center justify-center gap-1.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มสินค้า</span>
            </button>
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl py-14 text-center">
              <p className="text-sm font-medium text-zinc-700">ไม่พบรายการสินค้า</p>
              <p className="text-xs text-zinc-500 mt-1">
                ลองเปลี่ยนหมวดหมู่ คำค้นหา หรือกดเพิ่มสินค้าใหม่
              </p>
            </div>
          ) : (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                      <th className="py-3 px-4 sm:px-5">ชื่อสินค้า</th>
                      <th className="py-3 px-3">หมวดหมู่</th>
                      <th className="py-3 px-3 text-right">สั่งปกติ</th>
                      <th className="py-3 px-3 hidden md:table-cell">หมายเหตุ</th>
                      <th className="py-3 px-4 sm:px-5 text-right w-28">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 text-sm">
                    {filteredItems.map((it) => {
                      const isConfirming = deletingItemId === it.id;
                      return (
                        <tr key={it.id} className="hover:bg-zinc-50/60 transition-colors">
                          <td className="py-3 px-4 sm:px-5 font-medium text-zinc-900">
                            {it.name}
                          </td>
                          <td className="py-3 px-3 text-xs text-zinc-600 whitespace-nowrap">
                            {catNameMap.get(it.categoryId) || '—'}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-zinc-800 whitespace-nowrap">
                            {formatQty(it.defaultQty)} {it.unit}
                          </td>
                          <td className="py-3 px-3 text-xs text-zinc-500 hidden md:table-cell max-w-[200px] truncate">
                            {it.note || '—'}
                          </td>
                          <td className="py-3 px-4 sm:px-5 text-right whitespace-nowrap">
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDeletingItemId(null)}
                                  className="px-2 py-1 text-xs bg-zinc-100 text-zinc-700 rounded cursor-pointer"
                                >
                                  ไม่
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === it.id}
                                  onClick={async () => {
                                    setBusyId(it.id);
                                    try {
                                      await onDeleteItem(it.id);
                                      setDeletingItemId(null);
                                    } finally {
                                      setBusyId(null);
                                    }
                                  }}
                                  className="px-2 py-1 text-xs bg-rose-700 text-white rounded cursor-pointer"
                                >
                                  ลบ
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenEditItem(it)}
                                  aria-label={`แก้ไข ${it.name}`}
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-emerald-900 hover:bg-emerald-50 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingItemId(it.id)}
                                  aria-label={`ลบ ${it.name}`}
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
