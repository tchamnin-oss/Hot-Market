import type { CartLine, Category, ColorTone } from '../types';

export const LIMITS = {
  ID_MAX: 128,
  CATEGORY_NAME_MAX: 60,
  CATEGORY_DESC_MAX: 160,
  IMAGE_URL_MAX: 500,
  ITEM_NAME_MAX: 80,
  UNIT_MAX: 24,
  ITEM_NOTE_MAX: 160,
  ORDER_TITLE_MAX: 100,
  ORDER_NOTE_MAX: 300,
  TEAM_NAME_MAX: 60,
  DISPLAY_NAME_MAX: 60,
  INVITE_CODE_MAX: 12,
  QTY_MAX: 10000,
  SORT_ORDER_CAT_MAX: 1000,
  SORT_ORDER_ITEM_MAX: 10000,
  TOTAL_ITEMS_MAX: 450,
} as const;

export const PATTERNS = {
  ID: /^[a-zA-Z0-9_-]+$/,
  IMAGE_URL: /^(|\/src\/assets\/images\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)|https:\/\/[^\s]+)$/,
  ISO_DATE: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  INVITE_CODE: /^[A-Z0-9]{6,12}$/,
} as const;

export const VALID_TONES: ColorTone[] = ['slate', 'emerald', 'amber', 'rose', 'sky', 'stone'];

export function sanitizeText(input: string, maxLen: number): string {
  return input.trim().slice(0, maxLen);
}

export function isValidImageUrl(url: string): boolean {
  const clean = url.trim();
  return clean.length <= LIMITS.IMAGE_URL_MAX && PATTERNS.IMAGE_URL.test(clean);
}

export function sanitizeQty(input: number, fallback = 1): number {
  if (!Number.isFinite(input) || input <= 0) return fallback;
  const rounded = Math.round(input * 100) / 100;
  return Math.min(Math.max(rounded, 0.01), LIMITS.QTY_MAX);
}

export function sanitizeOrderQty(input: number): number {
  if (!Number.isFinite(input) || input <= 0) return 0;
  const rounded = Math.round(input * 100) / 100;
  return Math.min(Math.max(rounded, 0.01), LIMITS.QTY_MAX);
}

export function formatQty(val: number): string {
  return Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100);
}

export function generateSafeId(prefix: string): string {
  const token =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${token}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, LIMITS.ID_MAX);
}

export function generateInviteCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(length);
    crypto.getRandomValues(buf);
    for (let i = 0; i < length; i += 1) {
      out += alphabet[buf[i] % alphabet.length];
    }
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function sanitizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LIMITS.INVITE_CODE_MAX);
}

export function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatThaiDate(isoDate: string): string {
  if (!PATTERNS.ISO_DATE.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('th-TH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function groupLinesByCategory<T extends CartLine>(
  lines: T[],
  categories: Category[],
): { categoryId: string; categoryName: string; lines: T[] }[] {
  const sortLookup = new Map<string, number>();
  const labelLookup = new Map<string, string>();
  categories.forEach((c, idx) => {
    sortLookup.set(c.id, c.sortOrder ?? idx);
    labelLookup.set(c.id, c.name);
  });

  const bucket = new Map<string, { categoryId: string; categoryName: string; lines: T[] }>();
  for (const row of lines) {
    const label = labelLookup.get(row.categoryId) || row.categoryName || 'อื่นๆ';
    const found = bucket.get(row.categoryId);
    if (found) {
      found.lines.push(row);
    } else {
      bucket.set(row.categoryId, { categoryId: row.categoryId, categoryName: label, lines: [row] });
    }
  }

  return Array.from(bucket.values()).sort((a, b) => {
    const sa = sortLookup.get(a.categoryId) ?? 9999;
    const sb = sortLookup.get(b.categoryId) ?? 9999;
    return sa !== sb ? sa - sb : a.categoryName.localeCompare(b.categoryName, 'th');
  });
}

export function buildLineOrderMessage(opts: {
  orderDate: string;
  title?: string;
  orderNote?: string;
  lines: CartLine[];
  categories: Category[];
}): string {
  const sections = groupLinesByCategory(opts.lines, opts.categories);
  const heading = opts.title?.trim() || 'ใบสั่งตลาด ครัวร้อน';
  const rows: string[] = [
    `${heading} (${formatThaiDate(opts.orderDate)})`,
    `รวม ${opts.lines.length} รายการ`,
  ];
  if (opts.orderNote?.trim()) {
    rows.push(`หมายเหตุ: ${opts.orderNote.trim()}`);
  }
  rows.push('');

  for (const sec of sections) {
    rows.push(`• ${sec.categoryName}`);
    sec.lines.forEach((item, i) => {
      const extra = item.note.trim() ? ` [${item.note.trim()}]` : '';
      if (item.qty > 0) {
        rows.push(`  ${i + 1}. ${item.itemName} : ${formatQty(item.qty)} ${item.unit}${extra}`);
      } else {
        rows.push(`  ${i + 1}. ${item.itemName}${extra}`);
      }
    });
    rows.push('');
  }
  return rows.join('\n').trim();
}
