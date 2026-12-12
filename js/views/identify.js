// Assistant d'identification : la personne décrit la pièce qu'elle a en main
// (inscriptions, machine, type, mesures, matière, mots-clés), l'appli classe
// les fiches et montre les candidats avec leur casier et la photo de la fiche.
// Pas de reconnaissance d'image : on vérifie à l'œil et par les références.

import { h, icon, chipGroup, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, casierTag, stockPill, orderPill } from '../components.js';
import { thumb } from '../photo.js';
import { identify } from '../core/search.js';
import { MATERIALS } from '../core/vocab.js';
import { totalQty } from '../core/stock.js';
import { splitRefs } from '../core/text.js';
import { rerender } from '../router.js';
import { takeOutSheet } from './stock-sheets.js';

/* L'état survit à la navigation : on peut ouvrir un candidat puis revenir. */
const session = {
  criteria: { machineId: '', category: '', material: '', ref: '', dims: '', text: '' },
  showAll: false,
};
const indexCache = new Map();

export function takeIdentifyDraft() {
  return { criteria: { ...session.criteria } };
}

function reset() {
  for (const k of Object.keys(session.criteria)) session.criteria[k] = '';
  session.showAll = false;
}

const isSet = (v) => v != null && String(v).trim() !== '';

export function identifyView(_params, query) {
  if (query.machine && session.criteria.machineId !== query.machine) {
    reset();
    session.criteria.machineId = query.machine;
  }
  const c = session.criteria;
  const parts = repo.parts();

  const resultsHost = h('div', { id: 'resultats' });
  const clearBtn = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { reset(); rerender(); } }, 'Effacer');
  const bar = h('a', { class: 'results-bar', href: '#resultats' });

  const update = () => {
    const results = identify(repo.parts(), c, repo.ctx(), indexCache);
    drawResults(resultsHost, results);
    const active = Object.values(c).some(isSet);
    bar.hidden = !active;
    clearBtn.hidden = !active;
    bar.replaceChildren(
      h('span', { class: 'grow' },
        h('strong', null, results.length ? `${results.length} candidat${results.length > 1 ? 's' : ''}` : 'Aucun candidat'),
        h('br'),
        h('span', { class: 'hint', style: { color: 'inherit', opacity: 0.8 } }, results.length ? 'Les plus probables en premier' : 'Assouplissez un critère')
      ),
      h('span', { class: 'btn btn-sm' }, 'Voir')
    );
    steps.querySelectorAll('.step').forEach((s) => {
      const keys = (s.dataset.keys || '').split(',');
      s.classList.toggle('is-set', keys.some((k) => isSet(c[k])));
    });
  };
  bar.addEventListener('click', (e) => {
    e.preventDefault();
    resultsHost.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  const set = (key) => (v) => {
    c[key] = v;
    update();
  };

  const machines = repo.machines();
  const machineChips = chipGroup(machines.map((m) => ({ id: m.id, label: m.name })), c.machineId, set('machineId'), { label: 'Machine' });
  const cats = repo.categories();
  const catChips = chipGroup(cats.map((x) => ({ id: x, label: x })), c.category, set('category'), { label: 'Type' });
  const matChips = chipGroup(MATERIALS, c.material, set('material'), { label: 'Matière' });

  const textInput = (key, attrs) => {
    let t;
    return h('input', {
      type: 'text', value: c[key], autocomplete: 'off', spellcheck: false, ...attrs,
      oninput: (e) => {
        clearTimeout(t);
        t = setTimeout(() => set(key)(e.target.value), 150);
      },
    });
  };

  const step = (n, title, keys, body, hint) =>
    h('section', { class: 'step', dataset: { keys } },
      h('div', { class: 'step-head' }, h('span', { class: 'step-n', 'aria-hidden': 'true' }, String(n)), h('h2', null, title)),
      hint ? h('p', { class: 'hint' }, hint) : null,
      body
    );

  let n = 0;
  const steps = h('div', { class: 'steps' },
    step(++n, 'Inscriptions lisibles', 'ref', textInput('ref', { placeholder: 'Ex. : 6204, A42, 4471…', autocapitalize: 'characters', 'aria-label': 'Référence ou inscription' }),
      'Même un morceau. Les caractères usés ou mal lus (0/O, 1/I) sont tolérés.'),
    machines.length ? step(++n, 'Démontée de quelle machine ?', 'machineId', h('div', { class: 'chips' }, machineChips)) : null,
    cats.length ? step(++n, 'Type de pièce', 'category', catChips) : null,
    step(++n, 'Mesures', 'dims', textInput('dims', { placeholder: 'Ex. : 47 x 14', inputmode: 'text', 'aria-label': 'Dimensions mesurées' }),
      'Au pied à coulisse, en mm. Plusieurs cotes séparées par des espaces ou des « x ».'),
    step(++n, 'Matière', 'material', matChips),
    step(++n, 'Autres indices', 'text', textInput('text', { placeholder: 'Mots-clés : poulie, carter, 24 V…', 'aria-label': 'Mots-clés' }))
  );

  const view = h('div', null,
    topbar('Identifier', {
      sub: 'Décrivez la pièce en main, l’appli propose.',
      back: '#/',
      actions: [clearBtn],
    }),
    parts.length
      ? null
      : emptyState('Aucune fiche à comparer', 'L’identification cherche parmi vos fiches. Commencez par inventorier un casier.', h('a', { class: 'btn btn-primary', href: '#/casiers' }, 'Voir les casiers')),
    steps,
    bar,
    resultsHost
  );
  queueMicrotask(update);
  return view;

  function drawResults(host, results) {
    if (!Object.values(c).some(isSet)) {
      host.replaceChildren();
      return;
    }
    const shown = session.showAll ? results.slice(0, 30) : results.slice(0, 3);
    host.replaceChildren(
      h('div', { class: 'section-head', style: { marginTop: '28px' } },
        h('h2', null, results.length ? 'Candidats probables' : 'Aucun candidat'),
        results.length > 3 && !session.showAll
          ? h('button', { type: 'button', onclick: () => { session.showAll = true; update(); } }, `Voir les ${Math.min(results.length, 30)}`)
          : null
      ),
      results.length
        ? h('div', { class: 'stack' }, shown.map((r, i) => candidateCard(r, i)))
        : emptyState('Rien ne correspond', 'Retirez un critère dont vous n’êtes pas sûr (type, matière, mesures). Si la pièce n’a pas encore de fiche, créez-la.', null),
      h('div', { class: 'row-actions', style: { marginTop: '16px' } },
        h('a', { class: 'btn', href: '#/piece/nouvelle?depuis=identification' }, icon('plus'), 'Pas dans la liste : créer la fiche')
      )
    );
  }

  function candidateCard({ part, reasons }, i) {
    const refs = splitRefs(part.refs).slice(0, 2).join(' – ');
    return h('article', { class: ['candidate', i === 0 && 'is-top'] },
      h('a', { class: 'candidate-main', href: `#/piece/${part.id}` },
        thumb(part.photoIds?.[0], { size: 'lg' }),
        h('div', { class: 'row-main' },
          h('span', { class: 'candidate-rank' }, i === 0 ? 'Le plus probable' : `Candidat ${i + 1}`),
          h('span', { class: 'row-title' }, part.name),
          refs ? h('span', { class: 'row-sub' }, refs) : null,
          h('div', { class: 'row-tags' },
            (part.locations || []).map((l) => casierTag(l.casierId, l.qty, { size: 'lg' })),
            stockPill(part), orderPill(part))
        )
      ),
      h('div', { class: 'reasons' }, reasons.map((r) =>
        h('span', { class: ['reason', r.ok === 'partial' && 'is-partial', r.ok === false && 'is-no'] }, r.label))),
      h('div', { class: 'row-actions' },
        h('button', {
          class: 'btn btn-primary', type: 'button', disabled: totalQty(part) <= 0,
          onclick: async () => {
            const m = await takeOutSheet(part, { machineId: c.machineId });
            if (m) update();
          },
        }, totalQty(part) > 0 ? 'C’est elle : sortir 1' : 'C’est elle, mais rupture'),
        h('a', { class: 'btn', href: `#/piece/${part.id}` }, 'Voir la fiche')
      )
    );
  }
}
