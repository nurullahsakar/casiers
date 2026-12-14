// Réglage des étagères : lettres (automatiques), nombre de niveaux, casiers par
// niveau, et côté du niveau 1. Les codes des casiers en découlent.

import { h, icon, stepper, chipGroup, toast, confirmSheet } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section } from '../components.js';
import { casierCode, nextLetter, levelsTopDown, reshape, pad2, DEFAULT_LEVELS, MAX_LEVELS, MAX_SLOTS } from '../core/shelves.js';
import { plural } from '../core/text.js';
import { rerender, navigate, goBack } from '../router.js';
import { occupancy, shelfStrip, shelfSummary, codeLegend, shelfTitle, nameShelf } from './shelves.js';

const NUMBERINGS = [
  { id: 'top', label: 'Niveau 1 en haut' },
  { id: 'bottom', label: 'Niveau 1 en bas' },
];

/** Stepper dont les boutons − / + appliquent tout de suite, et la saisie au clavier à la validation. */
function liveStepper(value, { min, max, label }, apply) {
  const st = stepper(value, { min, max, label });
  const run = () => apply(Math.min(max, Math.max(min, Math.round(Number(st.input.value)) || min)));
  st.querySelectorAll('.stepper-btn').forEach((b) => b.addEventListener('click', run));
  st.input.addEventListener('change', run);
  return st;
}

const blockedText = (list) => {
  const codes = list.map(casierCode);
  return `${codes.slice(0, 8).join(', ')}${codes.length > 8 ? '…' : ''}`;
};

/** Liste des étagères, ajout, sens de numérotation des niveaux. */
export function shelvesView() {
  const { list, numbering } = repo.shelves();
  const occ = occupancy();
  const letter = nextLetter(list);

  const flip = chipGroup(NUMBERINGS, numbering, async (value) => {
    if (!value || value === numbering) return flip.set(numbering);
    const ok = await confirmSheet(value === 'bottom' ? 'Niveau 1 en bas ?' : 'Niveau 1 en haut ?',
      `Les casiers et leur contenu ne bougent pas : seuls les numéros de niveau s’inversent, donc les codes changent (par exemple le casier du haut à gauche d’une étagère de 5 niveaux passe de ${value === 'bottom' ? 'A101 à A501' : 'A501 à A101'}). Refaites les étiquettes déjà collées.`,
      { ok: 'Inverser les niveaux' });
    if (!ok) return flip.set(numbering);
    await repo.setNumbering(value);
    toast('Numérotation des niveaux inversée');
    rerender();
  }, { allowNone: false, label: 'Côté du niveau 1' });

  return h('div', null,
    topbar('Étagères', { back: '#/casiers', sub: 'Lettre, niveaux et casiers' }),
    h('div', { class: 'code-explain' },
      h('p', { class: 'lead' }, 'Chaque étagère porte une lettre, donnée dans l’ordre alphabétique. Elle a jusqu’à 10 niveaux, chacun divisé en casiers numérotés depuis la gauche.'),
      codeLegend(list[0]?.letter || 'A')
    ),
    shelfStrip({ occ, href: (l) => `#/etagere/${l}` }),
    h('div', { class: 'list', style: { marginTop: '12px' } }, list.map((s) =>
      h('a', { class: 'link-row', href: `#/etagere/${s.letter}` },
        h('span', { class: 'ctag ctag-sm', 'aria-hidden': 'true' }, h('span', { class: 'ctag-num' }, s.letter)),
        h('span', { class: 'link-row-main' },
          h('span', { class: 'link-row-title' }, shelfTitle(s.letter)),
          h('span', { class: 'row-sub' }, shelfSummary(s.letter, occ))
        ),
        icon('chevron', 'link-row-chevron')
      )
    )),
    letter
      ? h('a', { class: 'btn btn-block', href: `#/etagere/${letter}?nouvelle=1`, style: { marginTop: '12px' } }, icon('plus'), `Ajouter l’étagère ${letter}`)
      : h('p', { class: 'hint' }, '26 étagères : toutes les lettres sont prises.'),
    section('Numérotation des niveaux', [
      flip,
      h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Choisissez comme vous comptez les niveaux devant l’étagère. Le même sens vaut pour toutes les étagères.'),
    ])
  );
}

/**
 * Forme d'une étagère : nombre de niveaux et casiers par niveau, avec l'aperçu de face.
 * ?nouvelle=1 sur la prochaine lettre libre : rien n'est créé avant « Enregistrer ».
 */
export function shelfEditView({ letter }, query = {}) {
  const { numbering, list } = repo.shelves();
  const isNew = !repo.shelf(letter) && !!query.nouvelle && letter === nextLetter(list);
  const shelf = repo.shelf(letter) || (isNew ? { letter, levels: [...(list[list.length - 1]?.levels || DEFAULT_LEVELS)] } : null);
  if (!shelf) return h('div', null, topbar('Étagère introuvable', { back: '#/etageres' }), h('a', { class: 'btn', href: '#/etageres' }, 'Voir les étagères'));
  const occ = occupancy();
  const isEmpty = (c) => !occ.has(c.id);
  const casiers = repo.casiersOf(letter);
  const byPos = new Map(casiers.map((c) => [`${c.level}.${c.slot}`, c]));
  let levels = [...shelf.levels];

  const preview = h('div');
  const summary = h('p', { class: 'count-line', 'aria-live': 'polite' });
  const warning = h('div');
  const perLevel = h('div', { class: 'list' });
  const saveBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Enregistrer');

  const levelStep = liveStepper(levels.length, { min: 1, max: MAX_LEVELS, label: 'Nombre de niveaux' }, (v) => setLevels(v));
  const uniform = () => (levels.every((n) => n === levels[0]) ? levels[0] : null);
  const slotStep = liveStepper(uniform() ?? Math.max(...levels), { min: 1, max: MAX_SLOTS, label: 'Casiers par niveau' }, (v) => {
    levels = levels.map(() => v);
    draw();
  });
  const slotHint = h('p', { class: 'hint' });

  const setLevels = (n) => {
    const count = Math.min(MAX_LEVELS, Math.max(1, n));
    const fill = uniform() ?? levels[levels.length - 1];
    levels = levels.slice(0, count);
    while (levels.length < count) levels.push(fill);
    draw();
  };

  /* Aperçu de face de la nouvelle forme : casiers existants, à créer, et ceux qui sortent. */
  const drawPreview = () => {
    const order = levelsTopDown({ levels }, numbering);
    preview.replaceChildren(h('div', { class: 'shelf is-full is-preview' },
      order.flatMap((level, i) => {
        const n = levels[level - 1];
        const fit = n <= 4 ? 'is-roomy' : n <= 6 ? 'is-dense' : 'is-tight';
        return [
          h('span', { class: 'shelf-lvl' }, String(level)),
          h('div', { class: ['shelf-row', fit, i === 0 && 'is-first', i === order.length - 1 && 'is-last'], style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } },
            Array.from({ length: n }, (_, k) => {
              const c = byPos.get(`${level}.${k + 1}`);
              const code = `${letter}${level}${pad2(k + 1)}`;
              return h('span', { class: ['bin', c ? (occ.has(c.id) ? 'is-full' : 'is-empty') : 'is-new'] },
                h('span', { class: 'bin-code' }, fit === 'is-tight' ? pad2(k + 1) : code),
                fit !== 'is-tight' ? h('span', { class: 'bin-meta' }, c ? (occ.has(c.id) ? plural(occ.get(c.id).refs, 'réf.', 'réf.') : 'vide') : 'nouveau') : null
              );
            }))
        ];
      })
    ));
  };

  const draw = () => {
    levelStep.input.value = levels.length;
    const u = uniform();
    slotStep.input.value = u ?? Math.max(...levels);
    slotHint.textContent = u ? 'Le même nombre à tous les niveaux.' : 'Varie selon le niveau (réglage ci-dessous). Changer ce nombre l’applique à tous.';
    drawPreview();
    const { create, drop, blocked } = reshape(letter, levels, casiers, isEmpty);
    const total = levels.reduce((a, b) => a + b, 0);
    summary.textContent = `${plural(total, 'casier', 'casiers')}${create.length ? ` · ${create.length} à créer` : ''}${drop.length ? ` · ${drop.length} vide${drop.length > 1 ? 's' : ''} à retirer` : ''}`;
    warning.replaceChildren(...(blocked.length
      ? [h('div', { class: 'reorder-box is-red' },
          h('strong', null, `${plural(blocked.length, 'casier contient', 'casiers contiennent')} encore des pièces`),
          h('p', { class: 'hint' }, `${blockedText(blocked)} : déplacez d’abord leur contenu (bouton « Tout déplacer » sur la page du casier), ou gardez ces niveaux.`))]
      : []));
    saveBtn.disabled = blocked.length > 0 || (!isNew && create.length === 0 && drop.length === 0);
    perLevel.replaceChildren(...levelsTopDown({ levels }, numbering).map((level) =>
      h('div', { class: 'kv' },
        h('span', null, h('strong', null, `Niveau ${level}`), h('br'), h('span', { class: 'hint' }, `${letter}${level}01 à ${letter}${level}${pad2(levels[level - 1])}`)),
        liveStepper(levels[level - 1], { min: 1, max: MAX_SLOTS, label: `Casiers du niveau ${level}` }, (v) => {
          levels[level - 1] = v;
          draw();
        })
      )
    ));
  };

  draw();

  const save = async (e) => {
    e.preventDefault();
    try {
      const { created, removed } = await repo.saveShelf(letter, levels);
      const bits = [created && plural(created, 'casier créé', 'casiers créés'), removed && plural(removed, 'casier retiré', 'casiers retirés')].filter(Boolean);
      toast(`Étagère ${letter} ${isNew ? 'ajoutée' : 'enregistrée'}${bits.length ? ' : ' + bits.join(', ') : ''}`);
      navigate(`#/casiers?etagere=${letter}`, { replace: true });
    } catch (err) {
      toast(err.blocked ? `Videz d’abord ${blockedText(err.blocked)}` : err.message);
    }
  };

  const remove = async () => {
    const full = casiers.filter((c) => !isEmpty(c));
    if (full.length) {
      toast(`Videz d’abord ${blockedText(full)}`);
      return;
    }
    const ok = await confirmSheet(`Retirer l’étagère ${letter} ?`, `Ses ${plural(casiers.length, 'casier', 'casiers')} sont vides : ils disparaissent. La lettre ${letter} pourra resservir.`, { ok: 'Retirer', danger: true });
    if (!ok) return;
    try {
      await repo.deleteShelf(letter);
      toast(`Étagère ${letter} retirée`);
      navigate('#/etageres', { replace: true });
    } catch (err) {
      toast(err.message);
    }
  };

  return h('div', null,
    topbar(isNew ? `Nouvelle étagère ${letter}` : `Étagère ${letter}`, { back: '#/etageres', sub: isNew ? 'Réglez sa forme, puis enregistrez.' : shelfSummary(letter, occ) }),
    h('form', { class: 'stack', onsubmit: save },
      h('div', { class: 'layout-size' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Niveaux (10 max)'), levelStep),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Casiers par niveau'), slotStep)
      ),
      slotHint,
      isNew ? null : h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => { if (await nameShelf(letter)) toast('Descriptifs enregistrés'); } }, icon('tag'), 'Nommer l’étagère et ses niveaux'),
      preview,
      codeLegend(letter),
      summary,
      warning,
      h('details', { class: 'details' },
        h('summary', null, 'Régler niveau par niveau'),
        h('p', { class: 'hint', style: { margin: '8px 0' } }, 'Pour un niveau divisé autrement que les autres (grands bacs en bas, par exemple).'),
        perLevel
      ),
      h('div', { class: 'form-footer' },
        h('button', { class: 'btn', type: 'button', onclick: () => goBack('#/etageres') }, 'Annuler'),
        saveBtn
      )
    ),
    !isNew && list.length > 1
      ? section(null, h('button', { class: 'btn btn-ghost-danger btn-block', type: 'button', onclick: remove }, icon('trash'), `Retirer l’étagère ${letter}`))
      : null
  );
}
