// Dépôt : données chargées en mémoire au démarrage (quelques centaines de fiches
// tiennent sans problème), écrites dans IndexedDB à chaque modification.

import { idb } from './db.js';
import { applyDelta, setQty, qtyIn } from './core/stock.js';
import { normalize } from './core/text.js';
import {
  casierCode, compareCasiers, normalizeShelves, normalizeLevels, reshape, flipLevels,
  fromNumbered, parseCode, DEFAULT_LEVELS, MAX_LEVELS, MAX_SLOTS,
} from './core/shelves.js';

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

const now = () => new Date().toISOString();

const state = {
  parts: new Map(),
  casiers: new Map(),
  machines: new Map(),
  suppliers: new Map(),
  meta: new Map(),
};

const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { numeric: true });

const newCasier = (addr) => ({ id: uid(), label: '', notes: '', ...addr });

const cleanName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');

/** Erreur levée quand une modification viderait des casiers qui contiennent des pièces. */
function blockedError(message, casiers) {
  const err = new Error(message);
  err.blocked = casiers;
  return err;
}

/**
 * Met les casiers au format étagères. Au tout premier lancement : une étagère A.
 * Données d'une version précédente (casiers numérotés) : conversion, chaque casier
 * garde son identifiant, donc les pièces restent dedans. Ensuite : complète les
 * cases qui n'auraient pas de casier.
 */
async function ensureShelves() {
  if (!state.meta.has('shelves')) {
    const old = [...state.casiers.values()];
    let shelves;
    let updated = [];
    let created;
    if (!old.length) {
      shelves = { numbering: 'top', list: [{ letter: 'A', levels: [...DEFAULT_LEVELS] }] };
      created = reshape('A', DEFAULT_LEVELS, []).create;
    } else {
      const m = fromNumbered(old, state.meta.get('layout'));
      shelves = m.shelves;
      updated = old.map(({ number, pos, ...rest }) => ({ ...rest, ...m.assign.get(rest.id), oldNumber: number }));
      created = m.create;
    }
    const list = [...updated, ...created.map(newCasier)];
    await idb.batch({ put: { casiers: list, meta: [{ key: 'shelves', value: shelves }] }, del: { meta: ['layout'] } });
    list.forEach((c) => state.casiers.set(c.id, c));
    state.meta.set('shelves', shelves);
    state.meta.delete('layout');
    return;
  }
  const all = [...state.casiers.values()];
  const missing = repo.shelves().list.flatMap((s) => reshape(s.letter, s.levels, all).create).map(newCasier);
  if (missing.length) {
    await idb.bulkPut('casiers', missing);
    missing.forEach((c) => state.casiers.set(c.id, c));
  }
}

export const repo = {
  async init() {
    const [parts, casiers, machines, suppliers, meta] = await Promise.all(
      ['parts', 'casiers', 'machines', 'suppliers', 'meta'].map((s) => idb.getAll(s))
    );
    parts.forEach((x) => state.parts.set(x.id, x));
    casiers.forEach((x) => state.casiers.set(x.id, x));
    machines.forEach((x) => state.machines.set(x.id, x));
    suppliers.forEach((x) => state.suppliers.set(x.id, x));
    meta.forEach((x) => state.meta.set(x.key, x.value));
    await ensureShelves();
  },

  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  ctx() {
    return {
      machinesById: state.machines,
      suppliersById: state.suppliers,
      casiersById: state.casiers,
      sectorsById: new Map(repo.sectors().map((s) => [s.id, s])),
    };
  },

  /* ---------- Pièces ---------- */
  parts: () => [...state.parts.values()].sort(byName),
  part: (id) => state.parts.get(id),
  partsInCasier: (casierId) =>
    repo.parts().filter((p) => (p.locations || []).some((l) => l.casierId === casierId)),
  partsForMachine: (machineId) => repo.parts().filter((p) => (p.machineIds || []).includes(machineId)),
  partsForSupplier: (supplierId) =>
    repo.parts().filter((p) => (p.sources || []).some((s) => s.supplierId === supplierId)),

  async savePart(input) {
    const part = { ...input };
    if (!part.id) {
      part.id = uid();
      part.createdAt = now();
    }
    part.updatedAt = now();
    part.locations = (part.locations || []).filter((l) => l.casierId);
    await idb.put('parts', part);
    state.parts.set(part.id, part);
    emit();
    return part;
  },

  async deletePart(id) {
    const part = state.parts.get(id);
    if (!part) return;
    await idb.bulkDelete('photos', part.photoIds || []);
    await idb.delete('parts', id);
    state.parts.delete(id);
    emit();
  },

  /* ---------- Mouvements de stock ---------- */
  /**
   * kind : sortie | entree | reception | inventaire | transfert
   * @returns le mouvement enregistré (ou null si rien n'a changé)
   */
  async move(partId, casierId, delta, { kind, machineId = null, note = '', set = false } = {}) {
    const part = state.parts.get(partId);
    if (!part) throw new Error('Pièce introuvable');
    const existed = (part.locations || []).some((l) => l.casierId === casierId);
    const { part: next, applied } = set ? setQty(part, casierId, delta) : applyDelta(part, casierId, delta);
    if (!applied && !set) return null;
    const total = next.locations.reduce((s, l) => s + (Number(l.qty) || 0), 0);
    const updated = { ...next, updatedAt: now() };
    if (kind === 'inventaire') updated.countedAt = now();
    if (kind === 'reception' && updated.reorder?.state === 'ordered') updated.reorder = null;
    await idb.put('parts', updated);
    state.parts.set(partId, updated);
    let movement = null;
    if (applied) {
      movement = {
        id: uid(),
        partId,
        partName: part.name,
        casierId,
        casierCode: casierCode(state.casiers.get(casierId)),
        delta: applied,
        qtyAfter: total,
        kind,
        machineId,
        note,
        at: now(),
      };
      if (kind === 'reception' && part.reorder) movement.prevReorder = part.reorder;
      if (!existed) movement.newLocation = true; // annuler retire alors l'emplacement créé
      await idb.put('movements', movement);
    }
    emit();
    return movement;
  },

  async undoMove(movement) {
    const part = state.parts.get(movement.partId);
    if (part) {
      const { part: next } = applyDelta(part, movement.casierId, -movement.delta);
      const updated = { ...next, updatedAt: now() };
      if (movement.newLocation) {
        updated.locations = updated.locations.filter((l) => l.casierId !== movement.casierId || Number(l.qty) > 0);
      }
      if (movement.prevReorder) updated.reorder = movement.prevReorder;
      await idb.put('parts', updated);
      state.parts.set(part.id, updated);
    }
    await idb.delete('movements', movement.id);
    emit();
  },

  async transfer(partId, fromId, toId, qty) {
    const a = await repo.move(partId, fromId, -qty, { kind: 'transfert', note: `vers ${casierCode(state.casiers.get(toId))}` });
    if (!a) return null;
    await repo.move(partId, toId, -a.delta, { kind: 'transfert', note: `depuis ${casierCode(state.casiers.get(fromId))}` });
    return a;
  },

  async movements({ partId, machineId, limit = 200 } = {}) {
    const list = partId ? await idb.getAllByIndex('movements', 'partId', partId) : await idb.getAll('movements');
    return list
      .filter((m) => !machineId || m.machineId === machineId)
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .slice(0, limit);
  },

  /* ---------- Réapprovisionnement ---------- */
  async setReorder(partId, reorder) {
    const part = state.parts.get(partId);
    if (!part) return;
    return repo.savePart({ ...part, reorder });
  },

  /* ---------- Étagères et casiers ---------- */
  shelves: () => normalizeShelves(state.meta.get('shelves')),
  shelf: (letter) => repo.shelves().list.find((s) => s.letter === letter) || null,
  casiers: () => [...state.casiers.values()].sort(compareCasiers),
  casier: (id) => state.casiers.get(id),
  casiersOf: (letter) => repo.casiers().filter((c) => c.shelf === letter),
  casierAt: (shelf, level, slot) =>
    [...state.casiers.values()].find((c) => c.shelf === shelf && c.level === level && c.slot === slot) || null,
  casierByCode(code) {
    const a = parseCode(code);
    return a ? repo.casierAt(a.shelf, a.level, a.slot) : null;
  },
  /** Numéro d'avant les étagères (casier 1, 2, 3…), gardé pour s'y retrouver. */
  casierByOldNumber: (n) => [...state.casiers.values()].find((c) => c.oldNumber != null && String(c.oldNumber) === String(n).trim()) || null,
  isCasierEmpty: (id) => !repo.parts().some((p) => (p.locations || []).some((l) => l.casierId === id)),

  /** Contenu noté et notes d'un casier (son code, lui, découle de sa place). */
  async saveCasier(input) {
    const c = { ...state.casiers.get(input.id), ...input };
    await idb.put('casiers', c);
    state.casiers.set(c.id, c);
    emit();
    return c;
  },

  /**
   * Nouvelle forme d'une étagère : casiers par niveau, du niveau 1 au dernier.
   * Crée l'étagère si la lettre est nouvelle. Refuse (err.blocked) si des casiers
   * qui contiennent des pièces disparaîtraient.
   */
  async saveShelf(letter, levels) {
    const shelves = repo.shelves();
    const lv = normalizeLevels(levels);
    const { create, drop, blocked } = reshape(letter, lv, repo.casiers(), (c) => repo.isCasierEmpty(c.id));
    if (blocked.length) throw blockedError('Des casiers à retirer contiennent encore des pièces.', blocked);
    const exists = shelves.list.some((s) => s.letter === letter);
    const list = exists ? shelves.list.map((s) => (s.letter === letter ? { ...s, levels: lv } : s)) : [...shelves.list, { letter, levels: lv }];
    const next = normalizeShelves({ ...shelves, list });
    const added = create.map(newCasier);
    await idb.batch({ put: { casiers: added, meta: [{ key: 'shelves', value: next }] }, del: { casiers: drop.map((c) => c.id) } });
    added.forEach((c) => state.casiers.set(c.id, c));
    drop.forEach((c) => state.casiers.delete(c.id));
    state.meta.set('shelves', next);
    emit();
    return { created: added.length, removed: drop.length };
  },

  /** Descriptifs écrits à côté des codes : celui de l'étagère et ceux de ses niveaux (index 0 = niveau 1). */
  async setShelfLabels(letter, { label, levelLabels }) {
    const shelves = repo.shelves();
    const next = normalizeShelves({
      ...shelves,
      list: shelves.list.map((s) => (s.letter === letter ? { ...s, label, levelLabels } : s)),
    });
    await idb.batch({ put: { meta: [{ key: 'shelves', value: next }] } });
    state.meta.set('shelves', next);
    emit();
  },

  async deleteShelf(letter) {
    const shelves = repo.shelves();
    if (shelves.list.length <= 1) throw new Error('Gardez au moins une étagère.');
    const mine = repo.casiersOf(letter);
    const full = mine.filter((c) => !repo.isCasierEmpty(c.id));
    if (full.length) throw blockedError('Des casiers de cette étagère contiennent encore des pièces.', full);
    const next = { ...shelves, list: shelves.list.filter((s) => s.letter !== letter) };
    await idb.batch({ put: { meta: [{ key: 'shelves', value: next }] }, del: { casiers: mine.map((c) => c.id) } });
    mine.forEach((c) => state.casiers.delete(c.id));
    state.meta.set('shelves', next);
    emit();
  },

  /** Niveau 1 en haut ('top') ou en bas ('bottom') : les casiers restent en place, leurs codes changent. */
  async setNumbering(value) {
    const shelves = repo.shelves();
    if (shelves.numbering === value) return;
    const { shelves: next, casiers } = flipLevels(shelves, repo.casiers());
    await idb.batch({ put: { casiers, meta: [{ key: 'shelves', value: next }] } });
    casiers.forEach((c) => state.casiers.set(c.id, c));
    state.meta.set('shelves', next);
    emit();
  },

  /** Casier désigné par un code d'import (A305…) : l'étagère est agrandie au besoin. */
  async ensureCasierAt(letter, level, slot) {
    const found = repo.casierAt(letter, level, slot);
    if (found) return found;
    if (level > MAX_LEVELS || slot > MAX_SLOTS) return null;
    const levels = [...(repo.shelf(letter)?.levels || [])];
    while (levels.length < level) levels.push(levels[levels.length - 1] || 1);
    levels[level - 1] = Math.max(levels[level - 1], slot);
    await repo.saveShelf(letter, levels);
    return repo.casierAt(letter, level, slot);
  },

  /** Déplace tout le contenu d'un casier dans un autre (réorganisation). */
  async moveContents(fromId, toId) {
    if (fromId === toId) return 0;
    const parts = repo.partsInCasier(fromId);
    for (const p of parts) {
      const qty = qtyIn(p, fromId);
      if (qty > 0) await repo.transfer(p.id, fromId, toId, qty);
      // L'emplacement suit, même à zéro : il dit où ranger la pièce au retour.
      const cur = state.parts.get(p.id);
      const from = cur.locations.find((l) => l.casierId === fromId);
      if (!from) continue;
      const to = cur.locations.find((l) => l.casierId === toId);
      const locations = to
        ? cur.locations.filter((l) => l !== from).map((l) => (l === to && !l.spot && from.spot ? { ...l, spot: from.spot } : l))
        : cur.locations.map((l) => (l === from ? { ...l, casierId: toId } : l));
      const updated = { ...cur, locations, updatedAt: now() };
      await idb.put('parts', updated);
      state.parts.set(p.id, updated);
    }
    emit();
    return parts.length;
  },

  /* ---------- Machines ---------- */
  machines: () => [...state.machines.values()].sort(byName),
  machine: (id) => state.machines.get(id),
  async saveMachine(input) {
    const m = { ...input };
    if (!m.id) {
      m.id = uid();
      m.createdAt = now();
    }
    await idb.put('machines', m);
    state.machines.set(m.id, m);
    emit();
    return m;
  },
  async deleteMachine(id) {
    const touched = repo.partsForMachine(id).map((p) => ({ ...p, machineIds: p.machineIds.filter((x) => x !== id) }));
    await idb.bulkPut('parts', touched);
    touched.forEach((p) => state.parts.set(p.id, p));
    const m = state.machines.get(id);
    if (m?.photoId) await idb.delete('photos', m.photoId);
    await idb.delete('machines', id);
    state.machines.delete(id);
    emit();
  },
  async findOrCreateMachine(name) {
    const n = normalize(name);
    const found = repo.machines().find((m) => normalize(m.name) === n);
    return found || repo.saveMachine({ name: name.trim() });
  },

  /* ---------- Fournisseurs ---------- */
  suppliers: () => [...state.suppliers.values()].sort(byName),
  supplier: (id) => state.suppliers.get(id),
  async saveSupplier(input) {
    const s = { ...input };
    if (!s.id) s.id = uid();
    await idb.put('suppliers', s);
    state.suppliers.set(s.id, s);
    emit();
    return s;
  },
  async deleteSupplier(id) {
    const touched = repo
      .partsForSupplier(id)
      .map((p) => ({ ...p, sources: p.sources.filter((s) => s.supplierId !== id) }));
    await idb.bulkPut('parts', touched);
    touched.forEach((p) => state.parts.set(p.id, p));
    await idb.delete('suppliers', id);
    state.suppliers.delete(id);
    emit();
  },
  async findOrCreateSupplier(name) {
    const n = normalize(name);
    const found = repo.suppliers().find((s) => normalize(s.name) === n);
    return found || repo.saveSupplier({ name: name.trim() });
  },

  /* ---------- Secteurs : liste tenue par l'utilisateur, un secteur par pièce ---------- */
  sectors: () => [...(state.meta.get('sectors') || [])].sort(byName),
  sector: (id) => (id ? (state.meta.get('sectors') || []).find((s) => s.id === id) : undefined),
  sectorUsage() {
    const count = new Map();
    for (const p of state.parts.values()) if (p.sectorId) count.set(p.sectorId, (count.get(p.sectorId) || 0) + 1);
    return count;
  },
  /** Ajoute un secteur, ou renvoie celui qui porte déjà ce nom (casse et accents ignorés). */
  async addSector(name) {
    const clean = cleanName(name);
    if (!clean) throw new Error('Donnez un nom au secteur');
    const found = repo.sectors().find((s) => normalize(s.name) === normalize(clean));
    if (found) return found;
    const sector = { id: uid(), name: clean };
    await repo.setMeta('sectors', [...(state.meta.get('sectors') || []), sector]);
    return sector;
  },
  async renameSector(id, name) {
    const clean = cleanName(name);
    if (!clean) throw new Error('Donnez un nom au secteur');
    if (repo.sectors().some((s) => s.id !== id && normalize(s.name) === normalize(clean))) {
      throw new Error(`Le secteur « ${clean} » existe déjà`);
    }
    await repo.setMeta('sectors', (state.meta.get('sectors') || []).map((s) => (s.id === id ? { ...s, name: clean } : s)));
  },
  /** Retire le secteur de la liste ; les pièces qui l'avaient n'ont plus de secteur. */
  async deleteSector(id) {
    const touched = repo.parts().filter((p) => p.sectorId === id).map((p) => ({ ...p, sectorId: '' }));
    const list = (state.meta.get('sectors') || []).filter((s) => s.id !== id);
    await idb.batch({ put: { parts: touched, meta: [{ key: 'sectors', value: list }] } });
    touched.forEach((p) => state.parts.set(p.id, p));
    state.meta.set('sectors', list);
    emit();
    return touched.length;
  },

  /* ---------- Photos ---------- */
  async addPhoto({ full, thumb }) {
    const id = uid();
    await idb.put('photos', { id, full, thumb, createdAt: now() });
    return id;
  },
  getPhoto: (id) => idb.get('photos', id),
  deletePhotos: (ids) => idb.bulkDelete('photos', ids),

  /* ---------- Réglages ---------- */
  meta: (key, fallback = null) => (state.meta.has(key) ? state.meta.get(key) : fallback),
  async setMeta(key, value) {
    await idb.put('meta', { key, value });
    state.meta.set(key, value);
    emit();
  },

  /* ---------- Remise à zéro / chargement en bloc ---------- */
  async replaceAll({ parts = [], casiers = [], machines = [], suppliers = [], movements = [], photos = [], meta = [] }) {
    await idb.clearAll();
    for (const m of Object.values(state)) m.clear();
    await idb.bulkPut('parts', parts);
    await idb.bulkPut('casiers', casiers);
    await idb.bulkPut('machines', machines);
    await idb.bulkPut('suppliers', suppliers);
    await idb.bulkPut('movements', movements);
    await idb.bulkPut('photos', photos);
    await idb.bulkPut('meta', meta);
    await repo.init();
    emit();
  },

  async dumpRaw() {
    const stores = ['parts', 'casiers', 'machines', 'suppliers', 'movements', 'photos', 'meta'];
    const values = await Promise.all(stores.map((s) => idb.getAll(s)));
    return Object.fromEntries(stores.map((s, i) => [s, values[i]]));
  },

  stats() {
    return {
      parts: state.parts.size,
      machines: state.machines.size,
      suppliers: state.suppliers.size,
      casiers: state.casiers.size,
      shelves: repo.shelves().list.length,
      sectors: repo.sectors().length,
    };
  },
};
