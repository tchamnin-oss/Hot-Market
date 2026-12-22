import { jsPDF } from 'jspdf';
import type { CartLine, Category, ColorTone } from '../types';
import {
  TONE_STYLES,
  drawRoundedRect,
  drawTopRoundedRect,
  wrapText,
} from './exportOrderImage';
import { formatQty, formatThaiDate, groupLinesByCategory } from './validation';

interface MeasuredRow {
  nameLines: string[];
  noteLines: string[];
  qtyLabel: string;
  hasQty: boolean;
  checked: boolean;
  rowH: number;
}

interface PageCard {
  categoryName: string;
  totalCategoryItems: number;
  isContinued: boolean;
  tone: ColorTone;
  rows: MeasuredRow[];
  blockH: number;
}

export async function exportOrderAsPdf(params: {
  title: string;
  orderDate: string;
  orderNote: string;
  lines: (CartLine & { checked?: boolean })[];
  categories: Category[];
}): Promise<void> {
  if (params.lines.length === 0) return;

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

  // A4 logical canvas dimensions (150 DPI ratio 210:297)
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const PAD_X = 64;
  const CONTENT_W = PAGE_W - PAD_X * 2;
  const CARD_PAD_X = 28;
  const CHECKBOX_COL_W = 46;
  const QTY_COL_W = 210;
  const NAME_MAX_W = CONTENT_W - CARD_PAD_X * 2 - CHECKBOX_COL_W - QTY_COL_W - 20;

  const HEADER_H_FIRST = 176;
  const HEADER_H_CONT = 92;
  const TOP_GAP = 30;
  const FOOTER_H = 72;
  const BOTTOM_SAFE_Y = PAGE_H - FOOTER_H - 18;
  const CAT_HEADER_H = 54;
  const CAT_GAP = 22;
  const CARD_BOTTOM_PAD = 6;

  // Offscreen measuring canvas
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  const cleanOrderNote = params.orderNote.trim();
  mctx.font = `500 21px ${bodyFont}`;
  const orderNoteLines = cleanOrderNote
    ? wrapText(mctx, `หมายเหตุ: ${cleanOrderNote}`, CONTENT_W - 44)
    : [];
  const NOTE_BOX_H = orderNoteLines.length > 0 ? orderNoteLines.length * 30 + 28 : 0;
  const NOTE_GAP = orderNoteLines.length > 0 ? 22 : 0;

  // Measure every section & row
  const sections = grouped.map((sec) => {
    const tone = toneMap.get(sec.categoryId) ?? 'slate';
    const rows: MeasuredRow[] = sec.lines.map((line, i) => {
      mctx.font = `600 23px ${bodyFont}`;
      const nameLines = wrapText(mctx, `${i + 1}. ${line.itemName}`, NAME_MAX_W);

      mctx.font = `400 18px ${bodyFont}`;
      const noteLines = line.note.trim()
        ? wrapText(mctx, `หมายเหตุ: ${line.note.trim()}`, NAME_MAX_W - 12)
        : [];

      const textH =
        nameLines.length * 31 + (noteLines.length > 0 ? noteLines.length * 24 + 4 : 0);
      const rowH = Math.max(58, textH + 22);
      const hasQty = line.qty > 0;

      return {
        nameLines,
        noteLines,
        qtyLabel: hasQty ? `${formatQty(line.qty)} ${line.unit}` : 'ไม่ระบุจำนวน',
        hasQty,
        checked: Boolean(line.checked),
        rowH,
      };
    });

    return {
      categoryName: sec.categoryName,
      tone,
      rows,
    };
  });

  // Paginate cards cleanly across A4 pages without cutting rows or orphaning headers
  const pages: PageCard[][] = [[]];
  const firstPageStartY = HEADER_H_FIRST + TOP_GAP + NOTE_BOX_H + NOTE_GAP;
  const contPageStartY = HEADER_H_CONT + TOP_GAP;
  let cursorY = firstPageStartY;

  const startNewPage = () => {
    pages.push([]);
    cursorY = contPageStartY;
  };

  for (const sec of sections) {
    const fullCardH =
      CAT_HEADER_H + sec.rows.reduce((sum, r) => sum + r.rowH, 0) + CARD_BOTTOM_PAD;
    const availableHere = BOTTOM_SAFE_Y - cursorY;
    const freshPageAvailable = BOTTOM_SAFE_Y - contPageStartY;

    // If whole section fits on a fresh page but not here, move it intact
    if (
      fullCardH > availableHere &&
      fullCardH <= freshPageAvailable &&
      pages[pages.length - 1].length > 0
    ) {
      startNewPage();
    }

    let remaining = sec.rows.slice();
    let isContinued = false;

    while (remaining.length > 0) {
      const avail = BOTTOM_SAFE_Y - cursorY;
      const minNeeded = CAT_HEADER_H + remaining[0].rowH + CARD_BOTTOM_PAD;

      if (minNeeded > avail && pages[pages.length - 1].length > 0) {
        startNewPage();
        continue;
      }

      const fitted: MeasuredRow[] = [];
      let usedH = CAT_HEADER_H + CARD_BOTTOM_PAD;

      for (const row of remaining) {
        if (fitted.length > 0 && usedH + row.rowH > avail) {
          break;
        }
        fitted.push(row);
        usedH += row.rowH;
      }

      pages[pages.length - 1].push({
        categoryName: sec.categoryName,
        totalCategoryItems: sec.rows.length,
        isContinued,
        tone: sec.tone,
        rows: fitted,
        blockH: usedH,
      });

      cursorY += usedH + CAT_GAP;
      remaining = remaining.slice(fitted.length);
      isContinued = true;

      if (remaining.length > 0) {
        startNewPage();
      }
    }
  }

  const nowStr = new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  const SCALE = 1.5; // Crisp 1860x2631 per A4 page
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const totalPages = pages.length;

  pages.forEach((cards, pageIdx) => {
    const isFirstPage = pageIdx === 0;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * SCALE);
    canvas.height = Math.round(PAGE_H * SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(SCALE, SCALE);

    // Clean white A4 background for economical printing
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = 0;

    if (isFirstPage) {
      // Top Header Banner (Deep Forest Green matching app brand)
      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, 0, PAGE_W, HEADER_H_FIRST);
      ctx.fillStyle = '#052E16';
      ctx.fillRect(0, HEADER_H_FIRST - 6, PAGE_W, 6);

      ctx.fillStyle = '#BBF7D0';
      ctx.font = `600 20px ${displayFont}`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText('Market-Hot', PAD_X, 34);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 38px ${displayFont}`;
      const titleText = params.title.trim() || 'ใบสั่งตลาดประจำวัน';
      ctx.fillText(titleText, PAD_X, 64);

      ctx.fillStyle = '#E4E4E7';
      ctx.font = `500 21px ${bodyFont}`;
      ctx.fillText(`วันที่สั่งซื้อ: ${formatThaiDate(params.orderDate)}`, PAD_X, 120);

      // Summary stats box
      const statW = 240;
      const statH = 92;
      const statX = PAGE_W - PAD_X - statW;
      const statY = 42;
      drawRoundedRect(ctx, statX, statY, statW, statH, 12);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 32px ${displayFont}`;
      ctx.fillText(`${params.lines.length} รายการ`, statX + statW / 2, statY + 15);

      ctx.fillStyle = '#D1FAE5';
      ctx.font = `500 17px ${bodyFont}`;
      ctx.fillText(`แยก ${grouped.length} หมวดหมู่`, statX + statW / 2, statY + 56);

      y = HEADER_H_FIRST + TOP_GAP;

      if (orderNoteLines.length > 0) {
        drawRoundedRect(ctx, PAD_X, y, CONTENT_W, NOTE_BOX_H, 10);
        ctx.fillStyle = '#F4F4F5';
        ctx.fill();
        ctx.strokeStyle = '#D4D4D8';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#27272A';
        ctx.font = `500 21px ${bodyFont}`;
        orderNoteLines.forEach((nl, idx) => {
          ctx.fillText(nl, PAD_X + 22, y + 14 + idx * 30);
        });
        y += NOTE_BOX_H + NOTE_GAP;
      }
    } else {
      // Continuation header
      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, 0, PAGE_W, HEADER_H_CONT);
      ctx.fillStyle = '#052E16';
      ctx.fillRect(0, HEADER_H_CONT - 4, PAGE_W, 4);

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 24px ${displayFont}`;
      ctx.fillText(
        `Market-Hot · ${params.title.trim() || 'ใบสั่งตลาดประจำวัน'}`,
        PAD_X,
        HEADER_H_CONT / 2 - 2,
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#D1FAE5';
      ctx.font = `500 19px ${bodyFont}`;
      ctx.fillText(
        `${formatThaiDate(params.orderDate)}  ·  หน้า ${pageIdx + 1}/${totalPages}`,
        PAGE_W - PAD_X,
        HEADER_H_CONT / 2 - 2,
      );

      y = HEADER_H_CONT + TOP_GAP;
    }

    // Draw cards on this page
    for (const card of cards) {
      const style = TONE_STYLES[card.tone] ?? TONE_STYLES.slate;

      drawRoundedRect(ctx, PAD_X, y, CONTENT_W, card.blockH, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = style.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawTopRoundedRect(ctx, PAD_X, y, CONTENT_W, CAT_HEADER_H, 12);
      ctx.fillStyle = style.headerBg;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = style.headerText;
      ctx.font = `700 24px ${displayFont}`;
      ctx.fillText(
        card.isContinued ? `${card.categoryName} (ต่อ)` : card.categoryName,
        PAD_X + CARD_PAD_X,
        y + CAT_HEADER_H / 2 + 1,
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.font = `500 18px ${bodyFont}`;
      ctx.fillText(
        card.isContinued
          ? `ทั้งหมด ${card.totalCategoryItems} รายการ`
          : `${card.totalCategoryItems} รายการ`,
        PAGE_W - PAD_X - CARD_PAD_X,
        y + CAT_HEADER_H / 2 + 1,
      );

      let rowY = y + CAT_HEADER_H;
      card.rows.forEach((row, rIdx) => {
        if (rIdx % 2 === 1) {
          ctx.fillStyle = style.badgeBg;
          ctx.fillRect(PAD_X + 2, rowY, CONTENT_W - 4, row.rowH);
        }

        if (rIdx > 0) {
          ctx.strokeStyle = '#E4E4E7';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PAD_X + CARD_PAD_X, rowY);
          ctx.lineTo(PAGE_W - PAD_X - CARD_PAD_X, rowY);
          ctx.stroke();
        }

        // Checkbox
        const boxSize = 22;
        const boxX = PAD_X + CARD_PAD_X;
        const boxY = rowY + 18;
        drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 4);
        if (row.checked) {
          ctx.fillStyle = style.accent;
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(boxX + 5.5, boxY + 11);
          ctx.lineTo(boxX + 9.5, boxY + 15);
          ctx.lineTo(boxX + 16.5, boxY + 7);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#A1A1AA';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        // Item name
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = row.checked ? '#71717A' : '#18181B';
        ctx.font = `600 23px ${bodyFont}`;
        const textStartX = boxX + CHECKBOX_COL_W;
        let textY = rowY + 13;
        row.nameLines.forEach((nl) => {
          ctx.fillText(nl, textStartX, textY);
          textY += 31;
        });

        // Item note
        if (row.noteLines.length > 0) {
          textY += 2;
          ctx.fillStyle = '#52525B';
          ctx.font = `400 18px ${bodyFont}`;
          row.noteLines.forEach((nl) => {
            ctx.fillText(nl, textStartX + 12, textY);
            textY += 24;
          });
        }

        // Qty + unit
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillStyle = row.checked || !row.hasQty ? '#71717A' : style.accent;
        ctx.font = row.hasQty ? `700 24px ${displayFont}` : `500 19px ${bodyFont}`;
        ctx.fillText(
          row.qtyLabel,
          PAGE_W - PAD_X - CARD_PAD_X,
          row.hasQty ? rowY + 13 : rowY + 16,
        );

        rowY += row.rowH;
      });

      y += card.blockH + CAT_GAP;
    }

    // Page footer rule & metadata
    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD_X, PAGE_H - FOOTER_H);
    ctx.lineTo(PAGE_W - PAD_X, PAGE_H - FOOTER_H);
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#71717A';
    ctx.font = `400 17px ${bodyFont}`;
    const footerY = PAGE_H - FOOTER_H / 2;

    ctx.textAlign = 'left';
    ctx.fillText('Market-Hot · ใบสั่งตลาดประจำวัน', PAD_X, footerY);

    ctx.textAlign = 'center';
    ctx.fillText(`หน้า ${pageIdx + 1} / ${totalPages}`, PAGE_W / 2, footerY);

    ctx.textAlign = 'right';
    ctx.fillText(`สร้างไฟล์เมื่อ ${nowStr}`, PAGE_W - PAD_X, footerY);

    const imgData = canvas.toDataURL('image/png');
    if (pageIdx > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const safeDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.orderDate)
    ? params.orderDate
    : 'today';
  pdf.save(`market-hot-order-${safeDate}.pdf`);
}
