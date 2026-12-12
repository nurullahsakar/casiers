// Feuilles d'action sur le stock : sortir, ajouter, déplacer, commander, réceptionner.

import { h, sheet, field, stepper, toast } from '../ui.js';
import { repo } from '../repo.js';
import { qtyIn, suggestedOrderQty, totalQty } from '../core/stock.js';

const casierLabel = (c) => `Casier ${c.number}${c.label ? ' – ' + c.label : ''}`;

function casierSelect(options, value) {
  return h('select', { value }, options.map((c) =>
    h('option', { value: c.id }, casierLabel(c) + (c.qty != null ? ` (${c.qty} en stock)` : ''))
  ));
}

function machineSelect(part, value = '') {
  const own = (part.machineIds || []).map((id) => repo.machine(id)).filter(Boolean);
  const others = repo.machines().filter((m) => !own.includes(m));
  return h('select', { value },
    h('option', { value: '' }, 'Pas précisé'),
    own.length ? h('optgroup', { label: 'Machines compatibles' }, own.map((m) => h('option', { value: m.id }, m.name))) : null,
    others.length ? h('optgroup', { label: 'Autres machines' }, others.map((m) => h('option', { value: m.id }, m.name))) : null
  );
}

export function undoToast(message, movement) {
  toast(message, {
    action: 'Annuler',
    onAction: async () => {
      await repo.undoMove(movement);
      toast('Mouvement annulé');
    },
  });
}

/** Sortie de stock (pièce utilisée), avec la machine concernée. */
export async function takeOutSheet(part, { casierId, machineId } = {}) {
  const stocked = (part.locations || [])
    .filter((l) => l.qty > 0)
    .map((l) => ({ ...repo.casier(l.casierId), qty: l.qty }))
    .filter((c) => c.id);
  if (!stocked.length) {
    toast('Plus de stock pour cette pièce');
    return null;
  }
  const from = casierSelect(stocked, casierId && stocked.some((c) => c.id === casierId) ? casierId : stocked[0].id);
  let qty = 1;
  const step = stepper(1, { min: 1, onChange: (v) => (qty = v) });
  const machine = machineSelect(part, machineId || (part.machineIds?.length === 1 ? part.machineIds[0] : ''));
  const note = h('input', { type: 'text', placeholder: 'Ex. : remplacement après casse', autocomplete: 'off' });

  return sheet(`Sortir : ${part.name}`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        const m = await repo.move(part.id, from.value, -Math.max(1, qty), { kind: 'sortie', machineId: machine.value || null, note: note.value.trim() });
        if (m) undoToast(`${-m.delta} sortie${-m.delta > 1 ? 's' : ''} du casier ${m.casierNumber}`, m);
        close(m);
      },
    },
    stocked.length > 1 ? field('Depuis le casier', from) : null,
    field('Quantité', step),
    repo.machines().length ? field('Pour quelle machine', machine) : null,
    field('Note (facultatif)', note),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Sortir du stock'))
  );
}

/** Entrée manuelle (retrouvée, rendue, achetée hors commande). */
export async function putInSheet(part, { casierId } = {}) {
  const options = repo.casiers().map((c) => ({ ...c, qty: qtyIn(part, c.id) }));
  const target = casierSelect(options, casierId || part.locations?.[0]?.casierId || options[0]?.id);
  let qty = 1;
  const step = stepper(1, { min: 1, onChange: (v) => (qty = v) });
  const note = h('input', { type: 'text', placeholder: 'Ex. : pièce récupérée, achat comptoir', autocomplete: 'off' });
  return sheet(`Ajouter au stock : ${part.name}`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        const m = await repo.move(part.id, target.value, Math.max(1, qty), { kind: 'entree', note: note.value.trim() });
        if (m) undoToast(`${m.delta} ajoutée${m.delta > 1 ? 's' : ''} au casier ${m.casierNumber}`, m);
        close(m);
      },
    },
    field('Dans le casier', target),
    field('Quantité', step),
    field('Note (facultatif)', note),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Ajouter au stock'))
  );
}

export async function transferSheet(part) {
  const stocked = (part.locations || []).filter((l) => l.qty > 0).map((l) => ({ ...repo.casier(l.casierId), qty: l.qty })).filter((c) => c.id);
  if (!stocked.length) {
    toast('Rien à déplacer : stock à zéro');
    return null;
  }
  const from = casierSelect(stocked, stocked[0].id);
  const to = casierSelect(repo.casiers().map((c) => ({ ...c, qty: qtyIn(part, c.id) })), repo.casiers().find((c) => c.id !== stocked[0].id)?.id);
  let qty = 1;
  const step = stepper(1, { min: 1, onChange: (v) => (qty = v) });
  return sheet('Déplacer vers un autre casier', (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        if (from.value === to.value) {
          toast('Choisissez deux casiers différents');
          return;
        }
        const m = await repo.transfer(part.id, from.value, to.value, qty);
        if (m) toast(`${-m.delta} déplacée${-m.delta > 1 ? 's' : ''} vers le casier ${repo.casier(to.value)?.number}`);
        close(m);
      },
    },
    field('Depuis', from),
    field('Vers', to),
    field('Quantité', step),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Déplacer'))
  );
}

/** Marquer comme commandée : quantité, fournisseur, date. */
export async function orderSheet(part) {
  let qty = part.reorder?.qty || suggestedOrderQty(part);
  const step = stepper(qty, { min: 1, onChange: (v) => (qty = v) });
  const sourceIds = (part.sources || []).map((s) => s.supplierId);
  const suppliers = [...sourceIds.map((id) => repo.supplier(id)).filter(Boolean), ...repo.suppliers().filter((s) => !sourceIds.includes(s.id))];
  const supplier = h('select', { value: part.reorder?.supplierId || sourceIds[0] || '' },
    h('option', { value: '' }, 'Pas précisé'),
    suppliers.map((s) => h('option', { value: s.id }, s.name))
  );
  const date = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10) });
  const note = h('input', { type: 'text', placeholder: 'Ex. : n° de commande, délai annoncé', autocomplete: 'off', value: part.reorder?.note || '' });
  return sheet(`Commandée : ${part.name}`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        await repo.setReorder(part.id, {
          state: 'ordered',
          qty,
          supplierId: supplier.value || null,
          at: date.value ? new Date(date.value).toISOString() : new Date().toISOString(),
          note: note.value.trim(),
        });
        toast('Marquée comme commandée');
        close(true);
      },
    },
    h('p', { class: 'hint' }, `Stock actuel : ${totalQty(part)}. Seuil d’alerte : ${part.minQty || 0}.`),
    field('Quantité commandée', step),
    suppliers.length ? field('Fournisseur', supplier) : null,
    field('Date de commande', date),
    field('Note (facultatif)', note),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Marquer comme commandée'))
  );
}

/** Réception : la quantité arrive dans un casier, la commande est soldée. */
export async function receiveSheet(part) {
  let qty = part.reorder?.qty || 1;
  const step = stepper(qty, { min: 1, onChange: (v) => (qty = v) });
  const options = repo.casiers().map((c) => ({ ...c, qty: qtyIn(part, c.id) }));
  const target = casierSelect(options, part.locations?.[0]?.casierId || options[0]?.id);
  return sheet(`Réception : ${part.name}`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        const m = await repo.move(part.id, target.value, Math.max(1, qty), { kind: 'reception', note: 'Commande reçue' });
        if (m) undoToast(`${m.delta} rangée${m.delta > 1 ? 's' : ''} dans le casier ${m.casierNumber}`, m);
        close(m);
      },
    },
    field('Quantité reçue', step),
    field('Ranger dans le casier', target),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Réceptionner'))
  );
}
