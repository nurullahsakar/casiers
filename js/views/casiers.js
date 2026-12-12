import { h, icon, sheet, field, stepper, toast, emptyState, formatDate } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, partRow } from '../components.js';
import { thumb } from '../photo.js';
import { stockStatus, qtyIn } from '../core/stock.js';
import { plural, splitRefs } from '../core/text.js';
import { positionLabel } from '../core/layout.js';
import { rerender, navigate, goBack } from '../router.js';

/**
 * Un tiroir du meuble : porte-étiquette, poignée, contenu et alertes.
 * size : 'regular' (grands tiroirs), 'dense' (3 à 6 colonnes), 'mini' (numéro et alerte seulement).
 */
export function drawer(casier, { active = false, size = 'regular' } = {}) {
  const parts = repo.partsInCasier(casier.id);
  const alerts = parts.filter((p) => !p.obsolete && stockStatus(p) !== 'ok');
  const ruptures = alerts.filter((p) => stockStatus(p) === 'rupture').length;
  const pieces = parts.reduce((s, p) => s + qtyIn(p, casier.id), 0);
  const meta = !parts.length
    ? 'Vide'
    : size === 'regular'
      ? `${plural(parts.length, 'réf.', 'réf.')}, ${plural(pieces, 'pièce', 'pièces')}`
      : plural(parts.length, 'réf.', 'réf.');
  return h('a', {
    class: ['drawer', size !== 'regular' && `is-${size}`, !parts.length && 'is-empty', active && 'is-active'],
    href: `#/casier/${casier.id}`,
    title: casier.label || null,
    'aria-label': `Casier ${casier.number}${casier.label ? ', ' + casier.label : ''} : ${parts.length ? plural(parts.length, 'référence', 'références') : 'vide'}${alerts.length ? `, ${alerts.length} en alerte` : ''}`,
  },
    alerts.length ? h('span', { class: ['drawer-flag', ruptures && 'is-red'], 'aria-hidden': 'true' }, String(alerts.length)) : null,
    h('span', { class: 'ctag', 'aria-hidden': 'true' }, h('span', { class: 'ctag-num' }, String(casier.number))),
    size === 'mini' ? null : h('span', { class: 'drawer-handle', 'aria-hidden': 'true' }),
    casier.label && size === 'regular' ? h('span', { class: 'drawer-label' }, casier.label) : null,
    size === 'mini' ? null : h('span', { class: 'drawer-meta' }, meta)
  );
}

/** L'armoire vue de face, selon la disposition réglée. compact : aperçu de l'accueil. */
export function cabinetGrid({ compact = false } = {}) {
  const { cols, rows } = repo.layout();
  const { grid } = repo.arrangement();
  const size = cols >= 7 || (compact && cols * rows > 20) ? 'mini' : cols >= 3 ? 'dense' : 'regular';
  return h('div', {
    class: ['cabinet', size !== 'regular' && `is-${size}`, cols >= 9 && 'is-narrow'],
    style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` },
  }, grid.flat().map((c) => (c ? drawer(c, { size }) : h('span', { class: 'drawer-hole', 'aria-hidden': 'true' }))));
}

export function casiersView() {
  const { cols, rows } = repo.layout();
  const { unplaced } = repo.arrangement();
  return h('div', null,
    topbar('Casiers', { back: '#/', sub: `${plural(repo.casiers().length, 'casier', 'casiers')}, ${cols} colonne${cols > 1 ? 's' : ''} × ${rows} ligne${rows > 1 ? 's' : ''}` }),
    h('p', { class: 'lead', style: { marginBottom: '12px' } }, 'Vue de face. Touchez un casier pour voir son contenu, ajouter des pièces ou recompter.'),
    h('div', { class: 'row-actions', style: { marginBottom: '14px' } },
      h('a', { class: 'btn btn-sm', href: '#/casiers/disposition' }, icon('grid'), 'Disposition'),
      h('a', { class: 'btn btn-sm', href: '#/plus/casiers' }, icon('edit'), 'Gérer')
    ),
    cabinetGrid(),
    unplaced.length
      ? section(`Hors de l’armoire (${unplaced.length})`, [
          h('div', { class: 'cabinet is-dense', style: { gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' } }, unplaced.map((c) => drawer(c, { size: 'dense' }))),
          h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Ces casiers n’ont pas de place dans la grille : agrandissez-la dans « Disposition ».'),
        ])
      : null
  );
}

export async function casierView({ id }) {
  const casier = repo.casier(id);
  if (!casier) return h('div', null, topbar('Casier introuvable', { back: '#/casiers' }), emptyState('Ce casier n’existe plus', null));
  const parts = repo.partsInCasier(id);
  const all = repo.casiers();
  const i = all.findIndex((c) => c.id === id);
  const prev = all[i - 1];
  const next = all[i + 1];

  const edit = async () => {
    const label = h('input', { type: 'text', value: casier.label || '', placeholder: 'Ex. : Électricité, Courroies…', autocomplete: 'off' });
    const notes = h('textarea', { value: casier.notes || '', rows: 3, placeholder: 'Ex. : étagère du haut, à gauche de l’établi' });
    const done = await sheet(`Casier ${casier.number}`, (close) =>
      h('form', {
        class: 'stack',
        onsubmit: async (e) => {
          e.preventDefault();
          await repo.saveCasier({ ...casier, label: label.value.trim(), notes: notes.value.trim() });
          close(true);
        },
      },
      field('Nom ou contenu', label, 'Affiché sur l’étiquette du tiroir dans l’appli.'),
      field('Emplacement dans l’atelier', notes),
      h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Enregistrer'))
    );
    if (done) rerender();
  };

  const counted = parts.map((p) => p.countedAt).filter(Boolean).sort()[0];
  // La place n'est affichée qu'une fois la disposition réglée par l'utilisateur.
  const where = repo.meta('layout') ? positionLabel(repo.arrangement().pos.get(id)) : null;

  return h('div', null,
    topbar(`Casier ${casier.number}`, {
      back: '#/casiers',
      sub: [where, casier.label, casier.notes].filter(Boolean).join(' – ') || null,
      actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Renommer le casier', onclick: edit }, icon('edit'))],
    }),
    h('div', { class: 'row-actions' },
      h('a', { class: 'btn btn-primary', href: `#/piece/nouvelle?casier=${id}` }, icon('plus'), 'Ajouter une pièce ici'),
      parts.length ? h('a', { class: 'btn', href: `#/casier/${id}/inventaire` }, icon('check'), 'Recompter ce casier') : null
    ),
    section(parts.length ? plural(parts.length, 'référence', 'références') : null,
      parts.length
        ? [
            h('div', { class: 'list' }, parts.map((p) => partRow(p))),
            h('p', { class: 'hint', style: { marginTop: '8px' } }, counted ? `Plus ancien comptage : ${formatDate(counted)}.` : 'Ce casier n’a jamais été recompté.'),
          ]
        : emptyState('Casier vide', 'Pour l’inventaire : sortez les pièces une par une, photographiez-les et notez leurs références. Le bouton « Enregistrer et en ajouter une autre » enchaîne les saisies dans ce casier.',
            h('a', { class: 'btn btn-primary', href: `#/piece/nouvelle?casier=${id}` }, 'Ajouter la première pièce'))
    ),
    h('div', { class: 'row-actions', style: { marginTop: '22px' } },
      prev ? h('a', { class: 'btn', href: `#/casier/${prev.id}` }, icon('back'), `Casier ${prev.number}`) : h('span'),
      next ? h('a', { class: 'btn', href: `#/casier/${next.id}` }, `Casier ${next.number}`, icon('chevron')) : h('span')
    )
  );
}

/** Mode comptage : on recompte chaque pièce du casier, les écarts sont tracés. */
export function countView({ id }) {
  const casier = repo.casier(id);
  if (!casier) return h('div', null, topbar('Casier introuvable', { back: '#/casiers' }));
  const parts = repo.partsInCasier(id);
  const counts = new Map(parts.map((p) => [p.id, qtyIn(p, id)]));
  const summary = h('p', { class: 'count-line', 'aria-live': 'polite' });
  const refresh = () => {
    const diff = parts.filter((p) => counts.get(p.id) !== qtyIn(p, id)).length;
    summary.textContent = diff ? `${plural(diff, 'écart', 'écarts')} à enregistrer` : 'Aucun écart pour l’instant';
  };

  const rows = parts.map((p) => {
    const row = h('div', { class: 'count-row' });
    const ref = splitRefs(p.refs)[0];
    row.append(
      thumb(p.photoIds?.[0], { size: 'sm' }),
      h('div', { class: 'row-main' }, h('span', { class: 'row-title' }, p.name), h('span', { class: 'row-sub' }, [ref, `avant : ${qtyIn(p, id)}`].filter(Boolean).join(' – '))),
      stepper(counts.get(p.id), {
        min: 0,
        label: `Quantité comptée pour ${p.name}`,
        onChange: (v) => {
          counts.set(p.id, v);
          row.classList.toggle('is-changed', v !== qtyIn(p, id));
          refresh();
        },
      })
    );
    return row;
  });
  refresh();

  const save = async () => {
    let changed = 0;
    for (const p of parts) {
      const m = await repo.move(p.id, id, counts.get(p.id), { kind: 'inventaire', set: true, note: `Comptage du casier ${casier.number}` });
      if (m) changed++;
    }
    toast(changed ? `Comptage enregistré : ${plural(changed, 'écart corrigé', 'écarts corrigés')}` : 'Comptage enregistré, aucun écart');
    navigate(`#/casier/${id}`, { replace: true });
  };

  return h('div', null,
    topbar(`Recompter le casier ${casier.number}`, { back: `#/casier/${id}`, sub: 'Saisissez ce que vous voyez réellement dans le casier.' }),
    summary,
    h('div', { class: 'list' }, rows),
    h('div', { class: 'form-footer', style: { marginTop: '16px' } },
      h('button', { class: 'btn', type: 'button', onclick: () => goBack(`#/casier/${id}`) }, 'Annuler'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: save }, 'Valider le comptage')
    )
  );
}
