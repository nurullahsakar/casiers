// Composants partagés entre les écrans.

import { h, icon } from './ui.js';
import { repo } from './repo.js';
import { thumb } from './photo.js';
import { totalQty, stockStatus, STATUS_LABEL, reorderState } from './core/stock.js';
import { splitRefs } from './core/text.js';
import { casierCode } from './core/shelves.js';
import { goBack } from './router.js';

/** Porte-étiquette de casier : le code au pochoir (A305), la quantité à côté. */
export function casierTag(casierOrId, qty, { size = 'sm', link = false } = {}) {
  const casier = typeof casierOrId === 'string' ? repo.casier(casierOrId) : casierOrId;
  const num = casierCode(casier);
  const inner = [
    h('span', { class: 'ctag-num' }, String(num)),
    qty != null ? h('span', { class: ['ctag-qty', qty === 0 && 'is-zero'] }, `×${qty}`) : null,
  ];
  const label = `Casier ${num}${casier?.label ? ` (${casier.label})` : ''}${qty != null ? `, ${qty} en stock` : ''}`;
  return link && casier
    ? h('a', { class: ['ctag', `ctag-${size}`], href: `#/casier/${casier.id}`, 'aria-label': label }, inner)
    : h('span', { class: ['ctag', `ctag-${size}`], 'aria-label': label, role: 'img' }, inner);
}

export function stockPill(part) {
  const status = stockStatus(part);
  const total = totalQty(part);
  const text = status === 'rupture' ? STATUS_LABEL.rupture : `${total} en stock`;
  return h('span', { class: ['pill', `pill-${status}`] }, text);
}

export function orderPill(part) {
  const st = reorderState(part);
  if (st === 'ordered') return h('span', { class: 'pill pill-ordered' }, 'Commandée');
  return null;
}

export function partRow(part, { extra, href } = {}) {
  const firstRef = splitRefs(part.refs)[0];
  const sub = [repo.sector(part.sectorId)?.name, firstRef].filter(Boolean).join(' – ');
  return h('a', { class: 'row', href: href || `#/piece/${part.id}` },
    thumb(part.photoIds?.[0], { size: 'md' }),
    h('div', { class: 'row-main' },
      h('span', { class: 'row-title' }, part.name),
      sub ? h('span', { class: 'row-sub' }, sub) : null,
      h('div', { class: 'row-tags' },
        (part.locations || []).map((l) => casierTag(l.casierId, l.qty)),
        stockPill(part),
        orderPill(part),
        extra || null
      )
    )
  );
}

export function topbar(title, { back, actions = [], sub } = {}) {
  const back_ = () => goBack(back === true ? '#/' : back);
  return h('header', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retour', onclick: back_ }, icon('back')) : null,
    h('div', { class: ['topbar-title', String(title).length > 16 && 'is-long'] },
      h('h1', null, title),
      sub ? h('p', { class: 'topbar-sub' }, sub) : null
    ),
    actions.length ? h('div', { class: 'topbar-actions' }, actions) : null
  );
}

export function section(title, children, { action, id } = {}) {
  return h('section', { class: 'section', id },
    title || action ? h('div', { class: 'section-head' }, title ? h('h2', null, title) : null, action || null) : null,
    children
  );
}

export function linkRow(href, iconName, title, sub, trailing) {
  return h('a', { class: 'link-row', href },
    iconName ? icon(iconName, 'link-row-icon') : null,
    h('span', { class: 'link-row-main' }, h('span', { class: 'link-row-title' }, title), sub ? h('span', { class: 'row-sub' }, sub) : null),
    trailing ?? null,
    icon('chevron', 'link-row-chevron')
  );
}

export function machineChips(ids) {
  return h('div', { class: 'chips' },
    ids.map((id) => repo.machine(id)).filter(Boolean).map((m) =>
      h('a', { class: 'chip', href: `#/machine/${m.id}` }, icon('machine'), m.name)
    )
  );
}
