// Règles de stock, pures et testables.

export function totalQty(part) {
  return (part.locations || []).reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
}

export function qtyIn(part, casierId) {
  const loc = (part.locations || []).find((l) => l.casierId === casierId);
  return loc ? Number(loc.qty) || 0 : 0;
}

/** ok | bas | rupture. "bas" = au niveau du seuil d'alerte ou en dessous. */
export function stockStatus(part) {
  const total = totalQty(part);
  const min = Number(part.minQty) || 0;
  if (total <= 0) return 'rupture';
  if (total <= min) return 'bas';
  return 'ok';
}

export const STATUS_LABEL = { ok: 'En stock', bas: 'Stock bas', rupture: 'Rupture' };

/**
 * Applique une variation de stock dans un casier. Renvoie une nouvelle pièce
 * et la variation réellement appliquée (on ne descend jamais sous zéro).
 * Un emplacement à zéro est conservé : il dit où ranger la pièce au retour.
 */
export function applyDelta(part, casierId, delta) {
  const locations = (part.locations || []).map((l) => ({ ...l }));
  let loc = locations.find((l) => l.casierId === casierId);
  if (!loc) {
    if (delta <= 0) return { part, applied: 0 };
    loc = { casierId, qty: 0, spot: '' };
    locations.push(loc);
  }
  const before = Number(loc.qty) || 0;
  const after = Math.max(0, before + delta);
  loc.qty = after;
  return { part: { ...part, locations }, applied: after - before };
}

/** Fixe la quantité comptée dans un casier (inventaire). */
export function setQty(part, casierId, qty) {
  const target = Math.max(0, Math.round(Number(qty) || 0));
  return applyDelta(part, casierId, target - qtyIn(part, casierId));
}

/**
 * État de réapprovisionnement :
 *  - 'ordered' : commande passée, en attente de réception
 *  - 'todo'    : à commander (seuil atteint, ou ajoutée à la main)
 *  - null      : rien à faire
 */
export function reorderState(part) {
  if (part.reorder?.state === 'ordered') return 'ordered';
  if (part.reorder?.state === 'todo') return 'todo';
  if (!part.obsolete && stockStatus(part) !== 'ok') return 'todo';
  return null;
}

/** Quantité proposée pour une commande : remonter à deux fois le seuil (au moins 1). */
export function suggestedOrderQty(part) {
  const min = Number(part.minQty) || 0;
  const target = min > 0 ? min * 2 : 1;
  return Math.max(1, target - totalQty(part));
}
