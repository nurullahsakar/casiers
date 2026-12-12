// Disposition du meuble : une grille de colonnes × lignes vue de face
// (colonne 1 à gauche, ligne 1 en haut). Les numéros restent ceux des
// étiquettes ; la disposition dit seulement où se trouve chaque casier.

export const MAX_COLS = 12;
export const MAX_ROWS = 40;

export const ORDERS = [
  { id: 'col', label: 'Colonne par colonne', hint: 'de haut en bas, puis la colonne suivante' },
  { id: 'row', label: 'Ligne par ligne', hint: 'de gauche à droite, puis la ligne suivante' },
];

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Sans réglage : 5 colonnes (moins s'il y a peu de casiers), autant de lignes que nécessaire. */
export function defaultLayout(count) {
  const cols = Math.min(5, Math.max(1, count));
  return { cols, rows: Math.min(MAX_ROWS, Math.max(1, Math.ceil(count / cols))), order: 'row' };
}

export function normalizeLayout(layout, count = 0) {
  const d = defaultLayout(count);
  if (!layout) return d;
  return {
    cols: clampInt(layout.cols, 1, MAX_COLS, d.cols),
    rows: clampInt(layout.rows, 1, MAX_ROWS, d.rows),
    order: layout.order === 'col' ? 'col' : 'row',
  };
}

/** i-ème case dans le sens de numérotation → { col, row } (comptés à partir de 1). */
export function cellAt(i, { cols, rows, order }) {
  return order === 'col'
    ? { col: Math.floor(i / rows) + 1, row: (i % rows) + 1 }
    : { col: (i % cols) + 1, row: Math.floor(i / cols) + 1 };
}

export const byNumber = (a, b) =>
  (Number(a.number) || 0) - (Number(b.number) || 0) || String(a.number).localeCompare(String(b.number), 'fr');

const fits = (p, l) =>
  p != null && Number.isInteger(p.col) && Number.isInteger(p.row) &&
  p.col >= 1 && p.row >= 1 && p.col <= l.cols && p.row <= l.rows;

/**
 * Place les casiers ({ id, number, pos }) dans la grille. Chacun garde sa place
 * enregistrée si elle tient dans la grille et n'est pas déjà prise ; les autres
 * occupent les cases libres dans le sens de numérotation, par numéro croissant.
 * keep: false ignore les places enregistrées (tout est rangé par numéro).
 * @returns {{ grid: (object|null)[][], unplaced: object[], pos: Map<string, {col: number, row: number}> }}
 *   grid[row - 1][col - 1] ; unplaced : casiers sans place quand la grille est trop petite.
 */
export function arrange(casiers, layout, { keep = true } = {}) {
  const l = layout;
  const grid = Array.from({ length: l.rows }, () => Array(l.cols).fill(null));
  const pos = new Map();
  const rest = [];
  for (const c of [...casiers].sort(byNumber)) {
    const p = keep ? c.pos : null;
    if (fits(p, l) && !grid[p.row - 1][p.col - 1]) {
      grid[p.row - 1][p.col - 1] = c;
      pos.set(c.id, { col: p.col, row: p.row });
    } else rest.push(c);
  }
  const unplaced = [];
  const total = l.cols * l.rows;
  let i = 0;
  for (const c of rest) {
    let cell = null;
    while (i < total && !cell) {
      const next = cellAt(i++, l);
      if (!grid[next.row - 1][next.col - 1]) cell = next;
    }
    if (!cell) {
      unplaced.push(c);
      continue;
    }
    grid[cell.row - 1][cell.col - 1] = c;
    pos.set(c.id, cell);
  }
  return { grid, unplaced, pos };
}

/** Les n plus petits numéros libres, pour compléter l'armoire. */
export function missingNumbers(casiers, n) {
  const used = new Set(casiers.map((c) => Number(c.number)));
  const out = [];
  for (let k = 1; out.length < n; k++) if (!used.has(k)) out.push(k);
  return out;
}

/** « n° 11 à 50 », « n° 9, 10, 13… » */
export function numbersLabel(nums) {
  if (!nums.length) return '';
  if (nums.length === 1) return `n° ${nums[0]}`;
  const contiguous = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  if (contiguous) return `n° ${nums[0]} à ${nums[nums.length - 1]}`;
  return `n° ${nums.slice(0, 3).join(', ')}${nums.length > 3 ? '…' : ''}`;
}

export const positionLabel = (p) => (p ? `Colonne ${p.col}, ligne ${p.row}` : 'Hors de l’armoire');
