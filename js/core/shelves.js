// Étagères, niveaux et casiers.
//
// Une étagère porte une lettre (A, B, C… attribuée à sa création, la première
// libre dans l'ordre alphabétique). Elle a de 1 à 10 niveaux ; chaque niveau est
// divisé en casiers numérotés depuis la gauche. Le code d'un casier se lit
// lettre + niveau + numéro du casier sur deux chiffres :
//   A101  = étagère A, niveau 1, casier 01
//   C1004 = étagère C, niveau 10, casier 04
// Le niveau 1 est en haut ou en bas selon le réglage « numbering », commun à
// toutes les étagères. Module pur : aucune lecture ni écriture de données.

import { arrange, normalizeLayout } from './legacy-layout.js';

export const MAX_LEVELS = 10;
export const MAX_SLOTS = 20;
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Forme proposée pour une première étagère : 5 niveaux de 5 casiers. */
export const DEFAULT_LEVELS = [5, 5, 5, 5, 5];

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export const pad2 = (n) => String(n).padStart(2, '0');

const hasAddress = (c) => !!(c && c.shelf && c.level && c.slot);

/** Code de l'étiquette : « A305 ». */
export const casierCode = (c) => (hasAddress(c) ? `${c.shelf}${c.level}${pad2(c.slot)}` : '?');

/** Code suivi du contenu noté, pour les listes : « A305 – Roulements ». */
export const casierLabel = (c) => `${casierCode(c)}${c?.label ? ' – ' + c.label : ''}`;

/** « A305 », « a3-05 », « A 10 01 » → { shelf, level, slot } ; null si ce n'est pas un code. */
export function parseCode(text) {
  const m = String(text ?? '').trim().toUpperCase().match(/^([A-Z])[\s.-]*(\d{1,2})[\s.-]*(\d{2})$/);
  if (!m) return null;
  const level = Number(m[2]);
  const slot = Number(m[3]);
  if (level < 1 || level > MAX_LEVELS || slot < 1 || slot > MAX_SLOTS) return null;
  return { shelf: m[1], level, slot };
}

/** Ordre de lecture : étagère, puis niveau, puis casier. */
export const compareCasiers = (a, b) =>
  (a.shelf || '~').localeCompare(b.shelf || '~') || (a.level || 0) - (b.level || 0) || (a.slot || 0) - (b.slot || 0);

/** Casiers par niveau : de 1 à 10 niveaux, de 1 à 20 casiers chacun. */
export function normalizeLevels(levels) {
  const list = Array.isArray(levels) ? levels.slice(0, MAX_LEVELS).map((n) => clampInt(n, 1, MAX_SLOTS, 1)) : [];
  return list.length ? list : [1];
}

/** Petit descriptif écrit à côté d'un code (étagère, niveau, casier) : une ligne, 40 caractères. */
export const MAX_LABEL = 40;
export const cleanLabel = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);

/**
 * Réglage enregistré → { numbering: 'top' | 'bottom', list: [{ letter, levels, label, levelLabels }] } trié par lettre.
 * label : descriptif de l'étagère ; levelLabels[i] : descriptif du niveau i + 1.
 */
export function normalizeShelves(raw) {
  const seen = new Set();
  const list = [];
  for (const s of raw?.list || []) {
    const letter = String(s?.letter || '').toUpperCase();
    if (letter.length !== 1 || !LETTERS.includes(letter) || seen.has(letter)) continue;
    seen.add(letter);
    const levels = normalizeLevels(s.levels);
    const names = Array.isArray(s.levelLabels) ? s.levelLabels : [];
    list.push({ letter, levels, label: cleanLabel(s.label), levelLabels: levels.map((_, i) => cleanLabel(names[i])) });
  }
  list.sort((a, b) => a.letter.localeCompare(b.letter));
  return { numbering: raw?.numbering === 'bottom' ? 'bottom' : 'top', list };
}

/** Première lettre libre (A, puis B…) ; null après Z. */
export function nextLetter(list) {
  const used = new Set(list.map((s) => s.letter));
  return [...LETTERS].find((l) => !used.has(l)) ?? null;
}

/** Numéros des niveaux dans l'ordre où on les voit, du haut vers le bas. */
export function levelsTopDown(shelf, numbering) {
  const n = shelf.levels.length;
  return Array.from({ length: n }, (_, i) => (numbering === 'bottom' ? n - i : i + 1));
}

export const ordinal = (n) => (n === 1 ? '1ᵉʳ' : `${n}ᵉ`);

/** Où regarder devant l'étagère. */
export function whereLines(c, numbering) {
  return {
    level: `${ordinal(c.level)} niveau en partant du ${numbering === 'bottom' ? 'bas' : 'haut'}`,
    slot: `${ordinal(c.slot)} casier en partant de la gauche`,
  };
}

/**
 * Nouvelle forme d'une étagère (casiers par niveau) face aux casiers existants.
 * @param isEmpty (casier) → vrai si aucune pièce n'y est rangée
 * @returns {{ create: {shelf, level, slot}[], drop: object[], blocked: object[] }}
 *   create : cases encore sans casier ; drop : casiers vides qui sortent de la forme ;
 *   blocked : casiers qui sortent de la forme alors qu'ils contiennent des pièces.
 */
export function reshape(letter, levels, casiers, isEmpty = () => true) {
  const mine = casiers.filter((c) => c.shelf === letter);
  const fits = (c) => c.level >= 1 && c.level <= levels.length && c.slot >= 1 && c.slot <= levels[c.level - 1];
  const taken = new Set(mine.filter(fits).map((c) => `${c.level}.${c.slot}`));
  const create = [];
  levels.forEach((n, i) => {
    for (let slot = 1; slot <= n; slot++) {
      if (!taken.has(`${i + 1}.${slot}`)) create.push({ shelf: letter, level: i + 1, slot });
    }
  });
  const out = mine.filter((c) => !fits(c));
  return { create, drop: out.filter((c) => isEmpty(c)), blocked: out.filter((c) => !isEmpty(c)) };
}

/**
 * Change le côté du niveau 1 sans rien déplacer : chaque casier garde sa place
 * réelle et prend le numéro de niveau correspondant (son code change).
 */
export function flipLevels(shelves, casiers) {
  const count = new Map(shelves.list.map((s) => [s.letter, s.levels.length]));
  return {
    shelves: {
      numbering: shelves.numbering === 'bottom' ? 'top' : 'bottom',
      list: shelves.list.map((s) => ({ ...s, levels: [...s.levels].reverse(), levelLabels: [...(s.levelLabels || [])].reverse() })),
    },
    casiers: casiers.map((c) => {
      const n = count.get(c.shelf);
      return n && c.level >= 1 && c.level <= n ? { ...c, level: n + 1 - c.level } : c;
    }),
  };
}

/**
 * Conversion des casiers numérotés de la version précédente. Chacun garde sa
 * place dans l'armoire telle qu'elle était réglée : ligne → niveau (ligne 1 en
 * haut), colonne → casier. Au-delà de 10 lignes, la suite forme l'étagère B,
 * etc. ; les casiers qui étaient « hors de l'armoire » forment une étagère à part.
 * @param casiers [{ id, number, pos }]
 * @param layout  { cols, rows, order } enregistré, ou null
 * @returns {{ shelves, assign: Map<string, {shelf, level, slot}>, create: {shelf, level, slot}[] }}
 */
export function fromNumbered(casiers, layout) {
  const l = normalizeLayout(layout, casiers.length);
  const { grid, unplaced } = arrange(casiers, l);
  const groups = [];
  for (let i = 0; i < grid.length; i += MAX_LEVELS) groups.push(grid.slice(i, i + MAX_LEVELS));
  if (unplaced.length) {
    const lettersLeft = Math.max(1, LETTERS.length - groups.length);
    const width = Math.min(MAX_SLOTS, Math.max(l.cols, Math.ceil(unplaced.length / (MAX_LEVELS * lettersLeft))));
    const rows = [];
    for (let i = 0; i < unplaced.length; i += width) rows.push(unplaced.slice(i, i + width));
    for (let i = 0; i < rows.length; i += MAX_LEVELS) groups.push(rows.slice(i, i + MAX_LEVELS));
  }
  const list = [];
  const assign = new Map();
  const create = [];
  groups.slice(0, LETTERS.length).forEach((rows, gi) => {
    const letter = LETTERS[gi];
    const width = Math.min(MAX_SLOTS, Math.max(...rows.map((r) => r.length)));
    list.push({ letter, levels: rows.map(() => width) });
    rows.forEach((row, li) => {
      for (let si = 0; si < width; si++) {
        const addr = { shelf: letter, level: li + 1, slot: si + 1 };
        const c = row[si];
        if (c) assign.set(c.id, addr);
        else create.push(addr);
      }
    });
  });
  return { shelves: { numbering: 'top', list }, assign, create };
}
