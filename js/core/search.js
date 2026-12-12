// Recherche et identification sans IA : indexation des fiches + score par critères.
// Chaque critère rapporte des points et une raison lisible ("Machine ✓", "Réf. proche").
// Rien n'est exclu sur un critère incertain : une pièce cassée peut tromper.

import { normalize, compactRef, tokens, splitRefs, numbersIn, editDistance } from './text.js';
import { COLOR_NEIGHBOURS } from './vocab.js';
import { totalQty } from './stock.js';

/** ctx = { machinesById: Map, suppliersById: Map } */
export function indexPart(part, ctx = {}) {
  const machines = (part.machineIds || [])
    .map((id) => ctx.machinesById?.get(id))
    .filter(Boolean);
  const supplierRefs = (part.sources || []).map((s) => s.supplierRef).filter(Boolean);
  const refs = [...splitRefs(part.refs), ...supplierRefs];
  const text = normalize(
    [
      part.name,
      part.category,
      part.refs,
      part.description,
      part.notes,
      part.attrs?.dims,
      (part.tags || []).join(' '),
      machines.map((m) => `${m.name} ${m.brand || ''} ${m.model || ''}`).join(' '),
      supplierRefs.join(' '),
    ].join(' ')
  );
  return {
    text,
    nameNorm: normalize(part.name),
    refs,
    refsCompact: refs.map(compactRef).filter(Boolean),
    dims: numbersIn(part.attrs?.dims),
  };
}

function indexFor(part, ctx, cache) {
  if (!cache) return indexPart(part, ctx);
  const key = part.id + ':' + (part.updatedAt || '');
  let idx = cache.get(key);
  if (!idx) {
    idx = indexPart(part, ctx);
    cache.set(key, idx);
  }
  return idx;
}

/** Recherche plein texte de la liste : chaque mot doit apparaître quelque part. */
export function textSearch(parts, query, ctx = {}, cache) {
  const words = tokens(query);
  const q = compactRef(query);
  if (!words.length) return parts.slice();
  const scored = [];
  for (const part of parts) {
    const idx = indexFor(part, ctx, cache);
    const refHit = q.length >= 2 && idx.refsCompact.some((r) => r.includes(q));
    const allWords = words.every((w) => idx.text.includes(w));
    if (!refHit && !allWords) continue;
    let score = 0;
    if (refHit) score += 50;
    if (idx.nameNorm.startsWith(words[0])) score += 20;
    for (const w of words) if (idx.nameNorm.includes(w)) score += 5;
    scored.push({ part, score });
  }
  scored.sort((a, b) => b.score - a.score || a.part.name.localeCompare(b.part.name, 'fr'));
  return scored.map((s) => s.part);
}

/**
 * Gravure usée, caractère mal lu (0/O, 1/I, 8/B…) ou référence lue en partie :
 * la saisie ressemble à la référence entière ou à un morceau de celle-ci.
 */
export function fuzzyContains(ref, q) {
  const tol = q.length >= 7 ? 2 : 1;
  if (editDistance(q, ref, tol) <= tol) return true;
  for (let i = 0; i + q.length <= ref.length; i++) {
    if (editDistance(q, ref.slice(i, i + q.length), tol) <= tol) return true;
  }
  return false;
}

function scoreRef(query, idx) {
  const q = compactRef(query);
  if (q.length < 2) return null;
  let best = null;
  for (const r of idx.refsCompact) {
    if (r === q) return { pts: 100, label: 'Référence identique', ok: true };
    if (q.length >= 3 && (r.includes(q) || (r.length >= 3 && q.includes(r)))) {
      best = { pts: 60, label: 'Référence proche', ok: true };
    } else if (!best && q.length >= 4 && fuzzyContains(r, q)) {
      best = { pts: 40, label: 'Référence ressemblante', ok: 'partial' };
    }
  }
  if (best) return best;
  if (idx.text.includes(normalize(query))) return { pts: 20, label: 'Texte trouvé dans la fiche', ok: 'partial' };
  return { pts: 0, label: 'Référence non trouvée', ok: false };
}

function scoreDims(query, idx) {
  const qn = numbersIn(query).filter((n) => n > 0);
  if (!qn.length || !idx.dims.length) return null;
  let matched = 0;
  for (const n of qn) {
    const closest = idx.dims.reduce((best, d) => (Math.abs(d - n) < Math.abs(best - n) ? d : best), idx.dims[0]);
    const gap = Math.abs(closest - n) / Math.max(n, closest);
    if (gap <= 0.05) matched += 1;
    else if (gap <= 0.15) matched += 0.5;
  }
  if (!matched) return { pts: -10, label: 'Dimensions différentes', ok: false };
  const ratio = matched / qn.length;
  return {
    pts: Math.round(35 * ratio),
    label: ratio === 1 ? 'Dimensions ✓' : 'Dimensions proches',
    ok: ratio === 1 ? true : 'partial',
  };
}

/**
 * criteria = { machineId, category, color, material, ref, dims, casierId, text }
 * @returns [{ part, score, reasons: [{label, ok}] }] triés, les plus probables d'abord
 */
export function identify(parts, criteria = {}, ctx = {}, cache) {
  const active = Object.entries(criteria).filter(([, v]) => v != null && String(v).trim() !== '');
  if (!active.length) return [];
  const results = [];
  for (const part of parts) {
    const idx = indexFor(part, ctx, cache);
    const reasons = [];
    let score = 0;
    const add = (r) => {
      if (!r) return;
      score += r.pts;
      reasons.push({ label: r.label, ok: r.ok });
    };

    if (criteria.ref) add(scoreRef(criteria.ref, idx));

    if (criteria.machineId) {
      const ids = part.machineIds || [];
      if (ids.includes(criteria.machineId)) add({ pts: 40, label: 'Machine ✓', ok: true });
      else if (ids.length) add({ pts: -25, label: 'Autre machine', ok: false });
    }

    if (criteria.category) {
      if (!part.category) {
        /* type inconnu : neutre */
      } else if (normalize(part.category) === normalize(criteria.category)) add({ pts: 30, label: 'Type ✓', ok: true });
      else add({ pts: -20, label: 'Autre type', ok: false });
    }

    if (criteria.color && part.attrs?.color) {
      if (part.attrs.color === criteria.color) add({ pts: 15, label: 'Couleur ✓', ok: true });
      else if ((COLOR_NEIGHBOURS[criteria.color] || []).includes(part.attrs.color))
        add({ pts: 6, label: 'Couleur proche', ok: 'partial' });
      else add({ pts: -8, label: 'Autre couleur', ok: false });
    }

    if (criteria.material && part.attrs?.material) {
      if (part.attrs.material === criteria.material) add({ pts: 12, label: 'Matière ✓', ok: true });
      else add({ pts: -8, label: 'Autre matière', ok: false });
    }

    if (criteria.dims) add(scoreDims(criteria.dims, idx));

    if (criteria.casierId) {
      if ((part.locations || []).some((l) => l.casierId === criteria.casierId))
        add({ pts: 15, label: 'Casier ✓', ok: true });
    }

    if (criteria.text) {
      const words = tokens(criteria.text);
      const hits = words.filter((w) => idx.text.includes(w));
      if (hits.length) add({ pts: 10 * hits.length, label: hits.length === words.length ? 'Mots ✓' : 'Mots en partie', ok: hits.length === words.length ? true : 'partial' });
    }

    if (score > 0) results.push({ part, score, reasons });
  }
  results.sort(
    (a, b) =>
      b.score - a.score ||
      Number(totalQty(b.part) > 0) - Number(totalQty(a.part) > 0) ||
      a.part.name.localeCompare(b.part.name, 'fr')
  );
  return results;
}
