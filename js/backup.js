// Sauvegarde complète (JSON avec photos), export/import tableur (CSV).

import { repo } from './repo.js';
import { toCSV, parseCSV } from './core/csv.js';
import { partsToRows, rowsToRecords, CSV_COLUMNS } from './core/inventory-csv.js';
import { parseCode } from './core/shelves.js';
import { normalize } from './core/text.js';

const blobToDataURL = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

async function dataURLToBlob(url) {
  const res = await fetch(url);
  return res.blob();
}

const stamp = () => new Date().toISOString().slice(0, 10);

export async function exportJSON() {
  const raw = await repo.dumpRaw();
  const photos = [];
  for (const p of raw.photos) {
    photos.push({
      id: p.id,
      createdAt: p.createdAt,
      full: p.full ? await blobToDataURL(p.full) : null,
      thumb: p.thumb ? await blobToDataURL(p.thumb) : null,
    });
  }
  const payload = {
    app: 'casiers',
    format: 1,
    exportedAt: new Date().toISOString(),
    ...raw,
    meta: raw.meta.filter((m) => m.key !== 'lastExport'),
    photos,
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  await repo.setMeta('lastExport', payload.exportedAt);
  return { blob, filename: `casiers-sauvegarde-${stamp()}.json` };
}

export async function readBackup(file) {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'casiers' || !Array.isArray(data.parts)) {
    throw new Error('Ce fichier n’est pas une sauvegarde de Casiers.');
  }
  return data;
}

export async function restoreJSON(data) {
  const photos = [];
  for (const p of data.photos || []) {
    photos.push({
      id: p.id,
      createdAt: p.createdAt,
      full: p.full ? await dataURLToBlob(p.full) : null,
      thumb: p.thumb ? await dataURLToBlob(p.thumb) : null,
    });
  }
  await repo.replaceAll({
    parts: data.parts || [],
    casiers: data.casiers || [],
    machines: data.machines || [],
    suppliers: data.suppliers || [],
    movements: data.movements || [],
    meta: (data.meta || []).concat([{ key: 'lastExport', value: data.exportedAt }]),
    photos,
  });
}

export function exportCSV() {
  const csv = toCSV(partsToRows(repo.parts(), repo.ctx()));
  return { blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename: `casiers-inventaire-${stamp()}.csv` };
}

export function csvTemplate() {
  const rows = [
    CSV_COLUMNS,
    ['Roulement de broche', 'Usinage', '6204-2RS', 'A302:4', '', '2', 'Tour n° 2', 'Ø47 x Ø20 x 14', 'Roulements Express', 'RE-6204', '6,90', '', ''],
    ['Courroie moteur', 'Utilités', 'A42', 'A101:2, A205:1', '', '1', 'Compresseur', '13 x 1070', '', '', '', '', 'Vérifier la tension'],
  ];
  return { blob: new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }), filename: 'casiers-modele-import.csv' };
}

/** Prépare l'import : renvoie un aperçu, puis apply() pour l'écrire. */
export async function prepareCSVImport(file) {
  const { records, errors } = rowsToRecords(parseCSV(await file.text()));
  const existing = new Map(repo.parts().map((p) => [p.name.trim().toLowerCase(), p]));
  // Emplacement : code de casier (A305), l'étagère est agrandie au besoin ; ou ancien numéro (12).
  const find = (token) => repo.casierByCode(token) || repo.casierByOldNumber(token);
  const toCreate = new Set();
  const unknown = new Set();
  for (const r of records) {
    for (const l of r.locations) {
      if (find(l.casier)) continue;
      if (parseCode(l.casier)) toCreate.add(l.casier);
      else unknown.add(l.casier);
    }
  }
  const updates = records.filter((r) => existing.has(r.name.trim().toLowerCase())).length;
  // Secteurs absents de la liste : ajoutés à l'import (un seul par nom, casse et accents ignorés).
  const knownSectors = new Set(repo.sectors().map((s) => normalize(s.name)));
  const newSectors = new Map();
  for (const r of records) {
    const n = normalize(r.sector);
    if (n && !knownSectors.has(n) && !newSectors.has(n)) newSectors.set(n, r.sector.trim());
  }

  async function apply() {
    for (const code of toCreate) {
      const a = parseCode(code);
      await repo.ensureCasierAt(a.shelf, a.level, a.slot);
    }
    let created = 0;
    let updated = 0;
    for (const r of records) {
      const machineIds = [];
      for (const name of r.machines) machineIds.push((await repo.findOrCreateMachine(name)).id);
      let sources = [];
      if (r.supplier || r.supplierRef || r.url) {
        const sup = r.supplier ? await repo.findOrCreateSupplier(r.supplier) : null;
        sources = [{ supplierId: sup?.id || '', supplierRef: r.supplierRef, price: r.price, url: r.url, leadTime: '' }];
      }
      const prev = existing.get(r.name.trim().toLowerCase());
      const locations = r.locations
        .map((l) => {
          const casierId = find(l.casier)?.id;
          const spot = prev?.locations?.find((x) => x.casierId === casierId)?.spot || '';
          return { casierId, qty: l.qty, spot };
        })
        .filter((l) => l.casierId);
      const base = prev ? { ...prev } : { photoIds: [] };
      const sectorId = r.sector ? (await repo.addSector(r.sector)).id : base.sectorId || '';
      await repo.savePart({
        ...base,
        name: r.name,
        sectorId,
        refs: r.refs || base.refs || '',
        notes: r.notes || base.notes || '',
        minQty: r.minQty,
        machineIds: [...new Set([...(base.machineIds || []), ...machineIds])],
        attrs: {
          ...(base.attrs || {}),
          dims: r.dims || base.attrs?.dims || '',
        },
        locations: locations.length ? locations : base.locations || [],
        sources: sources.length ? sources : base.sources || [],
      });
      prev ? updated++ : created++;
    }
    return { created, updated };
  }

  return { count: records.length, updates, errors, created: [...toCreate], unknown: [...unknown], sectors: [...newSectors.values()], apply };
}
