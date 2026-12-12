import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normalize, compactRef, splitRefs, numbersIn, editDistance } from '../js/core/text.js';
import { totalQty, stockStatus, applyDelta, setQty, reorderState, suggestedOrderQty } from '../js/core/stock.js';
import { identify, textSearch } from '../js/core/search.js';
import { dominantColor, classifyPixel } from '../js/core/color.js';
import { toCSV, parseCSV } from '../js/core/csv.js';
import { partsToRows, rowsToRecords, parseLocations } from '../js/core/inventory-csv.js';
import { arrange, cellAt, defaultLayout, missingNumbers, normalizeLayout, numbersLabel } from '../js/core/layout.js';

const machines = [
  { id: 'm1', name: 'Tour Cazeneuve' },
  { id: 'm2', name: 'Compresseur' },
];
const ctx = { machinesById: new Map(machines.map((m) => [m.id, m])), suppliersById: new Map() };

const parts = [
  {
    id: 'p1', name: 'Roulement à billes', category: 'Roulement', refs: '6204-2RS\nSKF 6204',
    attrs: { color: 'metal', material: 'metal', dims: 'Ø47 x Ø20 x 14 mm' },
    machineIds: ['m1'], locations: [{ casierId: 'c3', qty: 4 }], minQty: 2,
  },
  {
    id: 'p2', name: 'Courroie trapézoïdale', category: 'Courroie', refs: 'A42 / 13x1070',
    attrs: { color: 'noir', material: 'caoutchouc', dims: '13 x 1070' },
    machineIds: ['m2'], locations: [{ casierId: 'c1', qty: 0 }], minQty: 1,
  },
  {
    id: 'p3', name: 'Roulement compresseur', category: 'Roulement', refs: '6205 ZZ',
    attrs: { color: 'metal', material: 'metal', dims: '52 x 25 x 15' },
    machineIds: ['m2'], locations: [{ casierId: 'c3', qty: 1 }], minQty: 1,
  },
];

test('normalisation et références', () => {
  assert.equal(normalize('  Électrovanne '), 'electrovanne');
  assert.equal(compactRef('6204-2RS'), '62042rs');
  assert.deepEqual(splitRefs('A42 ; B12\nC3,'), ['A42', 'B12', 'C3']);
  assert.deepEqual(numbersIn('Ø52 x 20,5 mm'), [52, 20.5]);
  assert.equal(editDistance('62042rs', '62O42rs'.toLowerCase(), 2), 1);
  assert.equal(editDistance('abc', 'xyzuvw', 2), 3);
});

test('statut de stock et seuils', () => {
  assert.equal(totalQty(parts[0]), 4);
  assert.equal(stockStatus(parts[0]), 'ok');
  assert.equal(stockStatus(parts[1]), 'rupture');
  assert.equal(stockStatus(parts[2]), 'bas');
  assert.equal(reorderState(parts[1]), 'todo');
  assert.equal(reorderState({ ...parts[1], obsolete: true }), null);
  assert.equal(reorderState({ ...parts[1], reorder: { state: 'ordered' } }), 'ordered');
  assert.equal(suggestedOrderQty(parts[2]), 1);
  assert.equal(suggestedOrderQty({ locations: [], minQty: 0 }), 1);
});

test('mouvements : jamais sous zéro, emplacement créé à l’entrée', () => {
  const out = applyDelta(parts[0], 'c3', -10);
  assert.equal(out.applied, -4);
  assert.equal(totalQty(out.part), 0);
  assert.equal(out.part.locations.length, 1, 'emplacement vide conservé');
  const inNew = applyDelta(parts[0], 'c9', 3);
  assert.equal(inNew.part.locations.find((l) => l.casierId === 'c9').qty, 3);
  assert.equal(applyDelta(parts[0], 'c9', -1).applied, 0);
  assert.equal(setQty(parts[0], 'c3', 7).applied, 3);
  assert.equal(parts[0].locations[0].qty, 4, 'immutabilité');
});

test('identification : référence usée + machine', () => {
  const res = identify(parts, { ref: '62O4', machineId: 'm1' }, ctx);
  assert.equal(res[0].part.id, 'p1');
  assert.ok(res[0].reasons.some((r) => r.label === 'Machine ✓'));
  assert.ok(res[0].reasons.some((r) => r.label === 'Référence ressemblante'), 'O lu à la place de 0');
  const exact = identify(parts, { ref: '6205zz' }, ctx);
  assert.equal(exact[0].part.id, 'p3');
  assert.equal(exact[0].reasons[0].label, 'Référence identique');
});

test('identification : dimensions mesurées et type', () => {
  const res = identify(parts, { category: 'roulement', dims: '52 25' }, ctx);
  assert.equal(res[0].part.id, 'p3');
  assert.ok(!res.some((r) => r.part.id === 'p2'), 'la courroie ne remonte pas');
});

test('identification : aucun critère → aucun résultat', () => {
  assert.deepEqual(identify(parts, {}, ctx), []);
});

test('recherche texte : sans accents, par réf. compacte ou machine', () => {
  assert.deepEqual(textSearch(parts, 'trapezoidale', ctx).map((p) => p.id), ['p2']);
  assert.deepEqual(textSearch(parts, '6204 2rs', ctx).map((p) => p.id), ['p1']);
  assert.deepEqual(textSearch(parts, 'compresseur', ctx).map((p) => p.id).sort(), ['p2', 'p3']);
});

test('couleur dominante : pièce rouge sur fond blanc', () => {
  const w = 40, h = 40;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = x > 12 && x < 28 && y > 12 && y < 28;
      data.set(inside ? [200, 30, 30, 255] : [245, 245, 240, 255], i);
    }
  assert.equal(dominantColor(data, w, h).id, 'rouge');
  assert.equal(classifyPixel(20, 20, 20), 'noir');
  assert.equal(classifyPixel(40, 90, 170), 'bleu');
  assert.equal(classifyPixel(0xc4, 0x9a, 0x2c), 'laiton');
  assert.equal(classifyPixel(0xf2, 0xc8, 0x0f), 'jaune');
});

test('CSV aller-retour avec guillemets et point-virgule', () => {
  const csv = toCSV([['Nom', 'Notes'], ['Joint "torique"', 'a; b']]);
  assert.deepEqual(parseCSV(csv), [['Nom', 'Notes'], ['Joint "torique"', 'a; b']]);
});

test('import tableur : colonnes reconnues, emplacements', () => {
  assert.deepEqual(parseLocations('3:5, casier 7=2'), [
    { casierNumber: '3', qty: 5 },
    { casierNumber: '7', qty: 2 },
  ]);
  const rows = parseCSV('nom,casier,qté,couleur,machine\nFusible 5A,2,10,rouge,Tour; Perceuse\n,1,1,,');
  const { records, errors } = rowsToRecords(rows);
  assert.equal(records.length, 1);
  assert.equal(errors.length, 1);
  assert.deepEqual(records[0].locations, [{ casierNumber: '2', qty: 10 }]);
  assert.equal(records[0].color, 'rouge');
  assert.deepEqual(records[0].machines, ['Tour', 'Perceuse']);
});

test('export tableur : une ligne par pièce', () => {
  const rows = partsToRows(parts, {
    casiersById: new Map([['c3', { number: 3 }], ['c1', { number: 1 }]]),
    machinesById: ctx.machinesById,
    suppliersById: new Map(),
  });
  assert.equal(rows.length, 4);
  assert.equal(rows[1][3], '3:4');
  assert.equal(rows[1][6], 'Tour Cazeneuve');
});

/* ---------- Disposition de l'armoire ---------- */
const casiersN = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, number: i + 1 }));
const at = (res, id) => res.pos.get(id);

test('disposition : 5 colonnes de 10, numérotées colonne par colonne', () => {
  const layout = { cols: 5, rows: 10, order: 'col' };
  const res = arrange(casiersN(50), layout);
  assert.deepEqual(at(res, 'c1'), { col: 1, row: 1 });
  assert.deepEqual(at(res, 'c10'), { col: 1, row: 10 });
  assert.deepEqual(at(res, 'c11'), { col: 2, row: 1 });
  assert.deepEqual(at(res, 'c50'), { col: 5, row: 10 });
  assert.equal(res.unplaced.length, 0);
  assert.deepEqual(cellAt(12, layout), { col: 2, row: 3 });
});

test('disposition : ligne par ligne, places enregistrées et casiers en trop', () => {
  const layout = { cols: 5, rows: 2, order: 'row' };
  const list = casiersN(12);
  assert.deepEqual(at(arrange(list, layout), 'c6'), { col: 1, row: 2 });
  // Le 7 a été déplacé en haut à gauche : il garde sa place, les autres suivent par numéro.
  list[6].pos = { col: 1, row: 1 };
  const res = arrange(list, layout);
  assert.equal(res.grid[0][0].id, 'c7');
  assert.deepEqual(at(res, 'c1'), { col: 2, row: 1 });
  assert.deepEqual(res.unplaced.map((c) => c.id), ['c11', 'c12']);
  // Une place hors de la grille (grille réduite) est ignorée.
  list[6].pos = { col: 9, row: 9 };
  assert.deepEqual(at(arrange(list, layout), 'c7'), { col: 2, row: 2 });
  // Deux casiers sur la même case : le plus petit numéro la garde.
  const clash = [{ id: 'a', number: 3, pos: { col: 1, row: 1 } }, { id: 'b', number: 2, pos: { col: 1, row: 1 } }];
  assert.equal(arrange(clash, layout).grid[0][0].id, 'b');
});

test('disposition : réglage par défaut, bornes, numéros manquants', () => {
  assert.deepEqual(defaultLayout(10), { cols: 5, rows: 2, order: 'row' });
  assert.deepEqual(defaultLayout(3), { cols: 3, rows: 1, order: 'row' });
  assert.deepEqual(normalizeLayout({ cols: 99, rows: 0, order: 'zz' }, 10), { cols: 12, rows: 1, order: 'row' });
  assert.deepEqual(missingNumbers([{ number: 1 }, { number: 2 }, { number: 5 }], 4), [3, 4, 6, 7]);
  assert.equal(numbersLabel([11, 12, 13]), 'n° 11 à 13');
  assert.equal(numbersLabel([3, 4, 6, 7]), 'n° 3, 4, 6…');
});
