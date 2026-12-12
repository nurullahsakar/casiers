import { h, icon, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, partRow } from '../components.js';
import { textSearch } from '../core/search.js';
import { stockStatus, reorderState } from '../core/stock.js';
import { plural } from '../core/text.js';
import { setQuery } from '../router.js';

const indexCache = new Map();

const STATUS_FILTERS = [
  { id: '', label: 'Tous les états' },
  { id: 'ok', label: 'En stock' },
  { id: 'bas', label: 'Stock bas' },
  { id: 'rupture', label: 'Rupture' },
  { id: 'commande', label: 'Commandée' },
];

export function partsView(_params, query) {
  const filters = {
    q: query.q || '',
    casier: query.casier || '',
    machine: query.machine || '',
    type: query.type || '',
    etat: query.etat || '',
    tri: query.tri || 'nom',
  };

  const list = h('div', { class: 'list', id: 'parts-list' });
  const count = h('p', { class: 'count-line', 'aria-live': 'polite' });
  const results = h('div');

  const apply = () => {
    let parts = repo.parts();
    if (filters.casier) parts = parts.filter((p) => (p.locations || []).some((l) => l.casierId === filters.casier));
    if (filters.machine) parts = parts.filter((p) => (p.machineIds || []).includes(filters.machine));
    if (filters.type) parts = parts.filter((p) => p.category === filters.type);
    if (filters.etat === 'commande') parts = parts.filter((p) => reorderState(p) === 'ordered');
    else if (filters.etat) parts = parts.filter((p) => stockStatus(p) === filters.etat);
    if (filters.q) parts = textSearch(parts, filters.q, repo.ctx(), indexCache);
    else if (filters.tri === 'casier') {
      const firstCasier = (p) => Math.min(...(p.locations || []).map((l) => Number(repo.casier(l.casierId)?.number ?? 999)), 999);
      parts.sort((a, b) => firstCasier(a) - firstCasier(b) || a.name.localeCompare(b.name, 'fr'));
    }

    const total = repo.parts().length;
    count.textContent = parts.length === total ? plural(total, 'pièce', 'pièces') : `${parts.length} sur ${total}`;
    if (!total) {
      results.replaceChildren(
        emptyState('Aucune pièce enregistrée', 'Ajoutez la première pièce, ou importez un tableur depuis « Plus ».',
          h('a', { class: 'btn btn-primary', href: '#/piece/nouvelle' }, icon('plus'), 'Ajouter une pièce'))
      );
    } else if (!parts.length) {
      results.replaceChildren(
        emptyState('Rien ne correspond', filters.q
          ? 'Essayez un morceau de la référence, ou passez par l’assistant : il tolère les références usées et les mesures approximatives.'
          : 'Retirez un filtre pour élargir la recherche.',
          h('a', { class: 'btn', href: '#/identifier' }, icon('identify'), 'Ouvrir l’assistant')
        )
      );
    } else {
      list.replaceChildren(...parts.slice(0, 300).map((p) => partRow(p)));
      results.replaceChildren(list);
    }
    setQuery(filters.tri === 'nom' ? { ...filters, tri: '' } : filters);
  };

  let timer;
  const input = h('input', {
    type: 'search',
    value: filters.q,
    placeholder: 'Nom, référence, machine…',
    'aria-label': 'Rechercher une pièce',
    enterkeyhint: 'search',
    autocomplete: 'off',
    oninput: () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        filters.q = input.value.trim();
        apply();
      }, 120);
    },
  });

  const select = (key, options, label) => {
    const el = h('select', {
      'aria-label': label,
      class: filters[key] ? 'is-on' : '',
      onchange: () => {
        filters[key] = el.value;
        el.classList.toggle('is-on', !!el.value);
        apply();
      },
      value: filters[key],
    }, options.map((o) => h('option', { value: o.id }, o.label)));
    return el;
  };

  const filterRow = h('div', { class: 'filter-row' },
    select('casier', [{ id: '', label: 'Tous les casiers' }, ...repo.casiers().map((c) => ({ id: c.id, label: `Casier ${c.number}${c.label ? ' – ' + c.label : ''}` }))], 'Casier'),
    select('etat', STATUS_FILTERS, 'État du stock'),
    repo.machines().length ? select('machine', [{ id: '', label: 'Toutes les machines' }, ...repo.machines().map((m) => ({ id: m.id, label: m.name }))], 'Machine') : null,
    repo.categories().length ? select('type', [{ id: '', label: 'Tous les types' }, ...repo.categories().map((c) => ({ id: c, label: c }))], 'Type de pièce') : null,
    select('tri', [{ id: 'nom', label: 'Tri : nom' }, { id: 'casier', label: 'Tri : casier' }], 'Tri')
  );

  const view = h('div', null,
    topbar('Pièces', {
      actions: [h('a', { class: 'icon-btn', href: '#/piece/nouvelle', 'aria-label': 'Ajouter une pièce' }, icon('plus'))],
    }),
    h('div', { class: 'filters' },
      h('label', { class: 'searchbar' }, icon('search'), input),
      filterRow
    ),
    count,
    results
  );
  apply();
  if (filters.q === '' && query.focus) requestAnimationFrame(() => input.focus());
  return view;
}
