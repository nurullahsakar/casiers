// Point d'entrée : charge les données, déclare les écrans, dessine la barre d'onglets.

import { repo } from './repo.js';
import { route, start, parseHash } from './router.js';
import { h, icon, toast } from './ui.js';
import { reorderState } from './core/stock.js';

import { homeView } from './views/home.js';
import { partsView } from './views/parts.js';
import { partView } from './views/part.js';
import { partFormView } from './views/part-form.js';
import { identifyView } from './views/identify.js';
import { casiersView, casierView, countView } from './views/casiers.js';
import { shelvesView, shelfEditView } from './views/shelf-settings.js';
import { machinesView, machineView, machineFormView } from './views/machines.js';
import { suppliersView, supplierView, supplierFormView } from './views/suppliers.js';
import { ordersView } from './views/orders.js';
import { historyView } from './views/history.js';
import { moreView, backupView, photoGuideView, applyTheme, storedTheme } from './views/more.js';
import { sectorsView } from './views/sectors.js';
import { labelsView } from './views/labels.js';

applyTheme(storedTheme());

route('/', homeView);
route('/pieces', partsView);
route('/piece/nouvelle', partFormView);
route('/piece/:id/modifier', partFormView);
route('/piece/:id', partView);
route('/identifier', identifyView);
route('/casiers/disposition', shelvesView); // ancienne adresse
route('/etageres', shelvesView);
route('/etagere/:letter', shelfEditView);
route('/casiers', casiersView);
route('/casier/:id/inventaire', countView);
route('/casier/:id', casierView);
route('/machines', machinesView);
route('/machine/nouvelle', machineFormView);
route('/machine/:id/modifier', machineFormView);
route('/machine/:id', machineView);
route('/fournisseurs', suppliersView);
route('/fournisseur/nouveau', supplierFormView);
route('/fournisseur/:id/modifier', supplierFormView);
route('/fournisseur/:id', supplierView);
route('/commandes', ordersView);
route('/historique', historyView);
route('/plus', moreView);
route('/plus/casiers', shelvesView); // ancienne adresse
route('/sauvegarde', backupView);
route('/guide-photo', photoGuideView);
route('/secteurs', sectorsView);
route('/etiquettes', labelsView);

const TABS = [
  { href: '#/', label: 'Accueil', icon: 'home', match: (p) => p === '/' },
  { href: '#/pieces', label: 'Pièces', icon: 'parts', match: (p) => p.startsWith('/piece') || p.startsWith('/casier') || p.startsWith('/etagere') || p.startsWith('/etiquettes') },
  { href: '#/identifier', label: 'Identifier', icon: 'identify', match: (p) => p.startsWith('/identifier'), main: true },
  { href: '#/commandes', label: 'Commandes', icon: 'orders', match: (p) => p.startsWith('/commandes') },
  { href: '#/plus', label: 'Plus', icon: 'more', match: (p) => /^\/(plus|machine|fournisseur|historique|sauvegarde|guide|secteurs)/.test(p) },
];

function drawTabbar() {
  const { path } = parseHash();
  const todo = repo.parts().filter((p) => reorderState(p) === 'todo').length;
  const nav = document.getElementById('tabbar');
  nav.replaceChildren(
    ...TABS.map((t) =>
      h('a', {
        href: t.href,
        class: ['tab', t.main && 'tab-main', t.match(path) && 'is-active'],
        'aria-current': t.match(path) ? 'page' : null,
      },
      h('span', { class: 'tab-icon' }, icon(t.icon), t.href === '#/commandes' && todo ? h('span', { class: 'badge', 'aria-label': `${todo} à commander` }, String(todo)) : null),
      h('span', { class: 'tab-label' }, t.label))
    )
  );
}

function mount({ node, keepScroll, y }) {
  const main = document.getElementById('main');
  main.replaceChildren(node);
  drawTabbar();
  if (keepScroll) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
  const title = node.querySelector?.('h1')?.textContent;
  document.title = title && title !== 'Casiers' ? `${title} – Casiers` : 'Casiers';
}

async function boot() {
  try {
    await repo.init();
  } catch (err) {
    document.getElementById('main').replaceChildren(
      h('div', { class: 'empty' },
        h('p', { class: 'empty-title' }, 'Stockage indisponible'),
        h('p', null, "Ce navigateur bloque le stockage local (navigation privée ?). Ouvrez l'appli dans un onglet normal."),
        h('p', { class: 'hint' }, String(err?.message || err))
      )
    );
    return;
  }
  repo.on(drawTabbar);
  start(mount);

  // Demande au navigateur de ne pas effacer les données en cas de manque de place.
  if (navigator.storage?.persist && !(await navigator.storage.persisted?.())) {
    navigator.storage.persist().catch(() => {});
  }

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            toast('Nouvelle version disponible', { action: 'Mettre à jour', onAction: () => worker.postMessage('skipWaiting'), duration: 12000 });
          }
        });
      });
    }).catch(() => {});
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
  }
}

boot();
