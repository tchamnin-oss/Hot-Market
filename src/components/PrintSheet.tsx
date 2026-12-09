import type { CartLine, Category } from '../types';
import { formatQty, formatThaiDate, groupLinesByCategory } from '../utils/validation';

interface PrintSheetProps {
  title: string;
  orderDate: string;
  orderNote: string;
  lines: CartLine[];
  categories: Category[];
}

export function PrintSheet({
  title,
  orderDate,
  orderNote,
  lines,
  categories,
}: PrintSheetProps) {
  const grouped = groupLinesByCategory(lines, categories);

  return (
    <div className="print-only hidden p-8 text-black bg-white">
      <div className="border-b-2 border-black pb-4 mb-6 flex items-end justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">{title || 'ใบสั่งตลาด Market-Hot'}</h1>
          <p className="text-sm mt-1">วันที่สั่งซื้อ: {formatThaiDate(orderDate)}</p>
          {orderNote.trim() && <p className="text-sm mt-1">หมายเหตุ: {orderNote.trim()}</p>}
        </div>
        <div className="text-right text-sm tabular-nums">
          <p>จำนวนรวม {lines.length} รายการ</p>
        </div>
      </div>

      <div className="space-y-6">
        {grouped.map((section) => (
          <div key={section.categoryId} className="break-inside-avoid">
            <h2 className="font-display text-base font-bold border-b border-zinc-400 pb-1 mb-2">
              {section.categoryName} ({section.lines.length} รายการ)
            </h2>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-zinc-300 text-left">
                  <th className="py-1.5 w-8">เช็ค</th>
                  <th className="py-1.5">รายการวัตถุดิบ</th>
                  <th className="py-1.5 text-right w-28">จำนวน</th>
                  <th className="py-1.5 pl-4 w-48">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {section.lines.map((line) => (
                  <tr key={line.itemId} className="border-b border-zinc-200">
                    <td className="py-2">
                      <span className="inline-block w-4 h-4 border border-black" />
                    </td>
                    <td className="py-2 font-medium">{line.itemName}</td>
                    <td className="py-2 text-right tabular-nums">
                      {line.qty > 0 ? `${formatQty(line.qty)} ${line.unit}` : 'ไม่ระบุจำนวน'}
                    </td>
                    <td className="py-2 pl-4 text-zinc-700">{line.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
