import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normalize, compactRef, splitRefs, numbersIn, editDistance } from '../js/core/text.js';
import { totalQty, stockStatus, applyDelta, setQty, reorderState, suggestedOrderQty } from '../js/core/stock.js';
import { identify, textSearch } from '../js/core/search.js';
import { toCSV, parseCSV } from '../js/core/csv.js';
import { partsToRows, rowsToRecords, parseLocations } from '../js/core/inventory-csv.js';
import { arrange, cellAt, defaultLayout, normalizeLayout } from '../js/core/legacy-layout.js';
import {
  casierCode, casierLabel, parseCode, compareCasiers, normalizeShelves, nextLetter, levelsTopDown,
  whereLines, reshape, flipLevels, fromNumbered,
} from '../js/core/shelves.js';

const machines = [
  { id: 'm1', name: 'Tour Cazeneuve' },
  { id: 'm2', name: 'Compresseur' },
];
const sectors = [
  { id: 's1', name: 'Mécanique' },
  { id: 's2', name: 'Pneumatique' },
];
const ctx = {
  machinesById: new Map(machines.map((m) => [m.id, m])),
  suppliersById: new Map(),
  sectorsById: new Map(sectors.map((s) => [s.id, s])),
};

const parts = [
  {
    id: 'p1', name: 'Roulement à billes', sectorId: 's1', refs: '6204-2RS\nSKF 6204',
    attrs: { dims: 'Ø47 x Ø20 x 14 mm' },
    machineIds: ['m1'], locations: [{ casierId: 'c3', qty: 4 }], minQty: 2,
  },
  {
    id: 'p2', name: 'Courroie trapézoïdale', sectorId: 's2', refs: 'A42 / 13x1070',
    attrs: { dims: '13 x 1070' },
    machineIds: ['m2'], locations: [{ casierId: 'c1', qty: 0 }], minQty: 1,
  },
  {
    id: 'p3', name: 'Roulement compresseur', sectorId: 's1', refs: '6205 ZZ',
    attrs: { dims: '52 x 25 x 15' },
    machineIds: ['m2'], locations: [{ casierId: 'c3', qty: 1 }], minQty: 1,
  },
];

test('normalisation et références', () => {
  assert.equal(normalize('  Électrovanne '), 'electrovanne');
  assert.equal(compactRef('6204-2RS'), '62042rs');
  assert.deepEqual(splitRefs('A42 ; B12\nC3,'), ['A42', 'B12', 'C3']);
  assert.deepEqual(splitRefs('Fil 1,2 – L 45, SKF 6204\n2950 x 0,65'), ['Fil 1,2 – L 45', 'SKF 6204', '2950 x 0,65']);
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

test('identification : dimensions mesurées et secteur', () => {
  const res = identify(parts, { sectorId: 's1', dims: '52 25' }, ctx);
  assert.equal(res[0].part.id, 'p3');
  assert.ok(res[0].reasons.some((r) => r.label === 'Secteur ✓'));
  assert.ok(!res.some((r) => r.part.id === 'p2'), 'la courroie, d’un autre secteur, ne remonte pas');
  const noSector = identify([{ ...parts[2], sectorId: '' }], { sectorId: 's2', dims: '52 25' }, ctx);
  assert.equal(noSector[0].score, 35, 'fiche sans secteur : critère neutre');
});

test('identification : aucun critère → aucun résultat', () => {
  assert.deepEqual(identify(parts, {}, ctx), []);
});

test('recherche texte : sans accents, par réf. compacte ou machine', () => {
  assert.deepEqual(textSearch(parts, 'trapezoidale', ctx).map((p) => p.id), ['p2']);
  assert.deepEqual(textSearch(parts, '6204 2rs', ctx).map((p) => p.id), ['p1']);
  assert.deepEqual(textSearch(parts, 'compresseur', ctx).map((p) => p.id).sort(), ['p2', 'p3']);
  assert.deepEqual(textSearch(parts, 'pneumatique', ctx).map((p) => p.id), ['p2'], 'par nom de secteur');
});

test('CSV aller-retour avec guillemets et point-virgule', () => {
  const csv = toCSV([['Nom', 'Notes'], ['Joint "torique"', 'a; b']]);
  assert.deepEqual(parseCSV(csv), [['Nom', 'Notes'], ['Joint "torique"', 'a; b']]);
});

test('import tableur : colonnes reconnues, emplacements', () => {
  assert.deepEqual(parseLocations('A305:5, casier B1002=2, 7'), [
    { casier: 'A305', qty: 5 },
    { casier: 'B1002', qty: 2 },
    { casier: '7', qty: 0 },
  ]);
  const rows = parseCSV('nom,casier,qté,secteur,couleur,machine\nFusible 5A,2,10,Utilités,rouge,Tour; Perceuse\n,1,1,,,');
  const { records, errors } = rowsToRecords(rows);
  assert.equal(records.length, 1);
  assert.equal(errors.length, 1);
  assert.deepEqual(records[0].locations, [{ casier: '2', qty: 10 }]);
  assert.equal(records[0].sector, 'Utilités');
  assert.equal(records[0].color, undefined, 'la couleur n’est plus lue');
  assert.deepEqual(records[0].machines, ['Tour', 'Perceuse']);
});

test('export tableur : une ligne par pièce', () => {
  const rows = partsToRows(parts, {
    casiersById: new Map([['c3', { shelf: 'A', level: 3, slot: 2 }], ['c1', { shelf: 'B', level: 10, slot: 1 }]]),
    machinesById: ctx.machinesById,
    suppliersById: new Map(),
    sectorsById: ctx.sectorsById,
  });
  assert.equal(rows.length, 4);
  assert.equal(rows[1][3], 'A302:4');
  assert.equal(rows[2][3], 'B1001:0');
  assert.equal(rows[1][6], 'Tour Cazeneuve');
  assert.equal(rows[0][1], 'Secteur');
  assert.equal(rows[1][1], 'Mécanique');
  assert.ok(!rows[0].includes('Couleur') && !rows[0].includes('Matière') && !rows[0].includes('Type'));
});

/* ---------- Étagères, niveaux, casiers ---------- */
const casiersN = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, number: i + 1 }));

test('codes : lettre + niveau + casier sur deux chiffres', () => {
  assert.equal(casierCode({ shelf: 'A', level: 1, slot: 1 }), 'A101');
  assert.equal(casierCode({ shelf: 'C', level: 10, slot: 4 }), 'C1004');
  assert.equal(casierCode({ shelf: 'B', level: 3, slot: 12 }), 'B312');
  assert.equal(casierCode({ number: 4 }), '?');
  assert.equal(casierLabel({ shelf: 'A', level: 3, slot: 5, label: 'Roulements' }), 'A305 – Roulements');
  assert.deepEqual(parseCode('A305'), { shelf: 'A', level: 3, slot: 5 });
  assert.deepEqual(parseCode(' a3-05 '), { shelf: 'A', level: 3, slot: 5 });
  assert.deepEqual(parseCode('A1001'), { shelf: 'A', level: 10, slot: 1 });
  assert.deepEqual(parseCode('b 10 20'), { shelf: 'B', level: 10, slot: 20 });
  assert.equal(parseCode('A1101'), null); // pas de niveau 11
  assert.equal(parseCode('A100'), null); // pas de casier 00
  assert.equal(parseCode('A35'), null);
  assert.equal(parseCode('12'), null);
  const sorted = [{ shelf: 'B', level: 1, slot: 1 }, { shelf: 'A', level: 10, slot: 1 }, { shelf: 'A', level: 2, slot: 3 }, { shelf: 'A', level: 2, slot: 1 }]
    .sort(compareCasiers).map(casierCode);
  assert.deepEqual(sorted, ['A201', 'A203', 'A1001', 'B101']);
});

test('étagères : réglage, lettres, sens des niveaux', () => {
  const shelves = normalizeShelves({ numbering: 'zz', list: [{ letter: 'c', levels: [3, 99, 0] }, { letter: 'A', levels: [] }, { letter: 'A', levels: [2] }, { letter: '', levels: [1] }] });
  assert.deepEqual(shelves, {
    numbering: 'top',
    list: [
      { letter: 'A', levels: [1], label: '', levelLabels: [''] },
      { letter: 'C', levels: [3, 20, 1], label: '', levelLabels: ['', '', ''] },
    ],
  });
  assert.equal(nextLetter(shelves.list), 'B');
  assert.equal(nextLetter([]), 'A');
  assert.deepEqual(levelsTopDown({ levels: [4, 4, 4] }, 'top'), [1, 2, 3]);
  assert.deepEqual(levelsTopDown({ levels: [4, 4, 4] }, 'bottom'), [3, 2, 1]);
  assert.deepEqual(whereLines({ level: 1, slot: 5 }, 'top'), { level: '1ᵉʳ niveau en partant du haut', slot: '5ᵉ casier en partant de la gauche' });
  assert.equal(whereLines({ level: 3, slot: 1 }, 'bottom').level, '3ᵉ niveau en partant du bas');
});

test('étagères : changer la forme sans perdre de pièces', () => {
  const have = [
    { id: 'x', shelf: 'A', level: 1, slot: 1 },
    { id: 'y', shelf: 'A', level: 2, slot: 3 },
    { id: 'z', shelf: 'A', level: 2, slot: 2 },
    { id: 'b', shelf: 'B', level: 1, slot: 1 },
  ];
  const full = (c) => c.id !== 'y';
  // 2 niveaux de 2 casiers : A203 (vide) sort, il manque A102 et A201.
  const res = reshape('A', [2, 2], have, (c) => !full(c));
  assert.deepEqual(res.create.map(casierCode), ['A102', 'A201']);
  assert.deepEqual(res.drop.map((c) => c.id), ['y']);
  assert.deepEqual(res.blocked, []);
  // 1 seul niveau : A202 contient des pièces, il bloque.
  const res2 = reshape('A', [1], have, (c) => !full(c));
  assert.deepEqual(res2.blocked.map((c) => c.id), ['z']);
  // Nouvelle étagère : tous les casiers sont à créer.
  assert.equal(reshape('C', [3, 2], have).create.length, 5);
});

test('étagères : descriptifs à côté des codes, conservés et suivis par l’inversion des niveaux', () => {
  const raw = { list: [{ letter: 'a', levels: [5, 5, 3], label: '  Électricité   générale ', levelLabels: ['Fusibles', '', 'Relais'] }, { letter: 'B', levels: [4] }] };
  const shelves = normalizeShelves(raw);
  assert.deepEqual(shelves.list[0], { letter: 'A', levels: [5, 5, 3], label: 'Électricité générale', levelLabels: ['Fusibles', '', 'Relais'] });
  assert.deepEqual(shelves.list[1], { letter: 'B', levels: [4], label: '', levelLabels: [''] });
  // Moins de niveaux : les descriptifs en trop tombent ; texte trop long : coupé à 40 caractères.
  const short = normalizeShelves({ list: [{ letter: 'A', levels: [2], levelLabels: ['x'.repeat(60), 'perdu'] }] });
  assert.deepEqual(short.list[0].levelLabels, ['x'.repeat(40)]);
  // Niveau 1 de l'autre côté : chaque descriptif reste sur son niveau réel.
  const flipped = flipLevels(shelves, []).shelves;
  assert.deepEqual(flipped.list[0].levelLabels, ['Relais', '', 'Fusibles']);
  assert.equal(flipped.list[0].label, 'Électricité générale');
});

test('étagères : niveau 1 en bas, chaque casier garde sa place réelle', () => {
  const shelves = { numbering: 'top', list: [{ letter: 'A', levels: [2, 3, 4] }] };
  const casiers = [{ id: 'top', shelf: 'A', level: 1, slot: 2 }, { id: 'bas', shelf: 'A', level: 3, slot: 4 }];
  const flipped = flipLevels(shelves, casiers);
  assert.deepEqual(flipped.shelves, { numbering: 'bottom', list: [{ letter: 'A', levels: [4, 3, 2], levelLabels: [] }] });
  assert.deepEqual(flipped.casiers.map(casierCode), ['A302', 'A104']);
  const back = flipLevels(flipped.shelves, flipped.casiers);
  assert.deepEqual(back.casiers.map(casierCode), ['A102', 'A304']);
  assert.equal(back.shelves.numbering, 'top');
});

test('conversion : l’armoire 5 colonnes × 10 lignes devient l’étagère A', () => {
  const list = casiersN(50);
  list[14].pos = { col: 2, row: 5 }; // le n° 15 avait été placé à la main
  const { shelves, assign, create } = fromNumbered(list, { cols: 5, rows: 10, order: 'col' });
  assert.deepEqual(shelves, { numbering: 'top', list: [{ letter: 'A', levels: Array(10).fill(5) }] });
  const code = (id) => casierCode(assign.get(id));
  assert.equal(code('c1'), 'A101');
  assert.equal(code('c2'), 'A201');
  assert.equal(code('c10'), 'A1001');
  assert.equal(code('c11'), 'A102');
  assert.equal(code('c15'), 'A502');
  assert.equal(code('c50'), 'A1005');
  assert.equal(assign.size, 50);
  assert.deepEqual(create, []);
});

test('conversion : cases vides, casiers hors de l’armoire, armoire très haute', () => {
  // 7 casiers dans 5 × 2 : 3 cases vides deviennent des casiers à créer.
  const small = fromNumbered(casiersN(7), { cols: 5, rows: 2, order: 'row' });
  assert.deepEqual(small.shelves.list, [{ letter: 'A', levels: [5, 5] }]);
  assert.equal(casierCode(small.assign.get('c6')), 'A201');
  assert.deepEqual(small.create.map(casierCode), ['A203', 'A204', 'A205']);
  // 12 casiers dans 5 × 2 : les n° 11 et 12 étaient hors de l'armoire → étagère B.
  const over = fromNumbered(casiersN(12), { cols: 5, rows: 2, order: 'row' });
  assert.deepEqual(over.shelves.list, [{ letter: 'A', levels: [5, 5] }, { letter: 'B', levels: [2] }]);
  assert.equal(casierCode(over.assign.get('c12')), 'B102');
  assert.deepEqual(over.create, []);
  // 3 colonnes × 12 lignes : les lignes 11 et 12 forment l'étagère B.
  const tall = fromNumbered(casiersN(36), { cols: 3, rows: 12, order: 'row' });
  assert.deepEqual(tall.shelves.list.map((s) => [s.letter, s.levels.length]), [['A', 10], ['B', 2]]);
  assert.equal(casierCode(tall.assign.get('c31')), 'B101');
  // Sans réglage : 5 par ligne, comme l'ancien affichage.
  assert.equal(casierCode(fromNumbered(casiersN(10), null).assign.get('c7')), 'A202');
});

test('ancienne disposition : 5 colonnes de 10, numérotées colonne par colonne', () => {
  const layout = { cols: 5, rows: 10, order: 'col' };
  const res = arrange(casiersN(50), layout);
  assert.deepEqual(res.pos.get('c11'), { col: 2, row: 1 });
  assert.deepEqual(cellAt(12, layout), { col: 2, row: 3 });
  assert.deepEqual(defaultLayout(10), { cols: 5, rows: 2, order: 'row' });
  assert.deepEqual(normalizeLayout({ cols: 99, rows: 0, order: 'zz' }, 10), { cols: 12, rows: 1, order: 'row' });
});
