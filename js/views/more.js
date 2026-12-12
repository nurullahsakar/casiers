import { h, icon, toast, confirmSheet, sheet, downloadBlob, pickFile, formatDate } from '../ui.js';
import { repo } from '../repo.js';
import { topbar, section, linkRow } from '../components.js';
import { plural } from '../core/text.js';
import { rerender, navigate } from '../router.js';
import { exportJSON, readBackup, restoreJSON, exportCSV, csvTemplate, prepareCSVImport } from '../backup.js';
import { loadDemo } from '../demo.js';

const THEME_KEY = 'casiers:theme';

export function applyTheme(value) {
  const root = document.documentElement;
  if (value === 'light' || value === 'dark') root.dataset.theme = value;
  else delete root.dataset.theme;
}

export function storedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export async function moreView() {
  const stats = repo.stats();
  const theme = storedTheme();
  const themeSel = h('select', {
    value: theme,
    onchange: () => {
      try {
        localStorage.setItem(THEME_KEY, themeSel.value);
      } catch {
        /* préférence non mémorisée */
      }
      applyTheme(themeSel.value);
    },
  }, h('option', { value: 'auto' }, 'Comme le téléphone'), h('option', { value: 'light' }, 'Clair'), h('option', { value: 'dark' }, 'Sombre'));

  let storage = null;
  try {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    if (est) storage = `${(est.usage / 1048576).toFixed(1)} Mo utilisés${persisted ? ', protégés contre l’effacement automatique' : ''}`;
  } catch {
    /* non disponible */
  }

  return h('div', null,
    topbar('Plus'),
    h('div', { class: 'list' },
      linkRow('#/machines', 'machine', 'Machines', plural(stats.machines, 'machine', 'machines')),
      linkRow('#/fournisseurs', 'truck', 'Fournisseurs', plural(stats.suppliers, 'fournisseur', 'fournisseurs')),
      linkRow('#/casiers', 'grid', 'Casiers', plural(stats.casiers, 'casier', 'casiers')),
      linkRow('#/historique', 'history', 'Historique des mouvements', 'Sorties, ajouts, réceptions, comptages')
    ),
    section('Données', h('div', { class: 'list' },
      linkRow('#/sauvegarde', 'download', 'Sauvegarde et tableur', repo.meta('lastExport') ? `Dernière sauvegarde le ${formatDate(repo.meta('lastExport'))}` : 'Aucune sauvegarde pour l’instant'),
      linkRow('#/guide-photo', 'camera', 'Bien photographier les pièces', 'Fond, lumière, gabarit à imprimer'),
      linkRow('#/plus/casiers', 'edit', 'Gérer les casiers', 'Disposition, noms, ajout, retrait')
    )),
    section('Affichage', h('div', { class: 'list' }, h('div', { class: 'kv' }, h('label', { for: 'theme' }, 'Thème'), Object.assign(themeSel, { id: 'theme', style: 'width:auto' })))),
    section('À propos', h('div', { class: 'list notes' },
      h('p', null, 'Les données restent dans ce téléphone : pas de compte, pas de serveur, pas d’abonnement. Pensez à faire une sauvegarde de temps en temps.'),
      h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Pour l’installer : menu du navigateur, puis « Ajouter à l’écran d’accueil ». Elle fonctionne ensuite sans réseau.'),
      storage ? h('p', { class: 'hint', style: { marginTop: '8px' } }, `Stockage : ${storage}.`) : null
    )),
    section(null, h('button', {
      class: 'btn btn-ghost-danger btn-block', type: 'button',
      onclick: async () => {
        const ok = await confirmSheet('Tout effacer ?', 'Toutes les pièces, photos, machines, fournisseurs et mouvements seront supprimés de ce téléphone. Faites une sauvegarde avant si besoin.', { ok: 'Tout effacer', danger: true });
        if (!ok) return;
        await repo.replaceAll({});
        toast('Données effacées');
        navigate('#/', { replace: true });
      },
    }, icon('trash'), 'Effacer toutes les données'))
  );
}

export function backupView() {
  const last = repo.meta('lastExport');
  const busy = (btn, fn) => async () => {
    btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      toast(e?.message || 'L’opération a échoué');
    } finally {
      btn.disabled = false;
    }
  };

  const saveBtn = h('button', { class: 'btn btn-primary btn-block', type: 'button' }, icon('download'), 'Télécharger la sauvegarde');
  saveBtn.onclick = busy(saveBtn, async () => {
    const { blob, filename } = await exportJSON();
    const file = new File([blob], filename, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ files: [file], title: 'Sauvegarde Casiers' });
        toast('Sauvegarde prête');
        return rerender();
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    downloadBlob(blob, filename);
    toast('Sauvegarde téléchargée');
    rerender();
  });

  const restoreBtn = h('button', { class: 'btn btn-block', type: 'button' }, icon('upload'), 'Restaurer une sauvegarde');
  restoreBtn.onclick = busy(restoreBtn, async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const data = await readBackup(file);
    const ok = await confirmSheet('Remplacer les données ?',
      `La sauvegarde du ${formatDate(data.exportedAt)} contient ${plural(data.parts.length, 'pièce', 'pièces')}. Elle remplacera tout ce qui est dans ce téléphone.`,
      { ok: 'Restaurer', danger: true });
    if (!ok) return;
    await restoreJSON(data);
    toast('Sauvegarde restaurée');
    navigate('#/', { replace: true });
  });

  const csvBtn = h('button', { class: 'btn btn-block', type: 'button', disabled: !repo.parts().length }, icon('table'), 'Exporter l’inventaire (tableur)');
  csvBtn.onclick = busy(csvBtn, async () => {
    const { blob, filename } = exportCSV();
    downloadBlob(blob, filename);
  });

  const importBtn = h('button', { class: 'btn btn-block', type: 'button' }, icon('upload'), 'Importer un tableur (CSV)');
  importBtn.onclick = busy(importBtn, async () => {
    const file = await pickFile('.csv,text/csv,text/plain');
    if (!file) return;
    const prep = await prepareCSVImport(file);
    if (!prep.count) {
      toast(prep.errors[0] || 'Aucune ligne importable');
      return;
    }
    const go = await sheet('Importer le tableur', (close) =>
      h('div', { class: 'stack' },
        h('p', null, `${plural(prep.count, 'ligne', 'lignes')} à importer, dont ${plural(prep.updates, 'fiche existante mise à jour', 'fiches existantes mises à jour')} (même nom).`),
        prep.unknownCasiers.length ? h('p', { class: 'hint' }, `Casiers créés : ${prep.unknownCasiers.join(', ')}.`) : null,
        prep.errors.length ? h('div', { class: 'list notes hint' }, prep.errors.slice(0, 6).join('\n')) : null,
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Annuler'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => close(true) }, 'Importer'))
      )
    );
    if (!go) return;
    const { created, updated } = await prep.apply();
    toast(`${plural(created, 'pièce créée', 'pièces créées')}, ${plural(updated, 'mise à jour', 'mises à jour')}`);
    navigate('#/pieces', { replace: true });
  });

  const tplBtn = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const { blob, filename } = csvTemplate(); downloadBlob(blob, filename); } }, icon('download'), 'Télécharger le modèle');

  return h('div', null,
    topbar('Sauvegarde et tableur', { back: '#/plus' }),
    section('Sauvegarde complète', h('div', { class: 'stack' },
      h('p', { class: 'lead' }, 'Un fichier unique avec les fiches, photos, machines, fournisseurs et l’historique. Rangez-le dans votre Drive, iCloud ou envoyez-le-vous par e-mail.'),
      h('p', { class: 'hint' }, last ? `Dernière sauvegarde : ${formatDate(last, { time: true })}.` : 'Aucune sauvegarde faite depuis ce téléphone.'),
      saveBtn,
      restoreBtn,
      h('p', { class: 'hint' }, 'La restauration sert aussi à passer sur un nouveau téléphone.')
    )),
    section('Tableur', h('div', { class: 'stack' },
      h('p', { class: 'lead' }, 'Pour démarrer l’inventaire depuis un fichier existant, ou pour imprimer l’état du stock. Colonnes reconnues : Nom, Type, Références, Emplacements (« 3:4, 7:1 » = casier:quantité) ou Casier + Quantité, Seuil d’alerte, Machines, Couleur, Matière, Dimensions, Fournisseur, Réf. fournisseur, Prix, Lien commande, Notes.'),
      csvBtn,
      importBtn,
      tplBtn
    )),
    !repo.parts().length
      ? section('Essayer l’appli', h('div', { class: 'stack' },
          h('p', { class: 'lead' }, 'Charge une vingtaine de pièces fictives réparties dans les casiers, avec machines et fournisseurs.'),
          h('button', { class: 'btn btn-block', type: 'button', onclick: async () => { await loadDemo(); toast('Exemples chargés'); navigate('#/', { replace: true }); } }, 'Charger les exemples')))
      : null
  );
}

export function casiersSettingsView() {
  const list = repo.casiers();
  const add = async () => {
    const max = Math.max(0, ...list.map((c) => Number(c.number) || 0));
    await repo.saveCasier({ number: max + 1, label: '', notes: '' });
    toast(`Casier ${max + 1} ajouté`);
    rerender();
  };
  return h('div', null,
    topbar('Gérer les casiers', { back: '#/plus', sub: 'Numéro et nom affichés sur les étiquettes' }),
    h('div', { class: 'list', style: { marginBottom: '14px' } },
      linkRow('#/casiers/disposition', 'grid', 'Disposition de l’armoire', (({ cols, rows }) => `${cols} colonne${cols > 1 ? 's' : ''} × ${rows} ligne${rows > 1 ? 's' : ''}, place de chaque casier`)(repo.layout()))
    ),
    h('div', { class: 'list' }, list.map((c) => {
      const count = repo.partsInCasier(c.id).length;
      const label = h('input', { type: 'text', value: c.label || '', placeholder: 'Nom (facultatif)', 'aria-label': `Nom du casier ${c.number}`, autocomplete: 'off' });
      label.addEventListener('change', async () => {
        await repo.saveCasier({ ...c, label: label.value.trim() });
        toast(`Casier ${c.number} renommé`);
      });
      return h('div', { class: 'count-row', style: { gridTemplateColumns: 'auto 1fr auto' } },
        h('span', { class: 'ctag ctag-lg' }, h('span', { class: 'ctag-num' }, String(c.number))),
        h('div', { class: 'stack-sm' }, label, h('span', { class: 'hint' }, count ? plural(count, 'référence', 'références') : 'Vide')),
        h('button', {
          class: 'icon-btn', type: 'button', 'aria-label': `Retirer le casier ${c.number}`, disabled: count > 0,
          title: count ? 'Videz le casier avant de le retirer' : null,
          onclick: async () => {
            const ok = await confirmSheet(`Retirer le casier ${c.number} ?`, 'Il est vide : il disparaîtra simplement de la liste.', { ok: 'Retirer', danger: true });
            if (!ok) return;
            await repo.deleteCasier(c.id);
            rerender();
          },
        }, icon('trash'))
      );
    })),
    h('button', { class: 'btn btn-block', type: 'button', style: { marginTop: '14px' }, onclick: add }, icon('plus'), 'Ajouter un casier'),
    h('p', { class: 'hint', style: { marginTop: '10px' } }, 'Un casier ne peut être retiré que vide : déplacez d’abord ses pièces depuis leur fiche.')
  );
}

export function photoGuideView() {
  const tip = (title, text) => h('li', null, h('strong', null, title), ' ', text);
  return h('div', null,
    topbar('Bien photographier', { back: '#/plus', sub: 'Des photos comparables, sans matériel particulier' }),
    h('figure', { class: 'guide-figure' },
      h('div', { html: `<svg viewBox="0 0 320 200" role="img" aria-label="Pièce posée au centre d'une feuille quadrillée, téléphone tenu à plat au-dessus">
        <rect x="40" y="40" width="240" height="150" rx="4" fill="var(--label)" stroke="var(--frame)" stroke-width="2"/>
        <g stroke="var(--line)" stroke-width="1">${Array.from({ length: 11 }, (_, i) => `<line x1="${40 + i * 24}" y1="40" x2="${40 + i * 24}" y2="190"/>`).join('')}${Array.from({ length: 6 }, (_, i) => `<line x1="40" y1="${40 + i * 30}" x2="280" y2="${40 + i * 30}"/>`).join('')}</g>
        <circle cx="160" cy="118" r="30" fill="var(--frame)"/><circle cx="160" cy="118" r="13" fill="var(--label)"/>
        <rect x="52" y="176" width="96" height="6" fill="var(--ink)"/><text x="52" y="172" font-size="10" fill="var(--ink)" font-family="sans-serif">10 cm</text>
        <rect x="128" y="2" width="64" height="26" rx="5" fill="var(--bleu)"/><circle cx="160" cy="15" r="6" fill="var(--label)"/>
        <path d="M160 30 V80" stroke="var(--bleu)" stroke-width="2" stroke-dasharray="4 4"/>
      </svg>` }),
      h('figcaption', { class: 'hint' }, 'Pièce à plat au centre du gabarit, téléphone parallèle à la table, sans flash.')
    ),
    section('Le cadre', h('ol', { class: 'guide-list' },
      tip('Fond uni et clair.', 'Une feuille blanche, ou mieux le gabarit quadrillé ci-dessous. L’appli repère mieux la couleur de la pièce.'),
      tip('Lumière du jour, sans flash.', 'Le flash crée des reflets sur le métal et cache les gravures.'),
      tip('Vue de dessus, pièce entière.', 'Le téléphone à plat, à hauteur constante (environ 30 cm) : les photos se comparent entre elles.'),
      tip('Puis un gros plan des inscriptions.', 'Références, marquages moulés, étiquettes : notez-les aussi en texte dans la fiche.'),
      tip('Une échelle dans l’image.', 'Le quadrillage de 1 cm du gabarit ou une règle donne la taille d’un coup d’œil.')
    )),
    section('Gabarit à imprimer', h('div', { class: 'stack' },
      h('p', { class: 'lead' }, 'Une feuille A4 quadrillée au centimètre avec une échelle de 10 cm. Plastifiez-la et laissez-la sur l’établi.'),
      h('a', { class: 'btn btn-block', href: 'gabarit.html', target: '_blank', rel: 'noopener' }, icon('ruler'), 'Ouvrir le gabarit A4')
    )),
    section('Pour une pièce cassée', h('div', { class: 'list notes' },
      'Photographiez les morceaux côte à côte, mesurez ce qui reste mesurable (diamètres, entraxes, épaisseurs) et notez les inscriptions même partielles. Dans l’assistant, la machine d’origine et les mesures comptent plus que l’aspect.'
    ))
  );
}

