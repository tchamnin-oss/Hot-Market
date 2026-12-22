import { useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  ImageDown,
  Minus,
  Plus,
  Printer,
  Save,
  ShoppingBasket,
  Trash2,
  X,
} from 'lucide-react';
import type { CartLine, Category } from '../types';
import {
  LIMITS,
  formatQty,
  formatThaiDate,
  groupLinesByCategory,
} from '../utils/validation';

interface OrderPanelProps {
  lines: CartLine[];
  categories: Category[];
  orderDate: string;
  orderNote: string;
  onChangeDate: (date: string) => void;
  onChangeOrderNote: (note: string) => void;
  onUpdateQty: (itemId: string, nextQty: number) => void;
  onUpdateLineNote: (itemId: string, note: string) => void;
  onRemoveLine: (itemId: string) => void;
  onClearAll: () => void;
  onCopyLine: () => Promise<void>;
  onSaveOrder: () => Promise<void>;
  onSaveImage: () => Promise<void>;
  onSavePdf: () => Promise<void>;
  onPrint: () => void;
  savingOrder: boolean;
  exportingImage: boolean;
  exportingPdf: boolean;
  copied: boolean;
  onCloseDrawer?: () => void;
}

export function OrderPanel({
  lines,
  categories,
  orderDate,
  orderNote,
  onChangeDate,
  onChangeOrderNote,
  onUpdateQty,
  onUpdateLineNote,
  onRemoveLine,
  onClearAll,
  onCopyLine,
  onSaveOrder,
  onSaveImage,
  onSavePdf,
  onPrint,
  savingOrder,
  exportingImage,
  exportingPdf,
  copied,
  onCloseDrawer,
}: OrderPanelProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});

  const grouped = groupLinesByCategory(lines, categories);

  return (
    <div className="bg-white border border-zinc-200 rounded-xl flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-900">
            ใบสั่งตลาดประจำวัน
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
            {formatThaiDate(orderDate)} · {lines.length} รายการ
          </p>
        </div>
        <div className="flex items-center gap-2">
          {lines.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-xs text-zinc-500 hover:text-rose-700 px-2 py-1.5 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              ล้างทั้งหมด
            </button>
          )}
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="ปิดหน้าต่างใบสั่งตลาด"
              className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Clear Confirmation */}
      {confirmClear && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-rose-900">
            ล้างรายการที่เลือกทั้งหมด {lines.length} รายการ?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setConfirmClear(false);
              }}
              className="px-2.5 py-1 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer"
            >
              ยืนยันล้าง
            </button>
          </div>
        </div>
      )}

      {/* Date & Overall Note */}
      <div className="px-5 py-3 border-b border-zinc-100 bg-zinc-50/70 grid grid-cols-1 gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="order-date-input" className="text-xs font-medium text-zinc-600 shrink-0">
            วันที่สั่งซื้อ
          </label>
          <input
            id="order-date-input"
            type="date"
            value={orderDate}
            onChange={(e) => onChangeDate(e.target.value)}
            className="text-xs font-medium text-zinc-900 bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-800"
          />
        </div>
        <input
          type="text"
          value={orderNote}
          maxLength={LIMITS.ORDER_NOTE_MAX}
          onChange={(e) => onChangeOrderNote(e.target.value)}
          placeholder="หมายเหตุใบสั่ง เช่น ส่งก่อน 06:00 น. / รอบเช้า..."
          className="w-full text-xs text-zinc-800 placeholder:text-zinc-400 bg-white border border-zinc-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-800"
        />
      </div>

      {/* Grouped Item List */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {lines.length === 0 ? (
          <div className="py-14 text-center">
            <ShoppingBasket
              className="w-10 h-10 text-zinc-300 mx-auto mb-3"
              strokeWidth={1.4}
            />
            <p className="text-sm font-medium text-zinc-700">ยังไม่มีวัตถุดิบในใบสั่ง</p>
            <p className="text-xs text-zinc-500 mt-1 max-w-[220px] mx-auto leading-relaxed">
              เลือกหมวดหมู่ด้านซ้าย แล้วกดปุ่มสั่งเพื่อเพิ่มเข้าใบสั่งตลาดวันนี้
            </p>
          </div>
        ) : (
          grouped.map((section) => (
            <div key={section.categoryId}>
              <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-zinc-200">
                <h3 className="text-xs font-semibold text-zinc-700">
                  {section.categoryName}
                </h3>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {section.lines.length} รายการ
                </span>
              </div>
              <ul className="divide-y divide-zinc-100">
                {section.lines.map((line) => {
                  const step = line.qty > 0 && line.qty < 1 ? 0.5 : 1;
                  const isEditingNote = editingNoteId === line.itemId;
                  return (
                    <li key={line.itemId} className="py-2 first:pt-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium text-zinc-900 leading-snug">
                            {line.itemName}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[11px] text-zinc-500">
                            <span>{line.qty > 0 ? line.unit : 'ไม่ระบุจำนวน'}</span>
                            {line.note && !isEditingNote && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-zinc-600 truncate max-w-[120px]">{line.note}</span>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingNoteId(isEditingNote ? null : line.itemId)
                              }
                              className="text-emerald-800 hover:underline cursor-pointer shrink-0"
                            >
                              {isEditingNote ? 'เสร็จ' : line.note ? 'แก้หมายเหตุ' : '+ หมายเหตุ'}
                            </button>
                          </div>
                        </div>

                        {/* Compact Stepper */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={line.qty <= 0}
                            onClick={() => {
                              setDraftQty((prev) => {
                                if (!(line.itemId in prev)) return prev;
                                const nextDraft = { ...prev };
                                delete nextDraft[line.itemId];
                                return nextDraft;
                              });
                              const next = Math.round((line.qty - step) * 100) / 100;
                              onUpdateQty(line.itemId, next <= 0 ? 0 : next);
                            }}
                            aria-label={`ลดจำนวน ${line.itemName}`}
                            className="w-7 h-7 flex items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 disabled:text-zinc-300 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={
                              line.itemId in draftQty
                                ? draftQty[line.itemId]
                                : line.qty > 0
                                  ? formatQty(line.qty)
                                  : ''
                            }
                            placeholder="—"
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw !== '' && !/^\d*\.?\d{0,2}$/.test(raw)) return;
                              setDraftQty((prev) => ({ ...prev, [line.itemId]: raw }));
                              if (raw === '' || raw === '.') {
                                onUpdateQty(line.itemId, 0);
                                return;
                              }
                              const parsed = parseFloat(raw);
                              if (!Number.isNaN(parsed)) {
                                onUpdateQty(line.itemId, parsed);
                              }
                            }}
                            onBlur={() => {
                              setDraftQty((prev) => {
                                if (!(line.itemId in prev)) return prev;
                                const nextDraft = { ...prev };
                                delete nextDraft[line.itemId];
                                return nextDraft;
                              });
                            }}
                            onFocus={(e) => e.target.select()}
                            aria-label={`จำนวน ${line.itemName}`}
                            className="w-11 h-7 text-center text-xs font-semibold text-zinc-900 placeholder:text-zinc-400 tabular-nums border border-zinc-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setDraftQty((prev) => {
                                if (!(line.itemId in prev)) return prev;
                                const nextDraft = { ...prev };
                                delete nextDraft[line.itemId];
                                return nextDraft;
                              });
                              onUpdateQty(
                                line.itemId,
                                line.qty <= 0
                                  ? 1
                                  : Math.round((line.qty + step) * 100) / 100,
                              );
                            }}
                            aria-label={`เพิ่มจำนวน ${line.itemName}`}
                            className="w-7 h-7 flex items-center justify-center rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveLine(line.itemId)}
                            aria-label={`ลบ ${line.itemName}`}
                            className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditingNote && (
                        <input
                          type="text"
                          autoFocus
                          value={line.note}
                          maxLength={LIMITS.ITEM_NOTE_MAX}
                          onChange={(e) => onUpdateLineNote(line.itemId, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') setEditingNoteId(null);
                          }}
                          placeholder="เช่น ไม่ติดมัน / สุกกำลังดี / ยี่ห้อ..."
                          className="mt-2 w-full text-xs bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 text-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      {/* Bottom Actions */}
      <div className="p-4 border-t border-zinc-200 bg-white space-y-2.5">
        <button
          type="button"
          disabled={lines.length === 0}
          onClick={onCopyLine}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 disabled:text-zinc-500 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              <span>คัดลอกข้อความแล้ว พร้อมส่ง LINE</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>คัดลอกใบสั่งส่ง LINE</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={lines.length === 0 || exportingImage}
            onClick={onSaveImage}
            className="min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:bg-zinc-100 disabled:text-zinc-400 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <ImageDown className="w-3.5 h-3.5 shrink-0" />
            <span>{exportingImage ? 'กำลังสร้าง...' : 'เซฟรูปภาพ'}</span>
          </button>
          <button
            type="button"
            disabled={lines.length === 0 || exportingPdf}
            onClick={onSavePdf}
            className="min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 disabled:bg-zinc-100 disabled:text-zinc-400 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>{exportingPdf ? 'กำลังสร้าง...' : 'เซฟ PDF'}</span>
          </button>
          <button
            type="button"
            disabled={lines.length === 0 || savingOrder}
            onClick={onSaveOrder}
            className="min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200/80 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>{savingOrder ? 'กำลังบันทึก...' : 'บันทึกประวัติ'}</span>
          </button>
          <button
            type="button"
            disabled={lines.length === 0}
            onClick={onPrint}
            className="min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200/80 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>พิมพ์</span>
          </button>
        </div>
      </div>
    </div>
  );
}
