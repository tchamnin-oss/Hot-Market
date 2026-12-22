import type { CartLine, Category, ColorTone } from '../types';
import { formatQty, formatThaiDate, groupLinesByCategory } from './validation';

export const TONE_STYLES: Record<
  ColorTone,
  { headerBg: string; headerText: string; badgeBg: string; border: string; accent: string }
> = {
  rose: {
    headerBg: '#881337',
    headerText: '#FFFFFF',
    badgeBg: '#FFF1F2',
    border: '#FECDD3',
    accent: '#9F1239',
  },
  sky: {
    headerBg: '#0C4A6E',
    headerText: '#FFFFFF',
    badgeBg: '#F0F9FF',
    border: '#BAE6FD',
    accent: '#075985',
  },
  emerald: {
    headerBg: '#14532D',
    headerText: '#FFFFFF',
    badgeBg: '#F0FDF4',
    border: '#BBF7D0',
    accent: '#166534',
  },
  amber: {
    headerBg: '#78350F',
    headerText: '#FFFFFF',
    badgeBg: '#FFFBEB',
    border: '#FDE68A',
    accent: '#92400E',
  },
  stone: {
    headerBg: '#44403C',
    headerText: '#FFFFFF',
    badgeBg: '#FAFAF9',
    border: '#D6D3D1',
    accent: '#57534E',
  },
  slate: {
    headerBg: '#1E293B',
    headerText: '#FFFFFF',
    badgeBg: '#F8FAFC',
    border: '#CBD5E1',
    accent: '#334155',
  },
};

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (ctx.measureText(clean).width <= maxWidth) return [clean];

  const lines: string[] = [];
  let current = '';
  // Character-safe wrapping for Thai + English
  const chars = Array.from(clean);
  for (const ch of chars) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current.trimEnd());
      current = ch.trimStart();
    } else {
      current = next;
    }
  }
  if (current.trim().length > 0) {
    lines.push(current.trim());
  }
  return lines;
}

export async function exportOrderAsImage(params: {
  title: string;
  orderDate: string;
  orderNote: string;
  lines: (CartLine & { checked?: boolean })[];
  categories: Category[];
}): Promise<void> {
  if (params.lines.length === 0) return;

  // Ensure loaded web fonts are ready before painting canvas
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const displayFont = '"Prompt", "IBM Plex Sans Thai", sans-serif';
  const bodyFont = '"IBM Plex Sans Thai", "Prompt", sans-serif';

  const grouped = groupLinesByCategory(params.lines, params.categories);
  const toneMap = new Map<string, ColorTone>();
  params.categories.forEach((c) => toneMap.set(c.id, c.colorTone));

  const WIDTH = 1080;
  const PAD_X = 52;
  const CONTENT_W = WIDTH - PAD_X * 2;
  const CARD_PAD_X = 28;
  const QTY_COL_W = 210;
  const CHECKBOX_COL_W = 46;
  const NAME_MAX_W = CONTENT_W - CARD_PAD_X * 2 - CHECKBOX_COL_W - QTY_COL_W - 20;

  // Offscreen measuring context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  // Pre-compute overall note lines
  const cleanOrderNote = params.orderNote.trim();
  mctx.font = `500 22px ${bodyFont}`;
  const orderNoteLines = cleanOrderNote
    ? wrapText(mctx, `หมายเหตุ: ${cleanOrderNote}`, CONTENT_W - 44)
    : [];

  // Pre-compute height of every category block and row
  const HEADER_H = 196;
  const NOTE_BOX_H = orderNoteLines.length > 0 ? orderNoteLines.length * 32 + 34 : 0;
  const NOTE_GAP = orderNoteLines.length > 0 ? 28 : 0;
  const CAT_HEADER_H = 62;
  const CAT_GAP = 28;
  const FOOTER_H = 92;

  interface MeasuredRow {
    index: number;
    nameLines: string[];
    noteLines: string[];
    qtyLabel: string;
    hasQty: boolean;
    checked: boolean;
    rowH: number;
  }

  interface MeasuredSection {
    categoryName: string;
    tone: ColorTone;
    rows: MeasuredRow[];
    blockH: number;
  }

  const sections: MeasuredSection[] = grouped.map((sec) => {
    const tone = toneMap.get(sec.categoryId) ?? 'slate';
    const rows: MeasuredRow[] = sec.lines.map((line, i) => {
      mctx.font = `600 25px ${bodyFont}`;
      const nameLines = wrapText(mctx, `${i + 1}. ${line.itemName}`, NAME_MAX_W);

      mctx.font = `400 19px ${bodyFont}`;
      const noteLines = line.note.trim()
        ? wrapText(mctx, `หมายเหตุ: ${line.note.trim()}`, NAME_MAX_W - 12)
        : [];

      const textH = nameLines.length * 34 + (noteLines.length > 0 ? noteLines.length * 25 + 6 : 0);
      const rowH = Math.max(66, textH + 28);
      const hasQty = line.qty > 0;

      return {
        index: i + 1,
        nameLines,
        noteLines,
        qtyLabel: hasQty ? `${formatQty(line.qty)} ${line.unit}` : 'ไม่ระบุจำนวน',
        hasQty,
        checked: Boolean(line.checked),
        rowH,
      };
    });

    const rowsTotalH = rows.reduce((sum, r) => sum + r.rowH, 0);
    return {
      categoryName: sec.categoryName,
      tone,
      rows,
      blockH: CAT_HEADER_H + rowsTotalH + 8,
    };
  });

  const sectionsTotalH =
    sections.reduce((sum, s) => sum + s.blockH, 0) +
    Math.max(0, sections.length - 1) * CAT_GAP;

  const TOTAL_H = HEADER_H + 36 + NOTE_BOX_H + NOTE_GAP + sectionsTotalH + FOOTER_H;

  // Create high-DPI canvas
  const DPR = 2;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * DPR;
  canvas.height = TOTAL_H * DPR;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(DPR, DPR);

  // Page Background
  ctx.fillStyle = '#F3F5F4';
  ctx.fillRect(0, 0, WIDTH, TOTAL_H);

  // Top Header Banner (Deep Forest Green matching app brand)
  ctx.fillStyle = '#14532D';
  ctx.fillRect(0, 0, WIDTH, HEADER_H);

  // Subtle decorative bottom accent rule
  ctx.fillStyle = '#052E16';
  ctx.fillRect(0, HEADER_H - 6, WIDTH, 6);

  // Brand + Title
  ctx.fillStyle = '#BBF7D0';
  ctx.font = `600 22px ${displayFont}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('Market-Hot', PAD_X, 38);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 42px ${displayFont}`;
  const titleText = params.title.trim() || 'ใบสั่งตลาดประจำวัน';
  ctx.fillText(titleText, PAD_X, 70);

  ctx.fillStyle = '#E4E4E7';
  ctx.font = `500 22px ${bodyFont}`;
  ctx.fillText(`วันที่สั่งซื้อ: ${formatThaiDate(params.orderDate)}`, PAD_X, 132);

  // Right summary stats box inside header
  const statW = 240;
  const statH = 96;
  const statX = WIDTH - PAD_X - statW;
  const statY = 50;
  drawRoundedRect(ctx, statX, statY, statW, statH, 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${displayFont}`;
  ctx.fillText(`${params.lines.length} รายการ`, statX + statW / 2, statY + 18);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = `500 18px ${bodyFont}`;
  ctx.fillText(`แยก ${sections.length} หมวดหมู่`, statX + statW / 2, statY + 60);

  let cursorY = HEADER_H + 36;

  // Overall Order Note Box
  if (orderNoteLines.length > 0) {
    drawRoundedRect(ctx, PAD_X, cursorY, CONTENT_W, NOTE_BOX_H, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#D4D4D8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#27272A';
    ctx.font = `500 22px ${bodyFont}`;
    orderNoteLines.forEach((nl, idx) => {
      ctx.fillText(nl, PAD_X + 22, cursorY + 17 + idx * 32);
    });
    cursorY += NOTE_BOX_H + NOTE_GAP;
  }

  // Category Cards
  for (const sec of sections) {
    const style = TONE_STYLES[sec.tone] ?? TONE_STYLES.slate;

    // Soft card shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.06)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    drawRoundedRect(ctx, PAD_X, cursorY, CONTENT_W, sec.blockH, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Card outer border
    drawRoundedRect(ctx, PAD_X, cursorY, CONTENT_W, sec.blockH, 16);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Category colored header bar
    drawTopRoundedRect(ctx, PAD_X, cursorY, CONTENT_W, CAT_HEADER_H, 16);
    ctx.fillStyle = style.headerBg;
    ctx.fill();

    // Category Name
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = style.headerText;
    ctx.font = `700 28px ${displayFont}`;
    ctx.fillText(sec.categoryName, PAD_X + CARD_PAD_X, cursorY + CAT_HEADER_H / 2 + 1);

    // Category count on right
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = `500 20px ${bodyFont}`;
    ctx.fillText(
      `${sec.rows.length} รายการ`,
      PAD_X + CONTENT_W - CARD_PAD_X,
      cursorY + CAT_HEADER_H / 2 + 1,
    );

    let rowY = cursorY + CAT_HEADER_H;

    sec.rows.forEach((row, rIdx) => {
      // Subtle alternating row zebra striping for easy reading at the market
      if (rIdx % 2 === 1) {
        ctx.fillStyle = style.badgeBg;
        ctx.fillRect(PAD_X + 2, rowY, CONTENT_W - 4, row.rowH);
      }

      // Row hairline divider
      if (rIdx > 0) {
        ctx.strokeStyle = '#E4E4E7';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD_X + CARD_PAD_X, rowY);
        ctx.lineTo(PAD_X + CONTENT_W - CARD_PAD_X, rowY);
        ctx.stroke();
      }

      // Checkbox square for printing/marking off
      const boxSize = 24;
      const boxX = PAD_X + CARD_PAD_X;
      const boxY = rowY + 21;
      drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 5);
      if (row.checked) {
        ctx.fillStyle = style.accent;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(boxX + 6, boxY + 12);
        ctx.lineTo(boxX + 10.5, boxY + 16.5);
        ctx.lineTo(boxX + 18.5, boxY + 7.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#A1A1AA';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Item Name (multi-line safe)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = row.checked ? '#71717A' : '#18181B';
      ctx.font = `600 25px ${bodyFont}`;
      const textStartX = boxX + CHECKBOX_COL_W;
      let textY = rowY + 15;
      row.nameLines.forEach((nl) => {
        ctx.fillText(nl, textStartX, textY);
        textY += 34;
      });

      // Optional item note
      if (row.noteLines.length > 0) {
        textY += 4;
        ctx.fillStyle = '#52525B';
        ctx.font = `400 19px ${bodyFont}`;
        row.noteLines.forEach((nl) => {
          ctx.fillText(nl, textStartX + 12, textY);
          textY += 25;
        });
      }

      // Right-aligned Quantity + Unit badge
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = row.checked || !row.hasQty ? '#71717A' : style.accent;
      ctx.font = row.hasQty ? `700 26px ${displayFont}` : `500 21px ${bodyFont}`;
      ctx.fillText(row.qtyLabel, PAD_X + CONTENT_W - CARD_PAD_X, row.hasQty ? rowY + 15 : rowY + 18);

      rowY += row.rowH;
    });

    cursorY += sec.blockH + CAT_GAP;
  }

  // Footer
  const nowStr = new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#71717A';
  ctx.font = `400 18px ${bodyFont}`;
  ctx.fillText('Market-Hot · ใบสั่งตลาดประจำวัน', PAD_X, TOTAL_H - FOOTER_H / 2);

  ctx.textAlign = 'right';
  ctx.fillText(`สร้างรูปเมื่อ ${nowStr}`, WIDTH - PAD_X, TOTAL_H - FOOTER_H / 2);

  // Export PNG and trigger download
  const safeDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.orderDate)
    ? params.orderDate
    : 'today';
  const fileName = `market-hot-order-${safeDate}.png`;

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1.0),
  );

  if (blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } else {
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
