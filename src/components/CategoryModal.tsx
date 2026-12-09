import { useState, type FormEvent } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { CATEGORY_IMAGE_PRESETS, COLOR_TONE_OPTIONS } from '../data/defaults';
import type { Category, ColorTone } from '../types';
import { LIMITS, isValidImageUrl, sanitizeText } from '../utils/validation';
import { CategoryImage } from './CategoryImage';

interface CategoryModalProps {
  category?: Category | null;
  otherCategories?: Category[];
  itemCount?: number;
  onClose: () => void;
  onSave: (data: {
    name: string;
    description: string;
    imageUrl: string;
    colorTone: ColorTone;
  }) => Promise<void>;
  onDelete?: (catId: string, moveItemsToCatId: string | null) => Promise<void>;
}

export function CategoryModal({
  category,
  otherCategories = [],
  itemCount = 0,
  onClose,
  onSave,
  onDelete,
}: CategoryModalProps) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [imageUrl, setImageUrl] = useState(
    category?.imageUrl ?? CATEGORY_IMAGE_PRESETS[0].url,
  );
  const [customUrl, setCustomUrl] = useState(
    category?.imageUrl && category.imageUrl.startsWith('https://')
      ? category.imageUrl
      : '',
  );
  const [colorTone, setColorTone] = useState<ColorTone>(category?.colorTone ?? 'emerald');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveTargetId, setMoveTargetId] = useState(otherCategories[0]?.id ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleConfirmDelete() {
    if (!category || !onDelete) return;
    setSaving(true);
    try {
      const target =
        itemCount > 0 && otherCategories.length > 0 && moveTargetId !== '__delete__'
          ? moveTargetId
          : null;
      await onDelete(category.id, target);
      onClose();
    } catch {
      setError('ไม่สามารถลบหมวดหมู่ได้ กรุณาลองใหม่อีกครั้ง');
      setSaving(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = sanitizeText(name, LIMITS.CATEGORY_NAME_MAX);
    const cleanDesc = sanitizeText(description, LIMITS.CATEGORY_DESC_MAX);
    const chosenUrl = (customUrl.trim() || imageUrl).trim();

    if (!cleanName) {
      setError('กรุณากรอกชื่อหมวดหมู่');
      return;
    }
    if (!isValidImageUrl(chosenUrl)) {
      setError('ลิงก์รูปภาพต้องขึ้นต้นด้วย https:// และยาวไม่เกิน 500 ตัวอักษร');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onSave({
        name: cleanName,
        description: cleanDesc,
        imageUrl: chosenUrl,
        colorTone,
      });
      onClose();
    } catch {
      setError('ไม่สามารถบันทึกหมวดหมู่ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  }

  const previewUrl = customUrl.trim() || imageUrl;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 id="cat-modal-title" className="font-display text-lg font-semibold text-zinc-900">
            {category ? 'แก้ไขหมวดหมู่' : 'เพิ่มหมวดหมู่ใหม่'}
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

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {/* Live Card Preview */}
          <div className="relative aspect-[16/7] w-full rounded-xl overflow-hidden border border-zinc-200">
            <CategoryImage
              src={isValidImageUrl(previewUrl) ? previewUrl : ''}
              alt={name || 'ตัวอย่างภาพหมวดหมู่'}
              tone={colorTone}
              className="w-full h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4">
              <p className="font-display text-lg font-semibold text-white truncate">
                {name.trim() || 'ชื่อหมวดหมู่'}
              </p>
              <p className="text-xs text-white/80 truncate mt-0.5">
                {description.trim() || 'คำอธิบายสั้นๆ ของหมวดหมู่นี้'}
              </p>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label htmlFor="cat-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
              ชื่อหมวดหมู่ <span className="text-rose-600">*</span>
            </label>
            <input
              id="cat-name"
              type="text"
              autoFocus
              required
              maxLength={LIMITS.CATEGORY_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น อาหารทะเล, เบเกอรี่, เครื่องดื่ม..."
              className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="cat-desc" className="block text-sm font-medium text-zinc-800 mb-1.5">
              คำอธิบายสั้นๆ (ไม่บังคับ)
            </label>
            <input
              id="cat-desc"
              type="text"
              maxLength={LIMITS.CATEGORY_DESC_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="เช่น กุ้ง ปลา หมึก หอยสดประจำวัน"
              className="w-full h-11 px-3.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {/* Preset Photos */}
          <div>
            <p className="text-sm font-medium text-zinc-800 mb-2">เลือกภาพปกหมวดหมู่</p>
            <div className="grid grid-cols-3 gap-2.5">
              {CATEGORY_IMAGE_PRESETS.map((preset) => {
                const active = !customUrl.trim() && imageUrl === preset.url;
                return (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setCustomUrl('');
                      setImageUrl(preset.url);
                      setColorTone(preset.tone);
                    }}
                    className={`relative aspect-[4/3] rounded-lg overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                      active ? 'ring-2 ring-emerald-800 ring-offset-1' : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    <CategoryImage
                      src={preset.url}
                      alt={preset.label}
                      tone={preset.tone}
                      className="w-full h-full"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <span className="absolute inset-x-1.5 bottom-1 text-[11px] font-medium text-white truncate">
                      {preset.label}
                    </span>
                    {active && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomUrl('');
                setImageUrl('');
              }}
              className={`mt-2 text-xs font-medium cursor-pointer ${
                !customUrl.trim() && imageUrl === ''
                  ? 'text-emerald-800 underline'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              ใช้พื้นหลังสีเรียบแทนรูปภาพ
            </button>
          </div>

          {/* Fallback color tone */}
          <div>
            <p className="text-xs font-medium text-zinc-600 mb-2">โทนสีสำรอง (กรณีไม่ใช้รูปภาพ)</p>
            <div className="flex flex-wrap gap-2">
              {COLOR_TONE_OPTIONS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setColorTone(t.value)}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-colors cursor-pointer ${
                    colorTone === t.value
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Custom HTTPS URL */}
          <div>
            <label htmlFor="cat-url" className="block text-xs font-medium text-zinc-600 mb-1.5">
              หรือวางลิงก์รูปภาพเอง (https://...)
            </label>
            <input
              id="cat-url"
              type="url"
              maxLength={LIMITS.IMAGE_URL_MAX}
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://example.com/photo.jpg"
              className="w-full h-10 px-3 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
            />
          </div>

          {category && onDelete && confirmDelete && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg space-y-2.5">
              <p className="text-xs font-semibold text-rose-950">
                ยืนยันลบหมวดหมู่ &ldquo;{category.name}&rdquo;?
              </p>
              {itemCount > 0 && otherCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-rose-900">
                  <span>วัตถุดิบ {itemCount} รายการในหมวดนี้:</span>
                  <select
                    value={moveTargetId}
                    onChange={(e) => setMoveTargetId(e.target.value)}
                    className="bg-white border border-rose-200 rounded px-2 py-1 text-xs text-zinc-900"
                  >
                    {otherCategories.map((oc) => (
                      <option key={oc.id} value={oc.id}>
                        ย้ายไปหมวด &ldquo;{oc.name}&rdquo;
                      </option>
                    ))}
                    <option value="__delete__">ลบวัตถุดิบทั้งหมดในหมวดนี้ด้วย</option>
                  </select>
                </div>
              )}
              {itemCount > 0 && otherCategories.length === 0 && (
                <p className="text-xs text-rose-900">
                  วัตถุดิบทั้ง {itemCount} รายการในหมวดนี้จะถูกลบออกด้วย
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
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
                  onClick={handleConfirmDelete}
                  className="px-2.5 py-1 text-xs bg-rose-700 hover:bg-rose-800 text-white rounded cursor-pointer"
                >
                  ลบเลย
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-2.5 border-t border-zinc-100">
            {category && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  setMoveTargetId(otherCategories[0]?.id ?? '');
                  setConfirmDelete(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>ลบหมวดหมู่</span>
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
                {saving ? 'กำลังบันทึก...' : category ? 'บันทึกการแก้ไข' : 'เพิ่มหมวดหมู่'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
