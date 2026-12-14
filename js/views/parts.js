import { h, icon, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, partRow } from '../components.js';
import { textSearch } from '../core/search.js';
import { stockStatus, reorderState } from '../core/stock.js';
import { plural } from '../core/text.js';
import { setQuery } from '../router.js';
import { casierCode, compareCasiers, parseCode } from '../core/shelves.js';
import { casierOptions } from './shelves.js';

const indexCache = new Map();
const SANS_SECTEUR = 'aucun';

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
    secteur: query.secteur === SANS_SECTEUR || repo.sector(query.secteur) ? query.secteur : '',
    etat: query.etat || '',
    tri: query.tri || 'nom',
  };

  const list = h('div', { class: 'list', id: 'parts-list' });
  const count = h('p', { class: 'count-line', 'aria-live': 'polite' });
  const codeHint = h('div', { class: 'code-hint' });
  const results = h('div');

  const apply = () => {
    let parts = repo.parts();
    if (filters.casier) parts = parts.filter((p) => (p.locations || []).some((l) => l.casierId === filters.casier));
    if (filters.machine) parts = parts.filter((p) => (p.machineIds || []).includes(filters.machine));
    if (filters.secteur === SANS_SECTEUR) parts = parts.filter((p) => !repo.sector(p.sectorId));
    else if (filters.secteur) parts = parts.filter((p) => p.sectorId === filters.secteur);
    if (filters.etat === 'commande') parts = parts.filter((p) => reorderState(p) === 'ordered');
    else if (filters.etat) parts = parts.filter((p) => stockStatus(p) === filters.etat);
    // Un code de casier tapé dans la recherche (A305) liste ce qui y est rangé.
    const byCode = filters.q && parseCode(filters.q) ? repo.casierByCode(filters.q) : null;
    if (byCode) parts = parts.filter((p) => (p.locations || []).some((l) => l.casierId === byCode.id));
    else if (filters.q) parts = textSearch(parts, filters.q, repo.ctx(), indexCache);
    else if (filters.tri === 'casier') {
      const NONE = { shelf: '~' };
      const firstCasier = (p) => (p.locations || []).map((l) => repo.casier(l.casierId) || NONE).sort(compareCasiers)[0] || NONE;
      parts.sort((a, b) => compareCasiers(firstCasier(a), firstCasier(b)) || a.name.localeCompare(b.name, 'fr'));
    }
    codeHint.replaceChildren(...(byCode ? [h('a', { class: 'btn btn-sm', href: `#/casier/${byCode.id}` }, icon('grid'), `Ouvrir le casier ${casierCode(byCode)}`)] : []));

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
    placeholder: 'Nom, référence, machine, casier…',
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

  const select = (key, options, label, groups) => {
    const el = h('select', {
      'aria-label': label,
      class: filters[key] ? 'is-on' : '',
      onchange: () => {
        filters[key] = el.value;
        el.classList.toggle('is-on', !!el.value);
        apply();
      },
      value: filters[key],
    }, options.map((o) => h('option', { value: o.id }, o.label)), groups || null);
    return el;
  };

  const filterRow = h('div', { class: 'filter-row' },
    select('casier', [{ id: '', label: 'Tous les casiers' }], 'Casier', casierOptions()),
    select('etat', STATUS_FILTERS, 'État du stock'),
    repo.machines().length ? select('machine', [{ id: '', label: 'Toutes les machines' }, ...repo.machines().map((m) => ({ id: m.id, label: m.name }))], 'Machine') : null,
    repo.sectors().length
      ? select('secteur', [{ id: '', label: 'Tous les secteurs' }, ...repo.sectors().map((s) => ({ id: s.id, label: s.name })), { id: SANS_SECTEUR, label: 'Sans secteur' }], 'Secteur')
      : null,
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
    codeHint,
    results
  );
  apply();
  if (filters.q === '' && query.focus) requestAnimationFrame(() => input.focus());
  return view;
}
