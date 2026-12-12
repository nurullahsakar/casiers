import { h, icon, field, toast, confirmSheet, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, partRow } from '../components.js';
import { reorderState } from '../core/stock.js';
import { plural } from '../core/text.js';
import { navigate, goBack } from '../router.js';

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : u ? `https://${u}` : '');

/** Boutons Appeler / E-mail / Site d'un fournisseur. */
export function contactButtons(sup, { small = false, subject = '', body = '' } = {}) {
  const cls = ['btn', small && 'btn-sm'];
  const mail = sup.email
    ? `mailto:${sup.email.replace(/\s+/g, '')}?subject=${encodeURIComponent(subject)}${body ? '&body=' + encodeURIComponent(body) : ''}`
    : null;
  return [
    sup.phone ? h('a', { class: cls, href: `tel:${sup.phone.replace(/[^\d+]/g, '')}` }, icon('phone'), 'Appeler') : null,
    mail ? h('a', { class: cls, href: mail }, icon('mail'), 'E-mail') : null,
    sup.website ? h('a', { class: cls, href: safeUrl(sup.website), target: '_blank', rel: 'noopener' }, icon('link'), 'Site') : null,
  ].filter(Boolean);
}

export function suppliersView() {
  const list = repo.suppliers();
  return h('div', null,
    topbar('Fournisseurs', { back: '#/plus', actions: [h('a', { class: 'icon-btn', href: '#/fournisseur/nouveau', 'aria-label': 'Ajouter un fournisseur' }, icon('plus'))] }),
    list.length
      ? h('div', { class: 'list' }, list.map((s) => {
          const parts = repo.partsForSupplier(s.id);
          const todo = parts.filter((p) => reorderState(p) === 'todo').length;
          return h('a', { class: 'link-row', href: `#/fournisseur/${s.id}` },
            icon('truck', 'link-row-icon'),
            h('span', { class: 'link-row-main' },
              h('span', { class: 'link-row-title' }, s.name),
              h('span', { class: 'row-sub' }, plural(parts.length, 'pièce référencée', 'pièces référencées'))
            ),
            todo ? h('span', { class: 'pill pill-bas' }, `${todo} à commander`) : null,
            icon('chevron', 'link-row-chevron')
          );
        }))
      : emptyState('Aucun fournisseur', 'Notez où commander chaque pièce : le jour où le casier est vide, tout est prêt.',
          h('a', { class: 'btn btn-primary', href: '#/fournisseur/nouveau' }, 'Ajouter un fournisseur'))
  );
}

export function supplierView({ id }) {
  const s = repo.supplier(id);
  if (!s) return h('div', null, topbar('Fournisseur introuvable', { back: '#/fournisseurs' }), emptyState('Ce fournisseur n’existe plus', null));
  const parts = repo.partsForSupplier(id);
  const remove = async () => {
    const ok = await confirmSheet('Supprimer le fournisseur ?', `Il sera retiré de ${plural(parts.length, 'fiche', 'fiches')}.`, { ok: 'Supprimer', danger: true });
    if (!ok) return;
    await repo.deleteSupplier(id);
    toast('Fournisseur supprimé');
    navigate('#/fournisseurs', { replace: true });
  };
  const info = [['Contact', s.contact], ['Téléphone', s.phone], ['E-mail', s.email], ['Site', s.website], ['N° client', s.customerNo]].filter(([, v]) => v);
  return h('div', null,
    topbar(s.name, { back: '#/fournisseurs', actions: [h('a', { class: 'icon-btn', href: `#/fournisseur/${id}/modifier`, 'aria-label': 'Modifier' }, icon('edit'))] }),
    h('div', { class: 'row-actions' }, contactButtons(s)),
    info.length ? section('Coordonnées', h('dl', { class: 'specs' }, info.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]))) : null,
    s.notes ? section('Notes', h('div', { class: 'list notes' }, s.notes)) : null,
    section(`Pièces référencées (${parts.length})`,
      parts.length
        ? h('div', { class: 'list' }, parts.map((p) => {
            const src = p.sources.find((x) => x.supplierId === id);
            return partRow(p, { extra: src?.supplierRef ? h('span', { class: 'pill pill-neutral' }, `Réf. ${src.supplierRef}`) : null });
          }))
        : h('p', { class: 'hint' }, 'Associez ce fournisseur depuis la fiche d’une pièce, rubrique « Où commander ».')),
    section(null, h('a', { class: 'btn btn-block', href: `#/commandes?fournisseur=${id}` }, icon('orders'), 'Voir les pièces à commander chez lui')),
    section(null, h('button', { class: 'btn btn-ghost-danger', type: 'button', onclick: remove }, icon('trash'), 'Supprimer le fournisseur'))
  );
}

export function supplierFormView({ id }) {
  const s = id ? repo.supplier(id) : { name: '' };
  if (!s) return h('div', null, topbar('Fournisseur introuvable', { back: '#/fournisseurs' }));
  const input = (key, attrs = {}) => h('input', { type: 'text', value: s[key] || '', autocomplete: 'off', ...attrs });
  const fields = {
    name: input('name', { required: true, placeholder: 'Ex. : Roulements Express' }),
    contact: input('contact', { placeholder: 'Nom de l’interlocuteur' }),
    phone: input('phone', { type: 'tel', inputmode: 'tel' }),
    email: input('email', { type: 'email', inputmode: 'email' }),
    website: input('website', { type: 'url', inputmode: 'url', placeholder: 'https://…' }),
    customerNo: input('customerNo', { placeholder: 'Utile pour commander par téléphone' }),
    notes: h('textarea', { value: s.notes || '', rows: 3, placeholder: 'Franco de port, horaires, remise…' }),
  };
  return h('div', null,
    topbar(id ? 'Modifier le fournisseur' : 'Nouveau fournisseur', { back: id ? `#/fournisseur/${id}` : '#/fournisseurs' }),
    h('form', {
      class: 'form',
      onsubmit: async (e) => {
        e.preventDefault();
        const name = fields.name.value.trim();
        if (!name) return toast('Donnez un nom au fournisseur');
        const saved = await repo.saveSupplier({ ...s, ...Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value.trim()])) });
        toast(id ? 'Fournisseur mis à jour' : 'Fournisseur ajouté');
        if (id) goBack(`#/fournisseur/${id}`);
        else navigate(`#/fournisseur/${saved.id}`, { replace: true });
      },
    },
    field('Nom *', fields.name),
    field('Interlocuteur', fields.contact),
    h('div', { class: 'grid-2' }, field('Téléphone', fields.phone), field('N° client', fields.customerNo)),
    field('E-mail', fields.email),
    field('Site web', fields.website),
    field('Notes', fields.notes),
    h('div', { class: 'form-footer' },
      h('button', { class: 'btn', type: 'button', onclick: () => goBack(id ? `#/fournisseur/${id}` : '#/fournisseurs') }, 'Annuler'),
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Enregistrer')))
  );
}
