import { h, icon, sheet, field, stepper, toast, emptyState, formatDate, confirmSheet } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, partRow } from '../components.js';
import { thumb } from '../photo.js';
import { qtyIn } from '../core/stock.js';
import { plural, splitRefs } from '../core/text.js';
import { casierCode, casierLabel, whereLines } from '../core/shelves.js';
import { rerender, navigate, goBack, setQuery } from '../router.js';
import { occupancy, shelfFront, shelfStrip, shelfSummary, codeLegend, codePlate, pickCasier, shelfTitle, nameShelf } from './shelves.js';

/** Toutes les étagères en miniature, puis celle choisie vue de face avec ses casiers. */
export function casiersView(_params, query) {
  const { list } = repo.shelves();
  const letter = list.some((s) => s.letter === query.etagere) ? query.etagere : list[0]?.letter;
  const occ = occupancy();
  const choose = (l) => {
    setQuery({ etagere: l });
    rerender();
  };
  return h('div', null,
    topbar('Casiers', {
      back: '#/',
      sub: `${plural(list.length, 'étagère', 'étagères')}, ${plural(repo.casiers().length, 'casier', 'casiers')}`,
      actions: [h('a', { class: 'icon-btn', href: '#/etageres', 'aria-label': 'Régler les étagères' }, icon('edit'))],
    }),
    shelfStrip({ selected: letter, occ, onSelect: choose, addHref: '#/etageres' }),
    letter
      ? section(shelfTitle(letter), [
          h('p', { class: 'hint', style: { marginTop: '-6px', marginBottom: '10px' } }, shelfSummary(letter, occ)),
          shelfFront(letter, { occ }),
          codeLegend(letter),
          h('div', { class: 'row-actions', style: { marginTop: '12px' } },
            h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => { if (await nameShelf(letter)) { toast('Descriptifs enregistrés'); rerender(); } } }, icon('tag'), 'Nommer l’étagère et ses niveaux'),
            h('a', { class: 'btn btn-sm', href: `#/etiquettes?etagere=${letter}` }, icon('print'), 'Imprimer les étiquettes')),
        ], { action: h('a', { href: `#/etagere/${letter}` }, 'Régler') })
      : null
  );
}

export async function casierView({ id }) {
  const casier = repo.casier(id);
  if (!casier) return h('div', null, topbar('Casier introuvable', { back: '#/casiers' }), emptyState('Ce casier n’existe plus', 'Son étagère a peut-être été réduite.', h('a', { class: 'btn', href: '#/casiers' }, 'Voir les casiers')));
  const code = casierCode(casier);
  const parts = repo.partsInCasier(id);
  const all = repo.casiers();
  const i = all.findIndex((c) => c.id === id);
  const prev = all[i - 1];
  const next = all[i + 1];
  const { numbering } = repo.shelves();
  const where = whereLines(casier, numbering);

  const edit = async () => {
    const label = h('input', { type: 'text', value: casier.label || '', placeholder: 'Ex. : Roulements, Fusibles…', autocomplete: 'off' });
    const notes = h('textarea', { value: casier.notes || '', rows: 3, placeholder: 'Ex. : bac bleu, couvercle cassé' });
    const done = await sheet(`Casier ${code}`, (close) =>
      h('form', {
        class: 'stack',
        onsubmit: async (e) => {
          e.preventDefault();
          await repo.saveCasier({ id, label: label.value.trim(), notes: notes.value.trim() });
          close(true);
        },
      },
      field('Descriptif (facultatif)', label, 'Écrit à côté du code, pour s’y retrouver d’un coup d’œil. Le code ne change pas.'),
      field('Notes', notes),
      h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Enregistrer'))
    );
    if (done) rerender();
  };

  const empty = async () => {
    const target = await pickCasier(null, { title: `Vider ${code} dans…` });
    if (!target || target === id) return;
    const to = repo.casier(target);
    const ok = await confirmSheet(`Tout déplacer vers ${casierCode(to)} ?`,
      `${plural(parts.length, 'référence', 'références')} passe${parts.length > 1 ? 'nt' : ''} de ${code} à ${casierLabel(to)}, avec leurs quantités.`, { ok: 'Déplacer' });
    if (!ok) return;
    const n = await repo.moveContents(id, target);
    toast(`${plural(n, 'référence déplacée', 'références déplacées')} vers ${casierCode(to)}`);
    navigate(`#/casier/${target}`, { replace: true });
  };

  const counted = parts.map((p) => p.countedAt).filter(Boolean).sort()[0];

  return h('div', null,
    topbar(`Casier ${code}`, {
      back: `#/casiers?etagere=${casier.shelf}`,
      sub: [casier.label, casier.notes].filter(Boolean).join(' – ') || null,
      actions: [h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nommer le casier', onclick: edit }, icon('edit'))],
    }),
    h('div', { class: 'casier-where' },
      codePlate(casier),
      h('p', { class: 'casier-where-text' }, `${where.level}, ${where.slot}.`,
        casier.oldNumber != null ? h('span', { class: 'hint' }, ` Ancien n° ${casier.oldNumber}.`) : null),
      placeNames(casier)
    ),
    shelfFront(casier.shelf, { size: 'compact', highlight: new Set([id]) }),
    h('div', { class: 'row-actions', style: { marginTop: '16px' } },
      h('a', { class: 'btn btn-primary', href: `#/piece/nouvelle?casier=${id}` }, icon('plus'), 'Ajouter une pièce ici'),
      parts.length ? h('a', { class: 'btn', href: `#/casier/${id}/inventaire` }, icon('check'), 'Recompter') : null,
      h('a', { class: 'btn', href: `#/etiquettes?casier=${id}` }, icon('print'), 'Étiquettes')
    ),
    section(parts.length ? plural(parts.length, 'référence', 'références') : null,
      parts.length
        ? [
            h('div', { class: 'list' }, parts.map((p) => partRow(p))),
            h('p', { class: 'hint', style: { marginTop: '8px' } }, counted ? `Plus ancien comptage : ${formatDate(counted)}.` : 'Ce casier n’a jamais été recompté.'),
            h('button', { class: 'btn btn-sm', type: 'button', style: { marginTop: '10px' }, onclick: empty }, icon('swap'), 'Tout déplacer vers un autre casier…'),
          ]
        : emptyState('Casier vide', 'Pour l’inventaire : sortez les pièces une par une, photographiez-les et notez leurs références. Le bouton « Enregistrer et en ajouter une autre » enchaîne les saisies dans ce casier.',
            h('a', { class: 'btn btn-primary', href: `#/piece/nouvelle?casier=${id}` }, 'Ajouter la première pièce'))
    ),
    h('div', { class: 'row-actions', style: { marginTop: '22px' } },
      prev ? h('a', { class: 'btn', href: `#/casier/${prev.id}` }, icon('back'), casierCode(prev)) : h('span'),
      next ? h('a', { class: 'btn', href: `#/casier/${next.id}` }, casierCode(next), icon('chevron')) : h('span')
    )
  );
}

/** « Étagère A · Électricité — Niveau 3 · Roulements » : les descriptifs autour du casier. */
function placeNames(casier) {
  const shelf = repo.shelf(casier.shelf);
  const bits = [
    shelf?.label && `Étagère ${casier.shelf} · ${shelf.label}`,
    shelf?.levelLabels?.[casier.level - 1] && `Niveau ${casier.level} · ${shelf.levelLabels[casier.level - 1]}`,
  ].filter(Boolean);
  return bits.length ? h('p', { class: 'place-names' }, icon('tag'), bits.join(' — ')) : null;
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
      const m = await repo.move(p.id, id, counts.get(p.id), { kind: 'inventaire', set: true, note: `Comptage du casier ${casierCode(casier)}` });
      if (m) changed++;
    }
    toast(changed ? `Comptage enregistré : ${plural(changed, 'écart corrigé', 'écarts corrigés')}` : 'Comptage enregistré, aucun écart');
    navigate(`#/casier/${id}`, { replace: true });
  };

  return h('div', null,
    topbar(`Recompter ${casierCode(casier)}`, { back: `#/casier/${id}`, sub: 'Saisissez ce que vous voyez réellement dans le casier.' }),
    summary,
    h('div', { class: 'list' }, rows),
    h('div', { class: 'form-footer', style: { marginTop: '16px' } },
      h('button', { class: 'btn', type: 'button', onclick: () => goBack(`#/casier/${id}`) }, 'Annuler'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: save }, 'Valider le comptage')
    )
  );
}
