// Passage fiches ⇄ lignes de tableur. Pur : la résolution des noms
// (machines, fournisseurs, casiers) en identifiants se fait côté dépôt.

import { normalize } from './text.js';
import { COLORS, MATERIALS } from './vocab.js';
import { totalQty } from './stock.js';
import { casierCode } from './shelves.js';

export const CSV_COLUMNS = [
  'Nom', 'Type', 'Références', 'Emplacements', 'Quantité totale', "Seuil d'alerte",
  'Machines', 'Couleur', 'Matière', 'Dimensions', 'Fournisseur', 'Réf. fournisseur',
  'Prix', 'Lien commande', 'Notes',
];

/** ctx = { casiersById, machinesById, suppliersById } (Map) */
export function partsToRows(parts, ctx) {
  const rows = [CSV_COLUMNS];
  for (const p of parts) {
    const src = (p.sources || [])[0] || {};
    rows.push([
      p.name,
      p.category || '',
      p.refs || '',
      (p.locations || [])
        .map((l) => `${casierCode(ctx.casiersById.get(l.casierId))}:${l.qty}`)
        .join(', '),
      totalQty(p),
      p.minQty ?? 0,
      (p.machineIds || []).map((id) => ctx.machinesById.get(id)?.name).filter(Boolean).join(', '),
      COLORS.find((c) => c.id === p.attrs?.color)?.label || '',
      MATERIALS.find((m) => m.id === p.attrs?.material)?.label || '',
      p.attrs?.dims || '',
      ctx.suppliersById.get(src.supplierId)?.name || '',
      src.supplierRef || '',
      src.price ?? '',
      src.url || '',
      p.notes || '',
    ]);
  }
  return rows;
}

const ALIASES = {
  name: ['nom', 'designation', 'piece', 'libelle'],
  category: ['type', 'categorie', 'famille'],
  refs: ['references', 'reference', 'ref', 'refs'],
  locations: ['emplacements', 'emplacement'],
  casier: ['casier', 'n casier', 'numero casier', 'code casier'],
  qty: ['quantite', 'qte', 'stock', 'quantite totale'],
  minQty: ["seuil d'alerte", 'seuil', 'stock mini', 'minimum'],
  machines: ['machines', 'machine', 'compatibilite', 'machines compatibles'],
  color: ['couleur'],
  material: ['matiere'],
  dims: ['dimensions', 'dimension', 'taille', 'cotes'],
  supplier: ['fournisseur'],
  supplierRef: ['ref. fournisseur', 'ref fournisseur', 'reference fournisseur'],
  price: ['prix', 'prix unitaire'],
  url: ['lien commande', 'lien', 'url', 'site'],
  notes: ['notes', 'remarques', 'commentaire', 'description'],
};

function headerMap(header) {
  const map = {};
  header.forEach((h, i) => {
    const n = normalize(h).replace(/\s+/g, ' ');
    for (const [key, names] of Object.entries(ALIASES)) {
      if (names.includes(n) && map[key] == null) map[key] = i;
    }
  });
  // "Quantité totale" ne sert que s'il n'y a pas d'emplacements détaillés.
  return map;
}

function matchVocab(list, value) {
  const n = normalize(value);
  if (!n) return '';
  const hit = list.find((x) => x.id === n || normalize(x.label) === n || normalize(x.label).startsWith(n));
  return hit ? hit.id : '';
}

function num(value) {
  const n = Number(String(value ?? '').replace(',', '.').replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** "A305:5, B1002:2" ou "A305=5; 7" → [{casier:'A305', qty:5}, …, {casier:'7', qty:0}] (code ou ancien n°) */
export function parseLocations(text) {
  return String(text ?? '')
    .split(/[,;\/]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [c, q] = s.split(/\s*[:=x×]\s*/);
      return { casier: c.replace(/^casier\s*/i, '').trim().toUpperCase(), qty: q == null ? 0 : Math.max(0, Math.round(num(q))) };
    });
}

/** @returns {{records: object[], errors: string[]}} */
export function rowsToRecords(rows) {
  const errors = [];
  if (rows.length < 2) return { records: [], errors: ['Le fichier ne contient pas de ligne de données.'] };
  const map = headerMap(rows[0]);
  if (map.name == null) return { records: [], errors: ['Colonne « Nom » introuvable sur la première ligne.'] };
  const get = (row, key) => (map[key] == null ? '' : String(row[map[key]] ?? '').trim());
  const records = [];
  rows.slice(1).forEach((row, i) => {
    const name = get(row, 'name');
    if (!name) {
      errors.push(`Ligne ${i + 2} ignorée : pas de nom.`);
      return;
    }
    let locations = parseLocations(get(row, 'locations'));
    if (!locations.length && get(row, 'casier')) {
      locations = [{ casier: get(row, 'casier').toUpperCase(), qty: Math.max(0, Math.round(num(get(row, 'qty')))) }];
    }
    records.push({
      name,
      category: get(row, 'category'),
      refs: get(row, 'refs'),
      locations,
      minQty: Math.max(0, Math.round(num(get(row, 'minQty')))),
      machines: get(row, 'machines').split(/[,;]+/).map((s) => s.trim()).filter(Boolean),
      color: matchVocab(COLORS, get(row, 'color')),
      material: matchVocab(MATERIALS, get(row, 'material')),
      dims: get(row, 'dims'),
      supplier: get(row, 'supplier'),
      supplierRef: get(row, 'supplierRef'),
      price: get(row, 'price') ? num(get(row, 'price')) : null,
      url: get(row, 'url'),
      notes: get(row, 'notes'),
    });
  });
  return { records, errors };
}
