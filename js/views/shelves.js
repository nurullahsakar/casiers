// Dessins des étagères, vues de face : niveaux numérotés sur le côté, casiers
// avec leur code. Sert à parcourir les casiers, à retrouver une pièce et à
// choisir où la ranger.

import { h, icon, sheet, field } from '../ui.js';
import { repo } from '../repo.js';
import { casierCode, casierLabel, levelsTopDown, pad2, whereLines, MAX_LABEL } from '../core/shelves.js';
import { stockStatus } from '../core/stock.js';
import { plural } from '../core/text.js';

/** Occupation de chaque casier (références, pièces, alertes), calculée une fois par écran. */
export function occupancy() {
  const map = new Map();
  for (const p of repo.parts()) {
    const status = p.obsolete ? 'ok' : stockStatus(p);
    for (const l of p.locations || []) {
      const o = map.get(l.casierId) || { refs: 0, pieces: 0, alerts: 0, ruptures: 0 };
      o.refs++;
      o.pieces += Number(l.qty) || 0;
      if (status !== 'ok') o.alerts++;
      if (status === 'rupture') o.ruptures++;
      map.set(l.casierId, o);
    }
  }
  return map;
}

const shelfSummary = (letter, occ) => {
  const shelf = repo.shelf(letter);
  const casiers = repo.casiersOf(letter);
  const used = casiers.filter((c) => occ.has(c.id)).length;
  return `${plural(shelf.levels.length, 'niveau', 'niveaux')}, ${plural(casiers.length, 'casier', 'casiers')}, ${used} occupé${used > 1 ? 's' : ''}`;
};

/** « Étagère A » suivi de son descriptif, en plus discret. */
export function shelfTitle(letter) {
  const label = repo.shelf(letter)?.label;
  return [`Étagère ${letter}`, label ? h('span', { class: 'code-desc' }, ` · ${label}`) : null];
}

/** Texte simple : « Étagère A · Électricité ». */
export const shelfName = (letter) => `Étagère ${letter}${repo.shelf(letter)?.label ? ' · ' + repo.shelf(letter).label : ''}`;

/**
 * Petits descriptifs écrits à côté des codes : l'étagère et chacun de ses niveaux.
 * Les codes ne changent pas. Résout vrai si quelque chose a été enregistré.
 */
export function nameShelf(letter) {
  const shelf = repo.shelf(letter);
  if (!shelf) return Promise.resolve(false);
  const { numbering } = repo.shelves();
  const input = (value, placeholder, label) =>
    h('input', { type: 'text', value: value || '', placeholder, maxlength: MAX_LABEL, autocomplete: 'off', 'aria-label': label });
  const shelfInput = input(shelf.label, 'Ex. : Électricité, Atelier bois…', `Descriptif de l’étagère ${letter}`);
  const levelInputs = new Map(levelsTopDown(shelf, numbering).map((n) => [n, input(shelf.levelLabels?.[n - 1], 'Ex. : Roulements', `Descriptif du niveau ${n}`)]));
  return sheet(`Nommer l’étagère ${letter}`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        await repo.setShelfLabels(letter, {
          label: shelfInput.value,
          levelLabels: shelf.levels.map((_, i) => levelInputs.get(i + 1).value),
        });
        close(true);
      },
    },
      h('p', { class: 'hint' }, 'Un petit descriptif écrit à côté du code, pour s’y retrouver. Les codes ne changent pas. Laissez vide ce qui n’en a pas besoin.'),
      field(`Étagère ${letter}`, shelfInput),
      h('div', { class: 'name-levels' },
        [...levelInputs].map(([n, el]) => h('label', { class: 'name-level' }, h('span', { class: 'name-level-n' }, String(n)), el))),
      h('p', { class: 'hint' }, `Niveaux dans l’ordre où on les voit, niveau 1 ${numbering === 'bottom' ? 'en bas' : 'en haut'}. Le descriptif de chaque casier se note sur sa page (crayon).`),
      h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Enregistrer'))
  );
}

/** Lecture du code, sous l'étagère : « A305 = étagère A, niveau 3, casier 05 ». */
export function codeLegend(letter) {
  const { numbering } = repo.shelves();
  const shelf = repo.shelf(letter);
  const level = Math.min(3, shelf?.levels.length || 1);
  const slot = Math.min(5, shelf?.levels[level - 1] || 1);
  return h('p', { class: 'shelf-legend' },
    h('span', { class: 'shelf-legend-code' }, `${letter}${level}${pad2(slot)}`),
    ` = étagère ${letter}, niveau ${level}, casier ${pad2(slot)}. Niveau 1 ${numbering === 'bottom' ? 'en bas' : 'en haut'}, casiers numérotés depuis la gauche.`
  );
}

/**
 * Une étagère vue de face.
 * size : 'full' (code et contenu), 'compact' (repère : seuls les casiers en évidence portent leur code)
 * highlight : Set d'ids mis en évidence ; selected : id entouré (choix en cours)
 * onPick(casier) : les casiers deviennent des boutons ; sinon des liens vers leur page
 * marks : Map id → petite pastille (ex. quantité de la pièce déjà rangée là)
 */
export function shelfFront(letter, { occ = occupancy(), size = 'full', highlight, selected, onPick, marks } = {}) {
  const shelf = repo.shelf(letter);
  if (!shelf) return null;
  const { numbering } = repo.shelves();
  const byPos = new Map(repo.casiersOf(letter).map((c) => [`${c.level}.${c.slot}`, c]));
  const levels = levelsTopDown(shelf, numbering);
  return h('div', { class: ['shelf', `is-${size}`], role: 'group', 'aria-label': `Étagère ${letter}, vue de face` },
    levels.flatMap((level, i) => {
      const n = shelf.levels[level - 1];
      const fit = n <= 4 ? 'is-roomy' : n <= 6 ? 'is-dense' : 'is-tight';
      const bins = Array.from({ length: n }, (_, k) => {
        const c = byPos.get(`${level}.${k + 1}`);
        return c ? bin(c, { o: occ.get(c.id), fit, size, hit: highlight?.has(c.id), selected: selected === c.id, onPick, mark: marks?.get(c.id) })
          : h('span', { class: 'bin is-missing', 'aria-hidden': 'true' });
      });
      const levelLabel = size === 'full' ? shelf.levelLabels?.[level - 1] : '';
      return [
        h('span', { class: 'shelf-lvl', 'aria-hidden': 'true' }, String(level)),
        h('div', {
          class: ['shelf-row', fit, i === 0 && 'is-first', i === levels.length - 1 && 'is-last'],
          style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` },
          'aria-label': levelLabel ? `Niveau ${level} : ${levelLabel}` : null,
        }, levelLabel ? h('span', { class: 'lvl-desc', style: { gridColumn: '1 / -1' } }, levelLabel) : null, bins),
      ];
    })
  );
}

function bin(c, { o, fit, size, hit, selected, onPick, mark }) {
  const code = casierCode(c);
  const full = size === 'full';
  const showCode = full ? fit !== 'is-tight' : hit;
  const content = [
    h('span', { class: 'bin-code' }, showCode ? code : full ? pad2(c.slot) : ''),
    full && fit !== 'is-tight' && c.label ? h('span', { class: 'bin-desc' }, c.label) : null,
    full && fit !== 'is-tight' ? h('span', { class: 'bin-meta' }, o ? plural(o.refs, 'réf.', 'réf.') : 'vide') : null,
    o?.alerts && full ? h('span', { class: ['bin-flag', o.ruptures && 'is-red'], 'aria-hidden': 'true' }) : null,
    mark != null ? h('span', { class: 'bin-mark' }, mark) : null,
  ];
  const label = `Casier ${code}${c.label ? ' (' + c.label + ')' : ''} : ${o ? plural(o.refs, 'référence', 'références') : 'vide'}${o?.alerts ? `, ${o.alerts} en alerte` : ''}`;
  const cls = ['bin', o ? 'is-full' : 'is-empty', hit && 'is-hit', selected && 'is-selected'];
  return onPick
    ? h('button', { type: 'button', class: cls, 'aria-label': label, 'aria-pressed': String(!!selected), onclick: () => onPick(c) }, content)
    : h('a', { class: cls, href: `#/casier/${c.id}`, 'aria-label': label, title: c.label || null }, content);
}

/**
 * Toutes les étagères en miniature, côte à côte, comme dans l'atelier.
 * onSelect(lettre) ou href(lettre) ; hits : Set d'ids à signaler dans les miniatures.
 */
export function shelfStrip({ selected, occ = occupancy(), onSelect, href, hits, addHref } = {}) {
  const { list, numbering } = repo.shelves();
  return h('div', { class: 'shelf-strip' },
    list.map((s) => {
      const byPos = new Map(repo.casiersOf(s.letter).map((c) => [`${c.level}.${c.slot}`, c]));
      const body = h('span', { class: 'mini-body', 'aria-hidden': 'true' },
        levelsTopDown(s, numbering).map((level) =>
          h('span', { class: 'mini-row' }, Array.from({ length: s.levels[level - 1] }, (_, k) => {
            const c = byPos.get(`${level}.${k + 1}`);
            const o = c && occ.get(c.id);
            return h('span', { class: ['mini-cell', o && 'is-full', o?.alerts && 'is-alert', c && hits?.has(c.id) && 'is-hit'] });
          }))
        )
      );
      const on = s.letter === selected;
      const props = { class: ['shelf-mini', on && 'is-on'], 'aria-label': `${shelfName(s.letter)} : ${shelfSummary(s.letter, occ)}`, title: s.label || null };
      const inner = [body, h('span', { class: 'mini-letter' }, s.letter), s.label ? h('span', { class: 'mini-desc' }, s.label) : null];
      return onSelect
        ? h('button', { ...props, type: 'button', 'aria-pressed': String(on), onclick: () => onSelect(s.letter) }, inner)
        : h('a', { ...props, href: href(s.letter), 'aria-current': on ? 'true' : null }, inner);
    }),
    addHref ? h('a', { class: 'shelf-mini is-add', href: addHref, 'aria-label': 'Ajouter ou régler les étagères' }, icon('plus')) : null
  );
}

export { shelfSummary };

/** Plaque du casier : A | 3 | 05, avec ce que chaque partie veut dire. */
export function codePlate(c) {
  const seg = (value, caption) => h('span', { class: 'code-seg' }, h('b', null, value), h('small', null, caption));
  return h('div', { class: 'code-plate', role: 'img', 'aria-label': `Casier ${casierCode(c)} : étagère ${c.shelf}, niveau ${c.level}, casier ${pad2(c.slot)}` },
    seg(c.shelf, 'étagère'), seg(String(c.level), 'niveau'), seg(pad2(c.slot), 'casier'));
}

/** « Où est-ce ? » : pour chaque étagère concernée, l'étagère en petit et les casiers en évidence. */
export function locator(casierIds, { occ = occupancy() } = {}) {
  const casiers = [...new Set(casierIds)].map((id) => repo.casier(id)).filter((c) => c?.shelf);
  if (!casiers.length) return null;
  const { numbering } = repo.shelves();
  const letters = [...new Set(casiers.map((c) => c.shelf))].sort();
  return h('div', { class: 'locator' }, letters.map((letter) => {
    const mine = casiers.filter((c) => c.shelf === letter);
    return h('div', { class: 'locator-item' },
      h('div', { class: 'locator-text' },
        h('strong', null, shelfTitle(letter)),
        mine.map((c) => {
          const w = whereLines(c, numbering);
          return h('p', null, h('a', { class: 'locator-code', href: `#/casier/${c.id}` }, casierCode(c)), ` ${w.level}, ${w.slot}.`);
        })
      ),
      shelfFront(letter, { occ, size: 'compact', highlight: new Set(mine.map((c) => c.id)) })
    );
  }));
}

/** Ouvre les étagères pour choisir un casier d'un toucher. Renvoie l'id choisi (ou undefined). */
export function pickCasier(current, { title = 'Choisir le casier', marks } = {}) {
  return sheet(title, (close) => {
    let letter = repo.casier(current)?.shelf || repo.shelves().list[0]?.letter;
    const occ = occupancy();
    const host = h('div', { class: 'stack' });
    const draw = () => host.replaceChildren(...[
      repo.shelves().list.length > 1 ? shelfStrip({ selected: letter, occ, onSelect: (l) => { letter = l; draw(); }, hits: marks ? new Set(marks.keys()) : null }) : null,
      shelfFront(letter, { occ, onPick: (c) => close(c.id), selected: current, marks }),
      codeLegend(letter),
    ].filter(Boolean));
    draw();
    return host;
  }, { wide: true });
}

/**
 * Champ « casier » : affiche le code choisi, ouvre l'étagère au toucher.
 * button.value = id du casier choisi (comme un <select>).
 */
export function casierPicker(value, onChange, { title, marks } = {}) {
  const btn = h('button', { type: 'button', class: 'picker-btn' });
  const draw = () => {
    const c = repo.casier(btn.value);
    btn.replaceChildren(
      h('span', { class: 'ctag ctag-sm' }, h('span', { class: 'ctag-num' }, c ? casierCode(c) : '?')),
      h('span', { class: 'picker-text' }, c ? c.label || 'Toucher pour changer' : 'Choisir'),
      icon('chevron')
    );
    btn.setAttribute('aria-label', c ? `Casier ${casierLabel(c)}, toucher pour changer` : 'Choisir le casier');
  };
  btn.value = value || '';
  btn.addEventListener('click', async () => {
    const id = await pickCasier(btn.value, { title, marks });
    if (!id || id === btn.value) return;
    btn.value = id;
    draw();
    onChange?.(id);
  });
  draw();
  return btn;
}

/** Liste déroulante classée par étagère (filtres, petits choix). */
export function casierOptions(casiers = repo.casiers(), extra = () => '') {
  const groups = new Map();
  for (const c of casiers) {
    if (!groups.has(c.shelf)) groups.set(c.shelf, []);
    groups.get(c.shelf).push(c);
  }
  return [...groups.entries()].map(([letter, list]) =>
    h('optgroup', { label: shelfName(letter) }, list.map((c) => h('option', { value: c.id }, casierLabel(c) + extra(c))))
  );
}
