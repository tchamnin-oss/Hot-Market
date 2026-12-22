import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  FileDown,
  ImageDown,
  Pencil,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Category, OrderStatus, SavedOrder, SavedOrderLine } from '../types';
import {
  LIMITS,
  formatQty,
  formatThaiDate,
  groupLinesByCategory,
  sanitizeOrderQty,
} from '../utils/validation';

interface HistoryViewProps {
  orders: SavedOrder[];
  categories: Category[];
  loadingLinesFor: string | null;
  onLoadOrderLines: (orderId: string) => Promise<void>;
  onExpandedOrderChange?: (orderId: string | null) => void;
  onToggleLineChecked: (orderId: string, lineId: string, checked: boolean) => Promise<void>;
  onUpdateOrderLine?: (
    orderId: string,
    lineId: string,
    fields: { qty?: number; note?: string },
  ) => Promise<void>;
  onChangeStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onRepeatOrder: (order: SavedOrder, lines: SavedOrderLine[]) => void;
  onCopyOrder: (order: SavedOrder, lines: SavedOrderLine[]) => Promise<void>;
  onSaveImageOrder: (order: SavedOrder, lines: SavedOrderLine[]) => Promise<void>;
  onSavePdfOrder: (order: SavedOrder, lines: SavedOrderLine[]) => Promise<void>;
  exportingPdf?: boolean;
  onPrintOrder: (order: SavedOrder, lines: SavedOrderLine[]) => void;
  onDeleteOrder: (orderId: string) => Promise<void>;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  draft: 'ร่างใบสั่ง',
  ordered: 'สั่งซื้อแล้ว',
  completed: 'รับของครบแล้ว',
};

const STATUS_TEXT_CLASS: Record<OrderStatus, string> = {
  draft: 'text-zinc-600',
  ordered: 'text-amber-800',
  completed: 'text-emerald-800',
};

export function HistoryView({
  orders,
  categories,
  loadingLinesFor,
  onLoadOrderLines,
  onExpandedOrderChange,
  onToggleLineChecked,
  onUpdateOrderLine,
  onChangeStatus,
  onRepeatOrder,
  onCopyOrder,
  onSaveImageOrder,
  onSavePdfOrder,
  exportingPdf = false,
  onPrintOrder,
  onDeleteOrder,
}: HistoryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(orders[0]?.id ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingLineKey, setEditingLineKey] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingLine, setSavingLine] = useState(false);

  useEffect(() => {
    onExpandedOrderChange?.(expandedId);
  }, [expandedId, onExpandedOrderChange]);

  async function handleToggleExpand(order: SavedOrder) {
    if (expandedId === order.id) {
      setExpandedId(null);
      setEditingLineKey(null);
      return;
    }
    setExpandedId(order.id);
    setEditingLineKey(null);
    if (!order.lines) {
      await onLoadOrderLines(order.id);
    }
  }

  function startEditLine(orderId: string, line: SavedOrderLine) {
    setEditingLineKey(`${orderId}:${line.id}`);
    setEditQty(line.qty > 0 ? formatQty(line.qty) : '');
    setEditNote(line.note || '');
  }

  async function saveEditLine(orderId: string, lineId: string) {
    if (!onUpdateOrderLine || savingLine) return;
    setSavingLine(true);
    try {
      const parsed = parseFloat(editQty);
      const nextQty =
        editQty.trim() === '' || Number.isNaN(parsed) || parsed <= 0
          ? 0
          : sanitizeOrderQty(parsed);
      await onUpdateOrderLine(orderId, lineId, {
        qty: nextQty,
        note: editNote.slice(0, LIMITS.ITEM_NOTE_MAX),
      });
      setEditingLineKey(null);
    } finally {
      setSavingLine(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900">
          ประวัติใบสั่งตลาด
        </h1>
        <p className="text-sm text-zinc-500 mt-1">
          เปิดดูรายการย้อนหลัง ติ๊กเช็คของตอนไปตลาด คัดลอกส่ง LINE หรือกดสั่งซ้ำสำหรับวันถัดไป
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-xl py-16 px-6 text-center">
          <ClipboardList
            className="w-10 h-10 text-zinc-300 mx-auto mb-3"
            strokeWidth={1.4}
          />
          <p className="text-sm font-medium text-zinc-700">ยังไม่มีใบสั่งตลาดที่บันทึกไว้</p>
          <p className="text-xs text-zinc-500 mt-1">
            เลือกวัตถุดิบในหน้า &ldquo;สั่งตลาด&rdquo; แล้วกด &ldquo;บันทึกใบสั่ง&rdquo; เพื่อเก็บไว้ที่นี่
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const isOpen = expandedId === order.id;
            const lines = order.lines ?? [];
            const isCompleted = order.status === 'completed';
            const checkedCount = lines.filter((l) => l.checked).length;
            const grouped = groupLinesByCategory(lines, categories);

            return (
              <article
                key={order.id}
                className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
              >
                {/* Header Row */}
                <button
                  type="button"
                  onClick={() => handleToggleExpand(order)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-50/70 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-zinc-900 truncate">
                      {order.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 mt-0.5 tabular-nums">
                      <span>{formatThaiDate(order.orderDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.totalItems} รายการ</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${STATUS_TEXT_CLASS[order.status]}`}>
                        {STATUS_LABELS[order.status]}
                      </span>
                      {order.lines && order.lines.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            เช็คแล้ว {checkedCount}/{order.lines.length}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-zinc-400 shrink-0">
                    {isOpen ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </div>
                </button>

                {/* Expanded Content */}
                {isOpen && (
                  <div className="border-t border-zinc-100 px-5 py-4 space-y-5 bg-zinc-50/30">
                    {order.note && (
                      <p className="text-xs text-zinc-600">
                        <span className="font-medium text-zinc-800">หมายเหตุ:</span> {order.note}
                      </p>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200/80">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={lines.length === 0}
                          onClick={async () => {
                            await onCopyOrder(order, lines);
                            setCopiedId(order.id);
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-lg cursor-pointer"
                        >
                          {copiedId === order.id ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>คัดลอกส่ง LINE</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={lines.length === 0}
                          onClick={() => onSaveImageOrder(order, lines)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          <ImageDown className="w-3.5 h-3.5" />
                          <span>เซฟรูปภาพ</span>
                        </button>

                        <button
                          type="button"
                          disabled={lines.length === 0 || exportingPdf}
                          onClick={() => onSavePdfOrder(order, lines)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>{exportingPdf ? 'กำลังสร้าง...' : 'เซฟ PDF'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={lines.length === 0}
                          onClick={() => onRepeatOrder(order, lines)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 hover:bg-zinc-50 disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>สั่งซ้ำวันนี้</span>
                        </button>

                        <button
                          type="button"
                          disabled={lines.length === 0}
                          onClick={() => onPrintOrder(order, lines)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 hover:bg-zinc-50 disabled:opacity-50 rounded-lg cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>พิมพ์</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isCompleted ? (
                          <select
                            aria-label="เปลี่ยนสถานะใบสั่ง"
                            value={order.status}
                            onChange={(e) =>
                              onChangeStatus(order.id, e.target.value as OrderStatus)
                            }
                            className="h-8 px-2.5 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                          >
                            <option value="draft">ร่างใบสั่ง</option>
                            <option value="ordered">สั่งซื้อแล้ว</option>
                            <option value="completed">ปิดใบสั่ง (รับของครบ)</option>
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-emerald-800">
                            ปิดใบสั่งแล้ว
                          </span>
                        )}

                        {confirmDeleteId === order.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs bg-white border border-zinc-200 text-zinc-700 rounded cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteOrder(order.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs bg-rose-700 text-white rounded cursor-pointer"
                            >
                              ยืนยันลบ
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(order.id)}
                            aria-label={`ลบใบสั่ง ${order.title}`}
                            className="p-1.5 text-zinc-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Lines checklist */}
                    {loadingLinesFor === order.id ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">
                        กำลังโหลดรายการสินค้า...
                      </p>
                    ) : lines.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">
                        ไม่พบรายการสินค้าในใบสั่งนี้
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {grouped.map((section) => (
                          <div key={section.categoryId}>
                            <h3 className="text-xs font-semibold text-zinc-700 mb-1.5">
                              {section.categoryName} ({section.lines.length})
                            </h3>
                            <ul className="bg-white border border-zinc-200 rounded-lg divide-y divide-zinc-100">
                              {section.lines.map((line) => {
                                const isEditing = editingLineKey === `${order.id}:${line.id}`;
                                return (
                                  <li key={line.id}>
                                    {isEditing ? (
                                      <div className="px-3.5 py-2.5 bg-emerald-50/40 flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-sm font-medium text-zinc-900 truncate min-w-[120px]">
                                          {line.itemName}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5 flex-1 justify-end">
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={editQty}
                                            onChange={(e) => {
                                              const raw = e.target.value;
                                              if (raw !== '' && !/^\d*\.?\d{0,2}$/.test(raw)) return;
                                              setEditQty(raw);
                                            }}
                                            placeholder="ไม่ระบุ"
                                            aria-label={`แก้ไขจำนวน ${line.itemName}`}
                                            className="w-16 h-8 px-2 text-center text-xs font-semibold tabular-nums bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800"
                                          />
                                          <span className="text-xs text-zinc-500">{line.unit}</span>
                                          <input
                                            type="text"
                                            maxLength={LIMITS.ITEM_NOTE_MAX}
                                            value={editNote}
                                            onChange={(e) => setEditNote(e.target.value)}
                                            placeholder="หมายเหตุ..."
                                            aria-label={`แก้ไขหมายเหตุ ${line.itemName}`}
                                            className="w-36 sm:w-44 h-8 px-2.5 text-xs bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => setEditingLineKey(null)}
                                            className="h-8 px-2.5 text-xs font-medium text-zinc-600 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 cursor-pointer"
                                          >
                                            ยกเลิก
                                          </button>
                                          <button
                                            type="button"
                                            disabled={savingLine}
                                            onClick={() => saveEditLine(order.id, line.id)}
                                            className="h-8 px-3 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:bg-zinc-300 rounded-md cursor-pointer"
                                          >
                                            บันทึก
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div
                                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm ${
                                          isCompleted ? '' : 'hover:bg-zinc-50'
                                        }`}
                                      >
                                        <label
                                          className={`flex items-center gap-3 min-w-0 flex-1 ${
                                            isCompleted ? 'cursor-default' : 'cursor-pointer'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={line.checked}
                                            disabled={isCompleted}
                                            onChange={(e) =>
                                              onToggleLineChecked(
                                                order.id,
                                                line.id,
                                                e.target.checked,
                                              )
                                            }
                                            className="w-4 h-4 rounded accent-emerald-800 shrink-0"
                                          />
                                          <span
                                            className={`truncate ${
                                              line.checked
                                                ? 'line-through text-zinc-400'
                                                : 'text-zinc-900 font-medium'
                                            }`}
                                          >
                                            {line.itemName}
                                          </span>
                                          {line.note && (
                                            <span className="text-xs text-zinc-500 truncate hidden sm:inline">
                                              · {line.note}
                                            </span>
                                          )}
                                        </label>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <span
                                            className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                                              line.checked || line.qty <= 0
                                                ? 'text-zinc-400 font-medium'
                                                : 'text-zinc-800'
                                            }`}
                                          >
                                            {line.qty > 0
                                              ? `${formatQty(line.qty)} ${line.unit}`
                                              : 'ไม่ระบุจำนวน'}
                                          </span>
                                          {!isCompleted && onUpdateOrderLine && (
                                            <button
                                              type="button"
                                              onClick={() => startEditLine(order.id, line)}
                                              aria-label={`แก้ไข ${line.itemName}`}
                                              title="แก้ไขจำนวนหรือหมายเหตุ"
                                              className="p-1 text-zinc-400 hover:text-emerald-900 hover:bg-emerald-50 rounded cursor-pointer"
                                            >
                                              <Pencil className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
