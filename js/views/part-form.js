import { h, icon, field, stepper, chipGroup, toast, sheet, pickFile, emptyState } from '../ui.js';
import { repo } from '../repo.js';
import { topbar } from '../components.js';
import { thumb, processImage, forgetPhoto } from '../photo.js';
import { COLORS, MATERIALS, DEFAULT_CATEGORIES } from '../core/vocab.js';
import { navigate, goBack } from '../router.js';
import { takeIdentifyDraft } from './identify.js';

export function partFormView({ id }, query) {
  const existing = id ? repo.part(id) : null;
  if (id && !existing) {
    return h('div', null, topbar('Pièce introuvable', { back: '#/pieces' }), emptyState('Cette fiche n’existe plus', null));
  }
  const draft = !existing && query.depuis === 'identification' ? takeIdentifyDraft() : null;

  const part = existing
    ? structuredClone(existing)
    : {
        name: '',
        category: draft?.criteria.category || '',
        refs: draft?.criteria.ref || '',
        description: '',
        notes: '',
        attrs: {
          color: draft?.criteria.color || '',
          material: draft?.criteria.material || '',
          dims: draft?.criteria.dims || '',
        },
        locations: query.casier || draft?.criteria.casierId ? [{ casierId: query.casier || draft.criteria.casierId, qty: 1, spot: '' }] : [],
        minQty: 0,
        machineIds: query.machine ? [query.machine] : draft?.criteria.machineId ? [draft.criteria.machineId] : [],
        sources: [],
        photoIds: [],
      };
  part.attrs ||= {};
  part.locations ||= [];
  part.sources ||= [];
  part.machineIds ||= [];

  /* ----- Photos (les nouvelles ne sont écrites qu'à l'enregistrement) ----- */
  const photos = (part.photoIds || []).map((pid) => ({ id: pid }));
  if (draft?.photo) photos.push({ full: draft.photo.full, thumb: draft.photo.thumb });
  const removed = [];
  const strip = h('div', { class: 'photo-strip' });
  const drawPhotos = () => {
    strip.replaceChildren(
      ...photos.map((p, i) => {
        const box = p.id ? thumb(p.id, { size: 'lg' }) : h('div', { class: 'thumb thumb-lg' }, h('img', { src: (p.url ||= URL.createObjectURL(p.thumb)), alt: '' }));
        return h('div', { class: 'photo-slot' }, box,
          h('button', {
            class: 'icon-btn', type: 'button', 'aria-label': 'Retirer la photo',
            onclick: () => {
              const [gone] = photos.splice(i, 1);
              if (gone.id) removed.push(gone.id);
              drawPhotos();
            },
          }, icon('close'))
        );
      }),
      h('button', { class: 'photo-add', type: 'button', onclick: () => addPhoto(true) }, icon('camera'), 'Photo'),
      h('button', { class: 'photo-add', type: 'button', onclick: () => addPhoto(false) }, icon('image'), 'Galerie')
    );
  };
  const addPhoto = async (camera) => {
    const file = await pickFile('image/*', { capture: camera });
    if (!file) return;
    try {
      const { full, thumb: t, color } = await processImage(file);
      photos.push({ full, thumb: t });
      if (!part.attrs.color && color && color.share > 0.35) {
        part.attrs.color = color.id;
        colorChips.set(color.id);
        toast(`Couleur détectée : ${COLORS.find((c) => c.id === color.id)?.label}. Corrigez si besoin.`);
      }
      drawPhotos();
    } catch {
      toast('Cette image n’a pas pu être lue');
    }
  };
  drawPhotos();

  /* ----- Champs simples ----- */
  const name = h('input', { type: 'text', value: part.name, required: true, autocomplete: 'off', placeholder: 'Ex. : Roulement de broche' });
  const categories = [...new Set([...repo.categories(), ...DEFAULT_CATEGORIES])];
  const category = h('input', { type: 'text', value: part.category || '', list: 'cat-list', autocomplete: 'off', placeholder: 'Ex. : Roulement' });
  const catList = h('datalist', { id: 'cat-list' }, categories.map((c) => h('option', { value: c })));
  const refs = h('textarea', { value: part.refs || '', rows: 3, placeholder: '6204-2RS\nSKF 6204\nInscription moulée : 4471', autocapitalize: 'characters', spellcheck: false });
  const description = h('input', { type: 'text', value: part.description || '', placeholder: 'Ex. : côté poulie, derrière le carter', autocomplete: 'off' });
  const dims = h('input', { type: 'text', value: part.attrs.dims || '', placeholder: 'Ex. : Ø47 x Ø20 x 14 mm', autocomplete: 'off' });
  const notes = h('textarea', { value: part.notes || '', rows: 3, placeholder: 'Astuce de montage, pièce équivalente, etc.' });
  let minQty = Number(part.minQty) || 0;
  const minStep = stepper(minQty, { min: 0, onChange: (v) => (minQty = v), label: 'Seuil d’alerte' });
  const obsolete = h('input', { type: 'checkbox', checked: !!part.obsolete, id: 'f-obsolete' });

  const colorChips = chipGroup(COLORS, part.attrs.color || '', (v) => (part.attrs.color = v), { swatch: true, label: 'Couleur' });
  const materialChips = chipGroup(MATERIALS, part.attrs.material || '', (v) => (part.attrs.material = v), { label: 'Matière' });

  /* ----- Emplacements ----- */
  const locBox = h('div', { class: 'stack-sm' });
  const drawLocations = () => {
    locBox.replaceChildren(
      ...part.locations.map((loc, i) => {
        const sel = h('select', {
          'aria-label': 'Casier',
          value: loc.casierId,
          onchange: () => (loc.casierId = sel.value),
        }, repo.casiers().map((c) => h('option', { value: c.id }, `N° ${c.number}${c.label ? ' – ' + c.label : ''}`)));
        return h('div', { class: 'loc-line' },
          sel,
          stepper(loc.qty ?? 0, { min: 0, onChange: (v) => (loc.qty = v) }),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer cet emplacement', onclick: () => { part.locations.splice(i, 1); drawLocations(); } }, icon('trash')),
          h('input', { class: 'loc-spot', type: 'text', value: loc.spot || '', placeholder: 'Précision : boîte bleue, au fond…', 'aria-label': 'Précision sur l’emplacement', oninput: (e) => (loc.spot = e.target.value) })
        );
      }),
      h('button', {
        class: 'btn btn-sm', type: 'button',
        onclick: () => {
          const used = new Set(part.locations.map((l) => l.casierId));
          const next = repo.casiers().find((c) => !used.has(c.id)) || repo.casiers()[0];
          part.locations.push({ casierId: next.id, qty: 1, spot: '' });
          drawLocations();
        },
      }, icon('plus'), part.locations.length ? 'Ajouter un autre casier' : 'Indiquer le casier')
    );
  };
  drawLocations();

  /* ----- Machines ----- */
  const machineBox = h('div', { class: 'chips' });
  const drawMachines = () => {
    machineBox.replaceChildren(
      ...repo.machines().map((m) => {
        const on = part.machineIds.includes(m.id);
        return h('button', {
          type: 'button', class: ['chip', on && 'is-on'], 'aria-pressed': String(on),
          onclick: () => {
            part.machineIds = on ? part.machineIds.filter((x) => x !== m.id) : [...part.machineIds, m.id];
            drawMachines();
          },
        }, on ? icon('check') : null, m.name);
      }),
      h('button', {
        type: 'button', class: 'chip',
        onclick: async () => {
          const created = await quickCreate('Nouvelle machine', 'Nom de la machine', 'Ex. : Tour Cazeneuve HB 575', (n) => repo.findOrCreateMachine(n));
          if (created) {
            part.machineIds.push(created.id);
            drawMachines();
          }
        },
      }, icon('plus'), 'Nouvelle machine')
    );
  };
  drawMachines();

  /* ----- Fournisseurs ----- */
  const srcBox = h('div', { class: 'stack' });
  const drawSources = () => {
    srcBox.replaceChildren(
      ...part.sources.map((s, i) => {
        const sel = h('select', {
          'aria-label': 'Fournisseur',
          value: s.supplierId || '',
          onchange: async () => {
            if (sel.value === '__new') {
              const created = await quickCreate('Nouveau fournisseur', 'Nom du fournisseur', 'Ex. : Bearing Shop', (n) => repo.findOrCreateSupplier(n));
              s.supplierId = created?.id || s.supplierId || '';
              drawSources();
            } else s.supplierId = sel.value;
          },
        },
        h('option', { value: '' }, 'Choisir…'),
        repo.suppliers().map((x) => h('option', { value: x.id }, x.name)),
        h('option', { value: '__new' }, '+ Nouveau fournisseur'));
        const input = (key, attrs) => h('input', { ...attrs, value: s[key] ?? '', oninput: (e) => (s[key] = e.target.value) });
        return h('div', { class: 'fieldset' },
          h('div', { class: 'fieldset-head' },
            h('span', { class: 'field-label' }, `Fournisseur ${part.sources.length > 1 ? i + 1 : ''}`.trim()),
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer ce fournisseur', onclick: () => { part.sources.splice(i, 1); drawSources(); } }, icon('trash'))
          ),
          sel,
          h('div', { class: 'grid-2' },
            field('Réf. chez lui', input('supplierRef', { type: 'text', autocomplete: 'off', placeholder: 'Réf. catalogue' })),
            field('Prix unitaire (€)', input('price', { type: 'number', inputmode: 'decimal', step: '0.01', min: 0 }))
          ),
          field('Lien de commande', input('url', { type: 'url', inputmode: 'url', placeholder: 'https://…', autocomplete: 'off' })),
          field('Délai habituel', input('leadTime', { type: 'text', placeholder: 'Ex. : 48 h, 2 semaines', autocomplete: 'off' }))
        );
      }),
      h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { part.sources.push({ supplierId: '', supplierRef: '', price: '', url: '', leadTime: '' }); drawSources(); } },
        icon('plus'), 'Ajouter un fournisseur')
    );
  };
  drawSources();

  /* ----- Enregistrement ----- */
  const save = async (again) => {
    const nm = name.value.trim();
    if (!nm) {
      name.focus();
      toast('Donnez un nom à la pièce');
      return;
    }
    const newIds = [];
    for (const p of photos) {
      if (p.id) newIds.push(p.id);
      else newIds.push(await repo.addPhoto({ full: p.full, thumb: p.thumb }));
    }
    if (removed.length) {
      removed.forEach(forgetPhoto);
      await repo.deletePhotos(removed);
    }
    const merged = {
      ...part,
      name: nm,
      category: category.value.trim(),
      refs: refs.value.trim(),
      description: description.value.trim(),
      notes: notes.value.trim(),
      minQty,
      obsolete: obsolete.checked,
      attrs: { ...part.attrs, dims: dims.value.trim() },
      locations: dedupeLocations(part.locations),
      sources: part.sources
        .filter((s) => s.supplierId || s.supplierRef || s.url)
        .map((s) => ({ ...s, price: s.price === '' || s.price == null ? null : Number(s.price) })),
      photoIds: newIds,
    };
    const saved = await repo.savePart(merged);
    toast(existing ? 'Fiche mise à jour' : 'Pièce ajoutée');
    if (again) {
      const casier = saved.locations[0]?.casierId;
      navigate(`#/piece/nouvelle?${casier ? 'casier=' + casier + '&' : ''}t=${Date.now()}`, { replace: true });
    } else if (existing) goBack(`#/piece/${saved.id}`);
    else navigate(`#/piece/${saved.id}`, { replace: true });
  };

  const form = h('form', {
    class: 'form',
    onsubmit: (e) => {
      e.preventDefault();
      save(false);
    },
  },
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Photos'), strip,
      h('p', { class: 'hint' }, 'Pièce entière sur fond uni, puis gros plan sur les inscriptions. ', h('a', { href: '#/guide-photo' }, 'Conseils photo'))),
    field('Nom *', name),
    field('Type de pièce', category), catList,
    field('Références', refs, 'Une par ligne : référence fabricant, inscriptions gravées, numéro sur le schéma… Même partielles.'),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Rangement'), locBox),
    field('Seuil d’alerte', minStep, 'La pièce passe « à commander » quand le stock descend à ce nombre. À 0 : seulement quand il n’en reste plus.'),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Machines compatibles'), machineBox),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Couleur'), colorChips),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Matière'), materialChips),
    field('Dimensions', dims, 'Les mesures servent à retrouver une pièce cassée : tolérance de 5 à 15 %.'),
    field('Position sur la machine', description),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Où commander'), srcBox),
    field('Notes', notes),
    h('label', { class: 'kv list', for: 'f-obsolete' }, h('span', null, h('strong', null, 'Ne plus commander'), h('br'), h('span', { class: 'hint' }, 'Pièce obsolète : pas d’alerte de rupture.')), obsolete),
    existing ? null : h('button', { class: 'btn btn-block', type: 'button', onclick: () => save(true) }, icon('plus'), 'Enregistrer et en ajouter une autre'),
    h('div', { class: 'form-footer' },
      existing ? h('button', { class: 'btn', type: 'button', onclick: () => goBack(`#/piece/${id}`) }, 'Annuler') : null,
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Enregistrer')
    )
  );

  return h('div', null,
    topbar(existing ? 'Modifier la fiche' : 'Nouvelle pièce', {
      back: existing ? `#/piece/${id}` : '#/pieces',
      sub: draft ? 'Pré-remplie depuis l’identification' : query.casier ? `Rangée dans le casier ${repo.casier(query.casier)?.number ?? ''}` : null,
    }),
    form
  );
}

function dedupeLocations(locations) {
  const map = new Map();
  for (const l of locations) {
    if (!l.casierId) continue;
    const cur = map.get(l.casierId);
    if (cur) cur.qty = (Number(cur.qty) || 0) + (Number(l.qty) || 0);
    else map.set(l.casierId, { casierId: l.casierId, qty: Math.max(0, Number(l.qty) || 0), spot: (l.spot || '').trim() });
  }
  return [...map.values()];
}

export function quickCreate(title, label, placeholder, create) {
  const input = h('input', { type: 'text', placeholder, autocomplete: 'off', required: true });
  return sheet(title, (close) =>
    h('form', {
      class: 'stack',
      onsubmit: async (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) return;
        close(await create(v));
      },
    }, field(label, input), h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Créer'))
  );
}
