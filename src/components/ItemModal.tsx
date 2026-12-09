import { useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import { COMMON_UNITS } from '../data/defaults';
import type { Category, IngredientItem } from '../types';
import { LIMITS, sanitizeText } from '../utils/validation';

interface ItemModalProps {
  categories: Category[];
  item?: IngredientItem | null;
  defaultCategoryId?: string;
  onClose: () => void;
  onSave: (data: {
    name: string;
    categoryId: string;
    unit: string;
    defaultQty: number;
    note: string;
  }) => Promise<void>;
  onDelete?: (itemId: string) => Promise<void>;
}

export function ItemModal({
  categories,
  item,
  defaultCategoryId,
  onClose,
  onSave,
  onDelete,
}: ItemModalProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [categoryId, setCategoryId] = useState(
    item?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? '',
  );
  const [unit, setUnit] = useState(item?.unit ?? 'กก.');
  const [note, setNote] = useState(item?.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = sanitizeText(name, LIMITS.ITEM_NAME_MAX);
    const cleanUnit = sanitizeText(unit, LIMITS.UNIT_MAX);
    const cleanNote = sanitizeText(note, LIMITS.ITEM_NOTE_MAX);

    if (!cleanName) {
      setError('กรุณากรอกชื่อวัตถุดิบหรือสินค้า');
      return;
    }
    if (!categoryId) {
      setError('กรุณาเลือกหมวดหมู่');
      return;
    }
    if (!cleanUnit) {
      setError('กรุณาระบุหน่วยนับ เช่น กก., แพ็ค, ถุง');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onSave({
        name: cleanName,
        categoryId,
        unit: cleanUnit,
        defaultQty: item?.defaultQty ?? 1,
        note: cleanNote,
      });
      onClose();
    } catch {
      setError('ไม่สามารถบันทึกสินค้าได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!item || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(item.id);
      onClose();
    } catch {
      setError('ไม่สามารถลบสินค้าได้ กรุณาลองใหม่อีกครั้ง');
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 id="item-modal-title" className="font-display text-lg font-semibold text-zinc-900">
            {item ? 'แก้ไขรายการสินค้า' : 'เพิ่มสินค้าใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label htmlFor="item-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
              ชื่อวัตถุดิบ / สินค้า <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-name"
              type="text"
              autoFocus
              required
              maxLength={LIMITS.ITEM_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น สันคอหมู, ผักชีฝรั่ง, น้ำมันงา..."
              className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {/* Category */}
          <div>
            <label htmlFor="item-cat" className="block text-sm font-medium text-zinc-800 mb-1.5">
              หมวดหมู่ <span className="text-rose-600">*</span>
            </label>
            <select
              id="item-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Unit */}
          <div>
            <label htmlFor="item-unit" className="block text-sm font-medium text-zinc-800 mb-1.5">
              หน่วยนับ <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-unit"
              type="text"
              required
              maxLength={LIMITS.UNIT_MAX}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="กก., แพ็ค, ถุง..."
              className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {/* Quick Unit Buttons */}
          <div>
            <p className="text-xs text-zinc-500 mb-1.5">เลือกหน่วยนับที่ใช้บ่อย:</p>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                    unit === u
                      ? 'bg-emerald-800 text-white border-emerald-800'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Note */}
          <div>
            <label htmlFor="item-note" className="block text-sm font-medium text-zinc-800 mb-1.5">
              หมายเหตุประจำ (ไม่บังคับ)
            </label>
            <input
              id="item-note"
              type="text"
              maxLength={LIMITS.ITEM_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ไซซ์ 30-40 ตัว/กก., เอาไม่ติดมัน..."
              className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {/* Delete confirm inside edit mode */}
          {item && onDelete && confirmDelete && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-rose-900">
                ยืนยันลบ &ldquo;{item.name}&rdquo;?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs bg-white border border-zinc-200 text-zinc-700 rounded cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="px-2.5 py-1 text-xs bg-rose-700 hover:bg-rose-800 text-white rounded cursor-pointer"
                >
                  ลบเลย
                </button>
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-between gap-2.5 border-t border-zinc-100">
            {item && onDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ลบสินค้า</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200/80 rounded-lg transition-colors cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg transition-colors cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : item ? 'บันทึก' : 'เพิ่มสินค้า'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
