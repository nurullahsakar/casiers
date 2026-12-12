// Réapprovisionnement : ce qui est à commander (regroupé par fournisseur),
// ce qui est en commande (à réceptionner).

import { h, icon, toast, copyText, emptyState, formatDate, relativeDays } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, partRow } from '../components.js';
import { reorderState, suggestedOrderQty, stockStatus } from '../core/stock.js';
import { splitRefs, plural } from '../core/text.js';
import { rerender, setQuery } from '../router.js';
import { orderSheet, receiveSheet } from './stock-sheets.js';
import { contactButtons } from './suppliers.js';

function supplierFor(part) {
  return part.reorder?.supplierId || part.sources?.find((s) => s.supplierId)?.supplierId || '';
}

function orderLineText(part, supplierId) {
  const src = (part.sources || []).find((s) => s.supplierId === supplierId);
  const ref = src?.supplierRef || splitRefs(part.refs)[0];
  const qty = part.reorder?.qty || suggestedOrderQty(part);
  return `- ${qty} × ${ref ? ref + ' – ' : ''}${part.name}`;
}

export function composeOrder(parts, supplier) {
  const lines = parts.map((p) => orderLineText(p, supplier?.id));
  return [
    'Bonjour,',
    '',
    'Je souhaite commander :',
    ...lines,
    '',
    supplier?.customerNo ? `N° client : ${supplier.customerNo}` : null,
    'Merci de me confirmer le prix et le délai.',
  ].filter((l) => l !== null).join('\n');
}

async function shareText(text) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  copyText(text);
}

export function ordersView(_params, query) {
  const tab = query.onglet === 'en-cours' ? 'en-cours' : 'a-commander';
  const filterSupplier = query.fournisseur || '';
  let parts = repo.parts();
  if (filterSupplier) parts = parts.filter((p) => supplierFor(p) === filterSupplier || (p.sources || []).some((s) => s.supplierId === filterSupplier));
  const todo = parts.filter((p) => reorderState(p) === 'todo');
  const ordered = parts.filter((p) => reorderState(p) === 'ordered');

  const switchTab = (t) => {
    setQuery({ onglet: t === 'en-cours' ? 'en-cours' : '' });
    rerender();
  };

  const tabs = h('div', { class: 'tabs-inline', role: 'tablist' },
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'a-commander'), class: tab === 'a-commander' && 'is-on', onclick: () => switchTab('a-commander') }, `À commander (${todo.length})`),
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === 'en-cours'), class: tab === 'en-cours' && 'is-on', onclick: () => switchTab('en-cours') }, `En commande (${ordered.length})`)
  );

  const filterNote = filterSupplier
    ? h('p', { class: 'count-line' }, `Fournisseur : ${repo.supplier(filterSupplier)?.name || '?'} `, h('a', { href: '#/commandes' }, 'tout afficher'))
    : null;

  let body;
  if (tab === 'a-commander') {
    if (!todo.length) {
      body = emptyState('Rien à commander', 'Une pièce apparaît ici dès que son stock atteint le seuil d’alerte, ou quand vous l’ajoutez à la liste depuis sa fiche.');
    } else {
      const groups = new Map();
      for (const p of todo) {
        const sid = supplierFor(p);
        if (!groups.has(sid)) groups.set(sid, []);
        groups.get(sid).push(p);
      }
      const sorted = [...groups.entries()].sort(([a], [b]) => (!a ? 1 : !b ? -1 : (repo.supplier(a)?.name || '').localeCompare(repo.supplier(b)?.name || '', 'fr')));
      body = h('div', null, sorted.map(([sid, list]) => {
        const sup = repo.supplier(sid);
        list.sort((a, b) => (stockStatus(a) === 'rupture' ? -1 : 0) - (stockStatus(b) === 'rupture' ? -1 : 0));
        const message = composeOrder(list, sup);
        return h('section', { class: 'supplier-group' },
          h('div', { class: 'section-head' },
            h('h2', null, sup ? sup.name : 'Fournisseur à préciser'),
            sup ? h('a', { href: `#/fournisseur/${sup.id}` }, 'Fiche') : null
          ),
          h('div', { class: 'list' }, list.map((p) =>
            h('div', { class: 'order-line' },
              partRow(p),
              h('div', { class: 'row-actions' },
                h('span', { class: 'hint', style: { alignSelf: 'center', flex: '1 1 100%' } },
                  `À commander : ${p.reorder?.qty || suggestedOrderQty(p)}`,
                  (() => {
                    const src = (p.sources || []).find((s) => s.supplierId === sid);
                    return src?.supplierRef ? ` – réf. ${src.supplierRef}` : '';
                  })()),
                h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: async () => { if (await orderSheet(p)) rerender(); } }, 'Marquer commandée'),
                (p.sources || []).find((s) => s.supplierId === sid && s.url)
                  ? h('a', { class: 'btn btn-sm', href: p.sources.find((s) => s.supplierId === sid && s.url).url, target: '_blank', rel: 'noopener' }, icon('link'), 'Page produit')
                  : null
              )
            )
          )),
          h('div', { class: 'row-actions', style: { marginTop: '10px' } },
            sup ? contactButtons(sup, { small: true, subject: 'Commande de pièces', body: message }) : null,
            h('button', { class: 'btn btn-sm', type: 'button', onclick: () => shareText(message) }, icon('share'), 'Partager la liste'),
            list.length > 1
              ? h('button', {
                  class: 'btn btn-sm', type: 'button',
                  onclick: async () => {
                    const at = new Date().toISOString();
                    for (const p of list) await repo.setReorder(p.id, { state: 'ordered', qty: p.reorder?.qty || suggestedOrderQty(p), supplierId: sid || null, at, note: '' });
                    toast(`${plural(list.length, 'pièce marquée', 'pièces marquées')} commandée${list.length > 1 ? 's' : ''}`);
                    rerender();
                  },
                }, icon('check'), 'Tout marquer commandé')
              : null
          )
        );
      }));
    }
  } else if (!ordered.length) {
    body = emptyState('Aucune commande en attente', 'Quand vous passez une commande, marquez la pièce « commandée » : elle attendra ici sa réception.');
  } else {
    ordered.sort((a, b) => (a.reorder.at < b.reorder.at ? -1 : 1));
    body = h('div', { class: 'list' }, ordered.map((p) => {
      const sup = repo.supplier(p.reorder.supplierId);
      const days = relativeDays(p.reorder.at);
      return h('div', { class: 'order-line' },
        partRow(p),
        h('p', { class: 'hint' },
          `${p.reorder.qty} commandée${p.reorder.qty > 1 ? 's' : ''} le ${formatDate(p.reorder.at)}`,
          sup ? ` chez ${sup.name}` : '',
          days > 0 ? ` (il y a ${plural(days, 'jour', 'jours')})` : '',
          p.reorder.note ? `. ${p.reorder.note}` : ''
        ),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: async () => { if (await receiveSheet(p)) rerender(); } }, 'Réceptionner'),
          sup ? contactButtons(sup, { small: true, subject: `Suivi de commande : ${p.name}` }) : null
        )
      );
    }));
  }

  return h('div', null,
    topbar('Commandes', { sub: 'Stock à refaire et commandes en attente' }),
    tabs,
    filterNote,
    body
  );
}
