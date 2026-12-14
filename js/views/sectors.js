// Secteurs : une liste que l'utilisateur tient lui-même (ajouter, renommer, retirer).
// Chaque pièce peut être rattachée à un secteur ; il sert de filtre dans la liste
// des pièces et de critère dans l'assistant d'identification.

import { h, icon, toast, sheet, confirmSheet, field, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar } from '../components.js';
import { plural } from '../core/text.js';
import { rerender } from '../router.js';

export function sectorsView() {
  const usage = repo.sectorUsage();
  const list = repo.sectors();

  const input = h('input', { type: 'text', placeholder: 'Nom du secteur', autocomplete: 'off', 'aria-label': 'Nom du nouveau secteur' });
  const addForm = h('form', {
    class: 'add-line',
    onsubmit: async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) {
        input.focus();
        return;
      }
      const before = repo.sectors().length;
      const s = await repo.addSector(name);
      toast(repo.sectors().length > before ? `Secteur « ${s.name} » ajouté` : `Le secteur « ${s.name} » existe déjà`);
      rerender();
    },
  }, input, h('button', { class: 'btn btn-primary', type: 'submit' }, icon('plus'), 'Ajouter'));

  const row = (s) => {
    const n = usage.get(s.id) || 0;
    return h('button', { class: 'link-row', type: 'button', onclick: () => editSector(s, n) },
      icon('tag', 'link-row-icon'),
      h('span', { class: 'link-row-main' },
        h('span', { class: 'link-row-title' }, s.name),
        h('span', { class: 'row-sub' }, n ? plural(n, 'pièce', 'pièces') : 'Aucune pièce')
      ),
      icon('chevron', 'link-row-chevron')
    );
  };

  return h('div', null,
    topbar('Secteurs', { back: '#/plus', sub: plural(list.length, 'secteur', 'secteurs') }),
    h('p', { class: 'lead' }, 'Rangez chaque pièce dans un secteur de votre organisation. La liste est la vôtre : ajoutez, renommez ou retirez des secteurs quand vous voulez.'),
    addForm,
    list.length
      ? h('div', { class: 'list', style: { marginTop: '16px' } }, list.map(row))
      : emptyState('Aucun secteur pour l’instant', 'Ajoutez le premier ci-dessus. Vous pouvez aussi en créer un depuis la fiche d’une pièce.', null)
  );
}

async function editSector(s, count) {
  const input = h('input', { type: 'text', value: s.name, autocomplete: 'off', required: true });
  const choice = await sheet(`Secteur « ${s.name} »`, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await repo.renameSector(s.id, input.value);
          close('renamed');
        } catch (err) {
          toast(err.message);
        }
      },
    },
    field('Nom', input),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Renommer'),
    count ? h('a', { class: 'btn btn-block', href: `#/pieces?secteur=${s.id}`, onclick: () => close() }, `Voir ${count > 1 ? `les ${count} pièces` : 'la pièce'}`) : null,
    h('button', { class: 'btn btn-ghost-danger btn-block', type: 'button', onclick: () => close('delete') }, icon('trash'), 'Retirer ce secteur'))
  );
  if (choice === 'renamed') {
    toast('Secteur renommé');
    rerender();
  } else if (choice === 'delete') {
    const ok = count
      ? await confirmSheet('Retirer ce secteur ?', `${plural(count, 'pièce n’aura', 'pièces n’auront')} plus de secteur. Les fiches elles-mêmes sont conservées.`, { ok: 'Retirer', danger: true })
      : true;
    if (!ok) return;
    await repo.deleteSector(s.id);
    toast(`Secteur « ${s.name} » retiré`);
    rerender();
  }
}

/** Choix du secteur dans un formulaire : une pastille par secteur, et « Nouveau secteur ». */
export function sectorPicker(value, onChange) {
  let current = value || '';
  const box = h('div', { class: 'chips', role: 'group', 'aria-label': 'Secteur' });
  const draw = () => {
    box.replaceChildren(
      ...repo.sectors().map((s) => {
        const on = current === s.id;
        return h('button', {
          type: 'button', class: ['chip', on && 'is-on'], 'aria-pressed': String(on),
          onclick: () => {
            current = on ? '' : s.id;
            onChange(current);
            draw();
          },
        }, on ? icon('check') : null, s.name);
      }),
      h('button', {
        type: 'button', class: 'chip',
        onclick: async () => {
          const created = await newSectorSheet();
          if (!created) return;
          current = created.id;
          onChange(current);
          draw();
        },
      }, icon('plus'), 'Nouveau secteur')
    );
  };
  draw();
  return box;
}

function newSectorSheet() {
  const input = h('input', { type: 'text', placeholder: 'Nom du secteur', autocomplete: 'off', required: true });
  return sheet('Nouveau secteur', (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        const name = input.value.trim();
        if (name) close(await repo.addSector(name));
      },
    },
    field('Nom', input, 'Il rejoint la liste des secteurs (Plus → Secteurs).'),
    h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Créer'))
  );
}
