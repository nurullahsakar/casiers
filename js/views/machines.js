import { h, icon, field, toast, confirmSheet, emptyState, formatDate } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, partRow } from '../components.js';
import { stockStatus } from '../core/stock.js';
import { plural } from '../core/text.js';
import { navigate, goBack } from '../router.js';

export function machinesView() {
  const machines = repo.machines();
  return h('div', null,
    topbar('Machines', { back: '#/plus', actions: [h('a', { class: 'icon-btn', href: '#/machine/nouvelle', 'aria-label': 'Ajouter une machine' }, icon('plus'))] }),
    machines.length
      ? h('div', { class: 'list' }, machines.map((m) => {
          const parts = repo.partsForMachine(m.id);
          const alerts = parts.filter((p) => !p.obsolete && stockStatus(p) !== 'ok').length;
          return h('a', { class: 'link-row', href: `#/machine/${m.id}` },
            icon('machine', 'link-row-icon'),
            h('span', { class: 'link-row-main' },
              h('span', { class: 'link-row-title' }, m.name),
              h('span', { class: 'row-sub' }, [[m.brand, m.model].filter(Boolean).join(' '), plural(parts.length, 'pièce', 'pièces')].filter(Boolean).join(' – '))
            ),
            alerts ? h('span', { class: 'pill pill-bas' }, `${alerts} en alerte`) : null,
            icon('chevron', 'link-row-chevron')
          );
        }))
      : emptyState('Aucune machine', 'Déclarez vos machines pour filtrer les pièces compatibles et retrouver plus vite une pièce démontée.',
          h('a', { class: 'btn btn-primary', href: '#/machine/nouvelle' }, 'Ajouter une machine'))
  );
}

export async function machineView({ id }) {
  const m = repo.machine(id);
  if (!m) return h('div', null, topbar('Machine introuvable', { back: '#/machines' }), emptyState('Cette machine n’existe plus', null));
  const parts = repo.partsForMachine(id);
  const used = await repo.movements({ machineId: id, limit: 50 });
  const sorties = used.filter((x) => x.kind === 'sortie');

  const remove = async () => {
    const ok = await confirmSheet('Supprimer la machine ?', `« ${m.name} » sera retirée de ${plural(parts.length, 'fiche', 'fiches')}. Les pièces restent en stock.`, { ok: 'Supprimer', danger: true });
    if (!ok) return;
    await repo.deleteMachine(id);
    toast('Machine supprimée');
    navigate('#/machines', { replace: true });
  };

  const info = [
    ['Marque', m.brand], ['Modèle', m.model], ['N° de série', m.serial], ['Emplacement', m.location],
  ].filter(([, v]) => v);

  return h('div', null,
    topbar(m.name, { back: '#/machines', actions: [h('a', { class: 'icon-btn', href: `#/machine/${id}/modifier`, 'aria-label': 'Modifier' }, icon('edit'))] }),
    h('div', { class: 'row-actions' },
      h('a', { class: 'btn btn-primary', href: `#/identifier?machine=${id}` }, icon('identify'), 'Identifier une pièce de cette machine'),
      h('a', { class: 'btn', href: `#/piece/nouvelle?machine=${id}` }, icon('plus'), 'Nouvelle pièce')
    ),
    info.length ? section('Fiche', h('dl', { class: 'specs' }, info.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]))) : null,
    m.notes ? section('Notes', h('div', { class: 'list notes' }, m.notes)) : null,
    section(`Pièces compatibles (${parts.length})`,
      parts.length ? h('div', { class: 'list' }, parts.map((p) => partRow(p))) : h('p', { class: 'hint' }, 'Aucune pièce associée. Cochez cette machine dans les fiches pièces.')),
    sorties.length
      ? section('Pièces utilisées sur cette machine',
          h('div', { class: 'list' }, sorties.slice(0, 15).map((s) =>
            h('a', { class: 'mov', href: `#/piece/${s.partId}` },
              h('span', { class: 'mov-delta is-neg num' }, String(s.delta)),
              h('span', { class: 'mov-main' }, h('span', { class: 'row-title' }, s.partName), s.note ? h('span', { class: 'row-sub' }, s.note) : null),
              h('span', { class: 'mov-when' }, formatDate(s.at))
            ))))
      : null,
    section(null, h('button', { class: 'btn btn-ghost-danger', type: 'button', onclick: remove }, icon('trash'), 'Supprimer la machine'))
  );
}

export function machineFormView({ id }) {
  const m = id ? repo.machine(id) : { name: '' };
  if (!m) return h('div', null, topbar('Machine introuvable', { back: '#/machines' }));
  const input = (key, attrs = {}) => h('input', { type: 'text', value: m[key] || '', autocomplete: 'off', ...attrs });
  const fields = {
    name: input('name', { required: true, placeholder: 'Ex. : Tour n° 2' }),
    brand: input('brand', { placeholder: 'Ex. : Cazeneuve' }),
    model: input('model', { placeholder: 'Ex. : HB 575' }),
    serial: input('serial'),
    location: input('location', { placeholder: 'Ex. : atelier du fond' }),
    notes: h('textarea', { value: m.notes || '', rows: 3 }),
  };
  return h('div', null,
    topbar(id ? 'Modifier la machine' : 'Nouvelle machine', { back: id ? `#/machine/${id}` : '#/machines' }),
    h('form', {
      class: 'form',
      onsubmit: async (e) => {
        e.preventDefault();
        const name = fields.name.value.trim();
        if (!name) return toast('Donnez un nom à la machine');
        const saved = await repo.saveMachine({
          ...m,
          ...Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value.trim()])),
        });
        toast(id ? 'Machine mise à jour' : 'Machine ajoutée');
        if (id) goBack(`#/machine/${id}`);
        else navigate(`#/machine/${saved.id}`, { replace: true });
      },
    },
    field('Nom *', fields.name),
    h('div', { class: 'grid-2' }, field('Marque', fields.brand), field('Modèle', fields.model)),
    field('N° de série', fields.serial),
    field('Emplacement', fields.location),
    field('Notes', fields.notes),
    h('div', { class: 'form-footer' },
      h('button', { class: 'btn', type: 'button', onclick: () => goBack(id ? `#/machine/${id}` : '#/machines') }, 'Annuler'),
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Enregistrer')))
  );
}
