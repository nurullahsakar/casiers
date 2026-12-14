// Étiquettes à imprimer, sur une planche A4 à découper :
// - casiers : le code (A305) en gros, et le contenu noté sur le casier ;
// - étagère et niveaux : la lettre de l'étagère, une bande par niveau ;
// - emplacements des pièces : nom, référence et casier, pour la boîte ou le sachet.
// L'impression passe par le navigateur (imprimante ou PDF), sans service extérieur.

import { h, icon, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar } from '../components.js';
import { plural, splitRefs } from '../core/text.js';
import { casierCode, compareCasiers, pad2 } from '../core/shelves.js';
import { setQuery, rerender } from '../router.js';

const KINDS = [
  { id: 'casiers', label: 'Casiers' },
  { id: 'niveaux', label: 'Étagère et niveaux' },
  { id: 'emplacements', label: 'Emplacements des pièces' },
];
const ALL = 'toutes';
const NONE = 'aucun';
/** Largeur utile d'une feuille A4 avec 8 mm de marge, en pixels CSS. */
const SHEET_PX = (194 * 96) / 25.4;

export function labelsView(_params, query) {
  const { list } = repo.shelves();
  const piece = query.piece ? repo.part(query.piece) : null;
  const casier = !piece && query.casier ? repo.casier(query.casier) : null;
  const letter = piece || casier
    ? null
    : query.etagere === ALL || list.some((s) => s.letter === query.etagere) ? query.etagere : list[0]?.letter;
  if (!piece && !casier && !letter) {
    return h('div', null,
      topbar('Étiquettes', { back: true }),
      emptyState('Aucune étagère', 'Créez d’abord une étagère pour imprimer ses étiquettes.',
        h('a', { class: 'btn btn-primary', href: '#/etageres' }, 'Régler les étagères')));
  }

  const casiers = piece
    ? (piece.locations || []).map((l) => repo.casier(l.casierId)).filter(Boolean).sort(compareCasiers)
    : casier ? [casier] : letter === ALL ? repo.casiers() : repo.casiersOf(letter);
  const letters = piece || casier ? [] : letter === ALL ? list.map((s) => s.letter) : [letter];

  const offered = piece || casier ? KINDS.filter((k) => k.id !== 'niveaux') : KINDS;
  const defaults = piece ? ['emplacements'] : casier ? ['casiers', 'emplacements'] : ['casiers', 'niveaux'];
  const kinds = new Set(
    (query.quoi != null ? query.quoi.split(',') : defaults).filter((k) => offered.some((x) => x.id === k))
  );

  /* ----- Étiquettes ----- */
  const groups = [];
  if (kinds.has('niveaux')) {
    const shelves = letters.map((l) => repo.shelf(l)).filter(Boolean);
    if (shelves.length) {
      groups.push({ title: 'Étagères', items: shelves.map((s) => shelfLabel(s.letter, s.label)) });
      groups.push({ title: 'Niveaux', items: shelves.flatMap((s) => s.levels.map((count, i) => levelLabel(s.letter, i + 1, count, s.levelLabels?.[i]))) });
    }
  }
  if (kinds.has('casiers') && casiers.length) {
    groups.push({ title: 'Casiers', items: casiers.map(casierLabel) });
  }
  if (kinds.has('emplacements')) {
    const inScope = new Map(casiers.map((c, i) => [c.id, i]));
    const spots = [];
    for (const p of piece ? [piece] : repo.parts()) {
      for (const loc of p.locations || []) {
        if (inScope.has(loc.casierId)) spots.push({ part: p, casier: repo.casier(loc.casierId), spot: loc.spot, order: inScope.get(loc.casierId) });
      }
    }
    spots.sort((a, b) => a.order - b.order || a.part.name.localeCompare(b.part.name, 'fr'));
    if (spots.length) groups.push({ title: 'Emplacements des pièces', items: spots.map(spotLabel) });
  }
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  /* ----- Réglages ----- */
  const toggle = (id) => {
    const next = new Set(kinds);
    next.has(id) ? next.delete(id) : next.add(id);
    setQuery({ quoi: [...next].join(',') || NONE });
    rerender();
  };
  const scopeChips = letter
    ? h('div', { class: 'field' },
        h('p', { class: 'field-label', id: 'lbl-scope' }, 'Étagère'),
        h('div', { class: 'chips', role: 'group', 'aria-labelledby': 'lbl-scope' },
          [...list.map((s) => s.letter), ...(list.length > 1 ? [ALL] : [])].map((l) =>
            h('button', {
              type: 'button', class: ['chip', l === letter && 'is-on'], 'aria-pressed': String(l === letter),
              onclick: () => { setQuery({ etagere: l }); rerender(); },
            }, l === ALL ? 'Toutes' : l))))
    : h('p', { class: 'lead' },
        piece ? `Pièce « ${piece.name} »` : `Casier ${casierCode(casier)}${casier.label ? ` (${casier.label})` : ''}`,
        ' · ', h('a', { href: '#/etiquettes' }, 'autres étiquettes'));
  const kindChips = h('div', { class: 'field' },
    h('p', { class: 'field-label', id: 'lbl-kinds' }, 'À imprimer'),
    h('div', { class: 'chips', role: 'group', 'aria-labelledby': 'lbl-kinds' },
      offered.map((k) => {
        const on = kinds.has(k.id);
        return h('button', { type: 'button', class: ['chip', on && 'is-on'], 'aria-pressed': String(on), onclick: () => toggle(k.id) },
          on ? icon('check') : null, k.label);
      })));

  const sheetEl = h('div', { class: 'label-sheet' },
    groups.map((g) => h('div', { class: 'label-group', 'aria-label': g.title }, g.items)));
  const preview = h('div', { class: 'label-preview' }, sheetEl);
  // Aperçu à l'échelle de l'écran ; l'impression remet la taille réelle.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => {
      if (!preview.isConnected) return ro.disconnect();
      const zoom = String(Math.min(1, preview.clientWidth / SHEET_PX));
      if (sheetEl.style.zoom !== zoom) sheetEl.style.zoom = zoom;
    });
    ro.observe(preview);
  }

  const pages = estimatePages(groups);
  return h('div', { class: 'labels-page' },
    topbar('Étiquettes', { back: true, sub: 'Planche A4 à imprimer et découper' }),
    h('div', { class: 'no-print stack' },
      scopeChips,
      kindChips,
      h('div', { class: 'labels-bar' },
        h('p', { class: 'grow' }, total ? h('strong', null, plural(total, 'étiquette', 'étiquettes')) : 'Aucune étiquette',
          total ? ` · environ ${plural(pages, 'page', 'pages')} A4` : ''),
        h('button', { class: 'btn btn-primary', type: 'button', disabled: !total, onclick: () => window.print() }, icon('print'), 'Imprimer')
      ),
      h('p', { class: 'hint' }, 'Imprimez à 100 % (taille réelle), puis découpez le long des pointillés. Sur papier adhésif, ou glissées dans les porte-étiquettes. Le bouton Imprimer permet aussi d’enregistrer un PDF.')
    ),
    total
      ? preview
      : emptyState('Rien à imprimer', !kinds.size
          ? 'Choisissez au moins un type d’étiquette.'
          : piece ? 'Cette pièce n’a pas encore d’emplacement.'
          : kinds.has('emplacements') && kinds.size === 1 ? 'Aucune pièce n’est rangée ici pour l’instant.'
          : 'Aucun casier dans cette sélection.', null)
  );
}

function casierLabel(c) {
  return h('div', { class: 'lbl lbl-casier' },
    h('span', { class: 'lbl-code' }, casierCode(c)),
    c.label ? h('span', { class: 'lbl-sub' }, c.label) : null);
}

function shelfLabel(letter, desc) {
  return h('div', { class: 'lbl lbl-shelf' },
    h('span', { class: 'lbl-kicker' }, 'Étagère'),
    h('span', { class: 'lbl-letter' }, letter),
    desc ? h('span', { class: 'lbl-shelf-desc' }, desc) : null);
}

function levelLabel(letter, n, count, desc) {
  const range = count > 1 ? `${letter}${n}01 à ${letter}${n}${pad2(count)}` : `${letter}${n}01`;
  return h('div', { class: 'lbl lbl-level' },
    h('span', { class: 'lbl-n' }, String(n)),
    h('span', { class: 'lbl-level-text' },
      h('strong', null, desc ? `Niveau ${n} · ${desc}` : `Niveau ${n}`),
      h('span', null, range)));
}

function spotLabel({ part, casier, spot }) {
  const refs = splitRefs(part.refs).slice(0, 2).join(' · ');
  const extra = [spot, repo.sector(part.sectorId)?.name].filter(Boolean).join(' · ');
  return h('div', { class: 'lbl lbl-spot' },
    h('span', { class: 'lbl-name' }, part.name),
    refs ? h('span', { class: 'lbl-ref' }, refs) : null,
    h('span', { class: 'lbl-foot' },
      h('span', { class: 'lbl-extra' }, extra),
      h('span', { class: 'lbl-box' }, casierCode(casier))));
}

/** Nombre de pages A4 (hauteur utile 281 mm), groupe par groupe. */
function estimatePages(groups) {
  const SIZE = { 'lbl-casier': [4, 22], 'lbl-shelf': [3, 64], 'lbl-level': [2, 14], 'lbl-spot': [3, 30] };
  let height = 0;
  for (const g of groups) {
    const counts = {};
    for (const el of g.items) {
      const kind = [...el.classList].find((c) => SIZE[c]);
      counts[kind] = (counts[kind] || 0) + 1;
    }
    for (const [kind, n] of Object.entries(counts)) {
      const [perRow, h_] = SIZE[kind];
      height += Math.ceil(n / perRow) * h_;
    }
  }
  return Math.max(1, Math.ceil(height / 281));
}
