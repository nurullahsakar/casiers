// Dépôt : données chargées en mémoire au démarrage (quelques centaines de fiches
// tiennent sans problème), écrites dans IndexedDB à chaque modification.

import { idb } from './db.js';
import { applyDelta, setQty } from './core/stock.js';
import { normalize } from './core/text.js';
import { arrange, byNumber, normalizeLayout } from './core/layout.js';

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

export const DEFAULT_CASIER_COUNT = 10;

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
    if (!state.casiers.size) {
      const list = Array.from({ length: DEFAULT_CASIER_COUNT }, (_, i) => ({
        id: `c${i + 1}`,
        number: i + 1,
        label: '',
        notes: '',
      }));
      await idb.bulkPut('casiers', list);
      list.forEach((c) => state.casiers.set(c.id, c));
    }
  },

  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  ctx() {
    return { machinesById: state.machines, suppliersById: state.suppliers, casiersById: state.casiers };
  },

  /* ---------- Pièces ---------- */
  parts: () => [...state.parts.values()].sort(byName),
  part: (id) => state.parts.get(id),
  partsInCasier: (casierId) =>
    repo.parts().filter((p) => (p.locations || []).some((l) => l.casierId === casierId)),
  partsForMachine: (machineId) => repo.parts().filter((p) => (p.machineIds || []).includes(machineId)),
  partsForSupplier: (supplierId) =>
    repo.parts().filter((p) => (p.sources || []).some((s) => s.supplierId === supplierId)),
  categories() {
    const set = new Set();
    for (const p of state.parts.values()) if (p.category) set.add(p.category);
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
  },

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
        casierNumber: state.casiers.get(casierId)?.number ?? '?',
        delta: applied,
        qtyAfter: total,
        kind,
        machineId,
        note,
        at: now(),
      };
      if (kind === 'reception' && part.reorder) movement.prevReorder = part.reorder;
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
      if (movement.prevReorder) updated.reorder = movement.prevReorder;
      await idb.put('parts', updated);
      state.parts.set(part.id, updated);
    }
    await idb.delete('movements', movement.id);
    emit();
  },

  async transfer(partId, fromId, toId, qty) {
    const a = await repo.move(partId, fromId, -qty, { kind: 'transfert', note: `vers casier ${state.casiers.get(toId)?.number}` });
    if (!a) return null;
    await repo.move(partId, toId, -a.delta, { kind: 'transfert', note: `depuis casier ${state.casiers.get(fromId)?.number}` });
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

  /* ---------- Casiers ---------- */
  casiers: () => [...state.casiers.values()].sort(byNumber),
  casier: (id) => state.casiers.get(id),
  casierByNumber: (n) => repo.casiers().find((c) => String(c.number) === String(n).trim()),
  async saveCasier(input) {
    const c = { ...input };
    if (!c.id) {
      c.id = uid();
      // Avec une disposition enregistrée, un nouveau casier prend la première case libre et la garde.
      if (state.meta.has('layout') && c.pos === undefined) {
        c.pos = arrange([...repo.casiers(), c], repo.layout()).pos.get(c.id) ?? null;
      }
    }
    await idb.put('casiers', c);
    state.casiers.set(c.id, c);
    emit();
    return c;
  },
  async deleteCasier(id) {
    if (repo.partsInCasier(id).length) throw new Error('Ce casier contient encore des pièces.');
    await idb.delete('casiers', id);
    state.casiers.delete(id);
    emit();
  },

  /* ---------- Disposition du meuble (colonnes × lignes) ---------- */
  layout: () => normalizeLayout(state.meta.get('layout'), state.casiers.size),
  arrangement: () => arrange(repo.casiers(), repo.layout()),
  /** placements : [{ casier, pos }] ; un casier sans id est créé. pos null = hors de l'armoire. */
  async saveLayout(layout, placements) {
    const list = placements.map(({ casier, pos }) => ({
      label: '',
      notes: '',
      ...casier,
      id: casier.id || uid(),
      pos: pos ? { col: pos.col, row: pos.row } : null,
    }));
    await idb.bulkPut('casiers', list);
    list.forEach((c) => state.casiers.set(c.id, c));
    await repo.setMeta('layout', normalizeLayout(layout, list.length));
    emit();
    return list;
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
    };
  },
};
