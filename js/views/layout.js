// Disposition de l'armoire : taille de la grille, sens de numérotation, et
// déplacement d'un casier en deux touchers (le casier, puis sa vraie place).

import { h, stepper, chipGroup, toast } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section } from '../components.js';
import { arrange, byNumber, missingNumbers, numbersLabel, MAX_COLS, MAX_ROWS, ORDERS } from '../core/layout.js';
import { plural } from '../core/text.js';
import { goBack } from '../router.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || min));
const cellFont = (cols) => (cols <= 4 ? '1.45rem' : cols <= 6 ? '1.15rem' : cols <= 8 ? '0.95rem' : cols <= 10 ? '0.8rem' : '0.7rem');

export function layoutView() {
  const existing = repo.casiers();
  const saved = repo.layout();
  const st = { cols: saved.cols, rows: saved.rows, order: saved.order, fill: false, fillTouched: false };
  let cells = []; // une entrée par case, ligne par ligne : casier (ou casier à créer) ou null
  let out = []; // casiers sans place quand la grille est trop petite
  let selected = null; // { cell: index } ou { out: clé }

  const total = () => st.cols * st.rows;
  const missing = () => missingNumbers(existing, Math.max(0, total() - existing.length));
  const posOf = (i) => ({ col: (i % st.cols) + 1, row: Math.floor(i / st.cols) + 1 });

  /** Places à l'écran : clé → { col, row }. */
  const positions = () => {
    const m = new Map();
    cells.forEach((it, i) => it && m.set(it.key, posOf(i)));
    return m;
  };

  /** Vrai tant que personne n'a déplacé de casier : ils suivent l'ordre des numéros. */
  const inNumberOrder = () => {
    const auto = arrange([...cells.filter(Boolean), ...out].map((it) => ({ ...it, pos: null })), st).grid.flat();
    return auto.every((it, i) => (it?.key ?? null) === (cells[i]?.key ?? null));
  };

  /* from : 'saved' (places enregistrées), 'auto' (par numéro) ou Map clé → place (places à l'écran) */
  const place = (from) => {
    const list = existing.map((c) => ({ key: c.id, number: c.number, casier: c, isNew: false }));
    if (st.fill) for (const n of missing()) list.push({ key: `nouveau-${n}`, number: n, casier: { number: n }, isNew: true });
    const posFor = (it) => (from === 'auto' ? null : from === 'saved' ? it.casier.pos : from.get(it.key));
    const { grid, unplaced } = arrange(list.map((it) => ({ ...it, id: it.key, pos: posFor(it) })), st);
    cells = grid.flat();
    out = unplaced;
    selected = null;
  };

  /* Agrandir ou réduire : les casiers déplacés à la main gardent leur place ;
     sinon tout reste rangé dans l'ordre des numéros. */
  const resize = (key, n) => {
    const before = inNumberOrder() ? 'auto' : positions();
    st[key] = n;
    if (!st.fillTouched) st.fill = total() > existing.length;
    place(before);
    draw();
  };

  /* Les boutons − / + appliquent tout de suite ; une valeur tapée au clavier, à la validation. */
  const sizeStepper = (key, max, label) => {
    const s = stepper(st[key], { min: 1, max, label });
    const input = s.querySelector('input');
    const apply = () => {
      const n = clamp(input.value, 1, max);
      input.value = n;
      if (n !== st[key]) resize(key, n);
    };
    s.querySelectorAll('.stepper-btn').forEach((b) => b.addEventListener('click', apply));
    input.addEventListener('change', apply);
    return s;
  };

  const orderChips = chipGroup(
    ORDERS.map((o) => ({ id: o.id, label: o.label })),
    st.order,
    (v) => {
      st.order = v;
      place('auto');
      draw();
    },
    { allowNone: false, label: 'Sens des numéros' }
  );
  const orderHint = h('p', { class: 'hint' });

  const fillInput = h('input', {
    type: 'checkbox', id: 'f-fill',
    onchange: () => {
      const before = positions();
      st.fill = fillInput.checked;
      st.fillTouched = true;
      place(before);
      draw();
    },
  });
  const fillText = h('span');
  const fillRow = h('label', { class: 'check-row', for: 'f-fill' }, fillText, fillInput);

  const summary = h('p', { class: 'count-line' });
  const gridEl = h('div', { class: 'layout-grid' });
  const status = h('p', { class: 'hint', 'aria-live': 'polite' });
  const outBox = h('div');

  const selectedItem = () => (!selected ? null : 'cell' in selected ? cells[selected.cell] : out.find((it) => it.key === selected.out));

  const tapCell = (i) => {
    if (!selected) {
      if (cells[i]) selected = { cell: i };
    } else if ('cell' in selected) {
      if (selected.cell !== i) [cells[selected.cell], cells[i]] = [cells[i], cells[selected.cell]];
      selected = null;
    } else {
      const k = out.findIndex((it) => it.key === selected.out);
      const [it] = out.splice(k, 1);
      if (cells[i]) out.push(cells[i]);
      out.sort(byNumber);
      cells[i] = it;
      selected = null;
    }
    draw();
  };

  const tapOut = (key) => {
    selected = selected?.out === key ? null : { out: key };
    draw();
  };

  function draw() {
    const n = missing();
    fillRow.hidden = !n.length;
    fillInput.checked = st.fill && n.length > 0;
    fillText.replaceChildren(
      h('strong', null, n.length > 1 ? `Créer les ${n.length} casiers manquants` : 'Créer le casier manquant'),
      h('br'),
      h('span', { class: 'hint' }, `${numbersLabel(n)}, pour remplir ${n.length > 1 ? 'les cases vides' : 'la case vide'}.`)
    );

    orderHint.textContent = st.order === 'col'
      ? `Ex. : 1 à ${st.rows} dans la 1re colonne de haut en bas, ${st.rows + 1} à ${st.rows * 2} dans la 2e…`
      : `Ex. : 1 à ${st.cols} sur la 1re ligne de gauche à droite, ${st.cols + 1} à ${st.cols * 2} sur la 2e…`;

    const news = cells.filter((it) => it?.isNew).length;
    const holes = cells.filter((it) => !it).length;
    const placed = cells.filter((it) => it && !it.isNew).length;
    summary.textContent = [
      `${st.cols} × ${st.rows} = ${plural(total(), 'case', 'cases')}`,
      plural(placed, 'casier', 'casiers') + (news ? ` + ${news} à créer` : ''),
      holes ? plural(holes, 'case vide', 'cases vides') : null,
    ].filter(Boolean).join(' · ');

    gridEl.style.gridTemplateColumns = `repeat(${st.cols}, minmax(0, 1fr))`;
    gridEl.style.fontSize = cellFont(st.cols);
    gridEl.classList.toggle('is-square', st.cols > 8);
    gridEl.replaceChildren(...cells.map((it, i) => {
      const { col, row } = posOf(i);
      const on = selected != null && 'cell' in selected && selected.cell === i;
      return h('button', {
        type: 'button',
        class: ['layout-cell', !it && 'is-hole', it?.isNew && 'is-new', on && 'is-selected'],
        'aria-label': `Colonne ${col}, ligne ${row} : ${it ? `casier ${it.number}${it.isNew ? ', à créer' : ''}` : 'case vide'}`,
        'aria-pressed': String(on),
        onclick: () => tapCell(i),
      }, it ? String(it.number) : '');
    }));

    const sel = selectedItem();
    status.textContent = sel
      ? `Casier ${sel.number} choisi : touchez la case où il se trouve vraiment.`
      : 'Pour déplacer un casier : touchez-le, puis touchez sa vraie place. S’il y a déjà un casier, les deux échangent.';

    outBox.replaceChildren(...(out.length
      ? [section(`Hors de l’armoire (${out.length})`, [
          h('div', { class: 'layout-out' }, out.map((it) => {
            const on = selected?.out === it.key;
            return h('button', {
              type: 'button', class: ['layout-cell', 'is-out', on && 'is-selected'], 'aria-pressed': String(on),
              'aria-label': `Casier ${it.number}, hors de l’armoire`, onclick: () => tapOut(it.key),
            }, String(it.number));
          })),
          h('p', { class: 'hint', style: { marginTop: '8px' } }, 'La grille est trop petite pour ces casiers : ajoutez des lignes ou des colonnes, ou touchez-en un puis une case pour échanger.'),
        ])]
      : []));
  }

  async function save() {
    const placements = [];
    cells.forEach((it, i) => it && placements.push({ casier: it.isNew ? { number: it.number } : it.casier, pos: posOf(i) }));
    for (const it of out) if (!it.isNew) placements.push({ casier: it.casier, pos: null });
    const created = placements.filter((p) => !p.casier.id).length;
    await repo.saveLayout({ cols: st.cols, rows: st.rows, order: st.order }, placements);
    toast(created ? `Disposition enregistrée : ${plural(created, 'casier créé', 'casiers créés')}` : 'Disposition enregistrée');
    goBack('#/casiers');
  }

  place('saved');
  draw();

  return h('div', null,
    topbar('Disposition', { back: '#/casiers', sub: 'Vue de face : colonne 1 à gauche, ligne 1 en haut.' }),
    section('Taille de l’armoire', h('div', { class: 'layout-size' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colonnes'), sizeStepper('cols', MAX_COLS, 'Nombre de colonnes')),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Lignes'), sizeStepper('rows', MAX_ROWS, 'Nombre de lignes'))
    )),
    fillRow,
    section('Sens des numéros', [orderChips, orderHint]),
    section('Votre armoire', [
      summary,
      gridEl,
      status,
      h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { place('auto'); draw(); } }, 'Remettre dans l’ordre des numéros'),
    ]),
    outBox,
    h('div', { class: 'form-footer', style: { marginTop: '16px' } },
      h('button', { class: 'btn', type: 'button', onclick: () => goBack('#/casiers') }, 'Annuler'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: save }, 'Enregistrer')
    )
  );
}
