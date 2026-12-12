import { h, icon, toast, confirmSheet, copyText, formatDate, emptyState, pickFile } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, casierTag, stockPill, orderPill, machineChips } from '../components.js';
import { thumb, openViewer, processImage, forgetPhoto } from '../photo.js';
import { splitRefs } from '../core/text.js';
import { totalQty, reorderState, stockStatus, suggestedOrderQty } from '../core/stock.js';
import { colorById, materialById } from '../core/vocab.js';
import { rerender, navigate } from '../router.js';
import { takeOutSheet, putInSheet, transferSheet, orderSheet, receiveSheet, undoToast } from './stock-sheets.js';
import { casierCode } from '../core/shelves.js';
import { locator } from './shelves.js';
import { movementRow } from './history.js';
import { contactButtons } from './suppliers.js';

export async function partView({ id }) {
  const part = repo.part(id);
  if (!part) {
    return h('div', null, topbar('Pièce introuvable', { back: '#/pieces' }),
      emptyState('Cette fiche n’existe plus', 'Elle a peut-être été supprimée.', h('a', { class: 'btn', href: '#/pieces' }, 'Voir toutes les pièces')));
  }

  const after = (p) => p.then((r) => (r ? rerender() : null));

  /* ----- Photos ----- */
  const photos = part.photoIds || [];
  const addPhoto = async () => {
    const file = await pickFile('image/*', { capture: true });
    if (!file) return;
    const { full, thumb: t } = await processImage(file);
    const photoId = await repo.addPhoto({ full, thumb: t });
    await repo.savePart({ ...repo.part(id), photoIds: [...photos, photoId] });
    toast('Photo ajoutée');
    rerender();
  };
  const gallery = photos.length
    ? h('div', { class: 'gallery' }, photos.map((pid, i) =>
        h('button', { type: 'button', 'aria-label': `Agrandir la photo ${i + 1}`, onclick: () => openViewer(photos, i) },
          thumb(pid, { size: 'xl', kind: 'full', alt: part.name }))
      ))
    : h('button', { class: 'photo-add', type: 'button', style: { width: '100%', height: '120px' }, onclick: addPhoto },
        icon('camera'), 'Ajouter une photo de référence');

  /* ----- Emplacements et stock ----- */
  const locs = part.locations || [];
  const quick = async (casierId, delta) => {
    const m = await repo.move(id, casierId, delta, { kind: delta < 0 ? 'sortie' : 'entree' });
    if (m) undoToast(delta < 0 ? `1 sortie de ${m.casierCode}` : `1 ajoutée dans ${m.casierCode}`, m);
    rerender();
  };
  const locations = locs.length
    ? h('div', { class: 'list' }, locs.map((l) => {
        const c = repo.casier(l.casierId);
        return h('div', { class: 'loc-card' },
          casierTag(c || l.casierId, null, { size: 'lg', link: true }),
          h('div', { class: 'loc-info' },
            h('div', { class: 'loc-qty num' }, String(l.qty), h('small', null, 'en stock')),
            h('div', { class: 'row-sub' }, [c?.label, l.spot].filter(Boolean).join(' – ') || `Casier ${casierCode(c)}`)
          ),
          h('div', { class: 'loc-buttons' },
            h('button', { class: 'qty-btn is-out', type: 'button', 'aria-label': `Sortir 1 du casier ${casierCode(c)}`, disabled: l.qty <= 0, onclick: () => quick(l.casierId, -1) }, icon('minus')),
            h('button', { class: 'qty-btn', type: 'button', 'aria-label': `Ajouter 1 au casier ${casierCode(c)}`, onclick: () => quick(l.casierId, 1) }, icon('plus'))
          )
        );
      }))
    : emptyState('Pas encore rangée', 'Indiquez dans quel casier se trouve cette pièce.', h('a', { class: 'btn', href: `#/piece/${id}/modifier` }, 'Indiquer le casier'));

  const stockActions = h('div', { class: 'row-actions row-actions-3', style: { marginTop: '10px' } },
    h('button', { class: 'btn btn-sm', type: 'button', onclick: () => after(takeOutSheet(part)) }, icon('minus'), 'Sortir…'),
    h('button', { class: 'btn btn-sm', type: 'button', onclick: () => after(putInSheet(part)) }, icon('plus'), 'Ajouter…'),
    locs.length ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => after(transferSheet(part)) }, icon('swap'), 'Déplacer…') : null
  );

  /* ----- Réapprovisionnement ----- */
  const rs = reorderState(part);
  let reorderBox = null;
  if (rs === 'ordered') {
    const sup = repo.supplier(part.reorder.supplierId);
    reorderBox = h('div', { class: 'reorder-box is-blue' },
      h('strong', null, `Commandée le ${formatDate(part.reorder.at)} : ${part.reorder.qty} pièce${part.reorder.qty > 1 ? 's' : ''}`),
      sup || part.reorder.note ? h('p', { class: 'hint' }, [sup ? `Chez ${sup.name}` : null, part.reorder.note].filter(Boolean).join('. ')) : null,
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => after(receiveSheet(part)) }, 'Réceptionner'),
        h('button', { class: 'btn', type: 'button', onclick: async () => { await repo.setReorder(id, null); toast('Commande annulée'); rerender(); } }, 'Annuler la commande')
      )
    );
  } else if (rs === 'todo') {
    const status = stockStatus(part);
    reorderBox = h('div', { class: ['reorder-box', status === 'rupture' && 'is-red'] },
      h('strong', null, status === 'rupture' ? 'Rupture : à commander' : status === 'bas' ? 'Stock bas : à commander' : 'Sur la liste de commande'),
      h('p', { class: 'hint' }, `Quantité suggérée : ${part.reorder?.qty || suggestedOrderQty(part)}.${(part.sources || []).length ? ' Les fournisseurs sont plus bas.' : ' Aucun fournisseur renseigné.'}`),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => after(orderSheet(part)) }, 'Marquer commandée'),
        part.reorder?.state === 'todo'
          ? h('button', { class: 'btn', type: 'button', onclick: async () => { await repo.setReorder(id, null); rerender(); } }, 'Retirer de la liste')
          : null
      )
    );
  }

  /* ----- Références ----- */
  const refs = splitRefs(part.refs);
  const refsBlock = refs.length
    ? h('div', { class: 'refs' }, refs.map((r) =>
        h('div', { class: 'ref-line' }, h('span', null, r),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Copier ${r}`, onclick: () => copyText(r) }, icon('copy'))
        )
      ))
    : h('p', { class: 'hint' }, 'Aucune référence notée. Ajoutez tout ce qui est gravé ou imprimé sur la pièce.');

  /* ----- Caractéristiques ----- */
  const color = colorById(part.attrs?.color);
  const material = materialById(part.attrs?.material);
  const specRows = [
    ['Type', part.category],
    ['Couleur', color ? h('span', { class: 'chip-inline' }, h('span', { class: ['swatch', color.hex === 'transparent' && 'swatch-clear'], style: { background: color.hex === 'transparent' ? '' : color.hex } }), ' ', color.label) : null],
    ['Matière', material?.label],
    ['Dimensions', part.attrs?.dims],
    ['Stock total', String(totalQty(part))],
    ['Seuil d’alerte', String(part.minQty || 0)],
    ['Dernier comptage', part.countedAt ? formatDate(part.countedAt) : null],
    ['Statut', part.obsolete ? 'Ne plus commander' : null],
  ].filter(([, v]) => v);
  const specs = h('dl', { class: 'specs' }, specRows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));

  /* ----- Fournisseurs ----- */
  const sources = (part.sources || []).filter((s) => s.supplierId || s.url || s.supplierRef);
  const sourcesBlock = sources.length
    ? h('div', { class: 'list' }, sources.map((s) => {
        const sup = repo.supplier(s.supplierId);
        return h('div', { class: 'source' },
          h('div', { class: 'source-head' },
            sup ? h('a', { href: `#/fournisseur/${sup.id}`, class: 'row-title' }, sup.name) : h('span', { class: 'row-title' }, 'Fournisseur non précisé'),
            s.price ? h('span', { class: 'num' }, `${Number(s.price).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`) : null
          ),
          s.supplierRef ? h('p', null, h('span', { class: 'muted' }, 'Réf. fournisseur : '), h('strong', null, s.supplierRef)) : null,
          s.leadTime ? h('p', { class: 'hint' }, `Délai habituel : ${s.leadTime}`) : null,
          h('div', { class: 'source-actions' },
            s.url ? h('a', { class: 'btn btn-sm', href: s.url, target: '_blank', rel: 'noopener' }, icon('link'), 'Page produit') : null,
            sup ? contactButtons(sup, { small: true, subject: `Commande : ${s.supplierRef || part.name}` }) : null
          )
        );
      }))
    : h('p', { class: 'hint' }, 'Où commander quand le stock est vide ? Ajoutez un fournisseur et sa référence en modifiant la fiche.');

  const moves = await repo.movements({ partId: id, limit: 8 });

  const remove = async () => {
    const ok = await confirmSheet('Supprimer la fiche ?', `« ${part.name} » et ses photos seront effacées de ce téléphone. L’historique des mouvements est conservé.`, { ok: 'Supprimer', danger: true });
    if (!ok) return;
    (part.photoIds || []).forEach(forgetPhoto);
    await repo.deletePart(id);
    toast('Fiche supprimée');
    navigate('#/pieces', { replace: true });
  };

  return h('div', null,
    topbar(part.name, {
      back: '#/pieces',
      actions: [
        photos.length ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Ajouter une photo', onclick: addPhoto }, icon('camera')) : null,
        h('a', { class: 'icon-btn', href: `#/piece/${id}/modifier`, 'aria-label': 'Modifier la fiche' }, icon('edit')),
      ].filter(Boolean),
    }),
    gallery,
    h('div', { class: 'part-head' },
      h('div', { class: 'row-tags' },
        stockPill(part),
        orderPill(part),
        part.category ? h('span', { class: 'pill pill-neutral' }, part.category) : null
      ),
      part.description ? h('p', null, part.description) : null
    ),
    section('Emplacement', [locations, stockActions, locs.length ? locator(locs.map((l) => l.casierId)) : null]),
    reorderBox ? section(null, reorderBox) : null,
    section('Références', refsBlock),
    section('Caractéristiques', specs),
    section('Machines compatibles', (part.machineIds || []).length ? machineChips(part.machineIds) : h('p', { class: 'hint' }, 'Aucune machine associée.')),
    section('Où commander', sourcesBlock),
    part.notes ? section('Notes', h('div', { class: 'list notes' }, part.notes)) : null,
    section('Mouvements', moves.length ? h('div', { class: 'list' }, moves.map((m) => movementRow(m, { showPart: false }))) : h('p', { class: 'hint' }, 'Aucun mouvement pour l’instant.')),
    section(null, h('div', { class: 'stack-sm' },
      rs == null ? h('button', { class: 'btn', type: 'button', onclick: async () => { await repo.setReorder(id, { state: 'todo', qty: suggestedOrderQty(part) }); toast('Ajoutée à la liste de commande'); rerender(); } }, icon('orders'), 'Ajouter à la liste de commande') : null,
      h('button', { class: 'btn btn-ghost-danger', type: 'button', onclick: remove }, icon('trash'), 'Supprimer la fiche')
    ))
  );
}
