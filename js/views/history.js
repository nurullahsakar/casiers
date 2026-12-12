import { h, emptyState, formatDate } from '../ui.js';
import { repo } from '../repo.js';
import { topbar } from '../components.js';
import { casierCode } from '../core/shelves.js';
import { rerender, setQuery } from '../router.js';

export const KIND_LABEL = {
  sortie: 'Sortie',
  entree: 'Ajout',
  reception: 'Réception',
  inventaire: 'Comptage',
  transfert: 'Déplacement',
};

export function movementRow(m, { showPart = true, showDate = true } = {}) {
  const machine = m.machineId ? repo.machine(m.machineId) : null;
  const detail = [
    `${KIND_LABEL[m.kind] || m.kind}, casier ${repo.casier(m.casierId) ? casierCode(repo.casier(m.casierId)) : m.casierCode || m.casierNumber || '?'}`,
    machine ? `pour ${machine.name}` : null,
    m.note || null,
  ].filter(Boolean).join(' – ');
  const exists = !!repo.part(m.partId);
  return h(exists ? 'a' : 'div', { class: 'mov', href: exists ? `#/piece/${m.partId}` : null },
    h('span', { class: ['mov-delta', 'num', m.delta < 0 ? 'is-neg' : 'is-pos'] }, m.delta > 0 ? `+${m.delta}` : String(m.delta)),
    h('span', { class: 'mov-main' },
      showPart ? h('span', { class: 'row-title' }, m.partName + (exists ? '' : ' (supprimée)')) : null,
      h('span', { class: 'row-sub' }, detail)
    ),
    h('span', { class: 'mov-when' }, showDate ? [formatDate(m.at), h('br')] : null, new Date(m.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))
  );
}

export async function historyView(_params, query) {
  const kind = query.type || '';
  const all = await repo.movements({ limit: 500 });
  const list = kind ? all.filter((m) => m.kind === kind) : all;
  const select = h('select', {
    'aria-label': 'Type de mouvement',
    class: kind ? 'is-on' : '',
    value: kind,
    onchange: () => {
      setQuery({ type: select.value });
      rerender();
    },
  }, h('option', { value: '' }, 'Tous les mouvements'), Object.entries(KIND_LABEL).map(([k, v]) => h('option', { value: k }, v)));

  // Regroupement par jour pour la lecture.
  const days = new Map();
  for (const m of list) {
    const d = m.at.slice(0, 10);
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(m);
  }

  return h('div', null,
    topbar('Historique', { back: '#/plus', sub: 'Chaque sortie, ajout, réception et comptage' }),
    h('div', { class: 'filter-row', style: { marginBottom: '12px' } }, select),
    list.length
      ? [...days.entries()].map(([d, ms]) =>
          h('section', { class: 'section', style: { marginTop: '16px' } },
            h('h3', { style: { marginBottom: '8px' } }, formatDate(d + 'T12:00:00')),
            h('div', { class: 'list' }, ms.map((m) => movementRow(m, { showDate: false })))
          ))
      : emptyState('Aucun mouvement', 'Les sorties et entrées de stock apparaîtront ici.')
  );
}
