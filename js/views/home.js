import { h, icon, relativeDays, formatDate } from '../ui.js';
import { repo } from '../repo.js';
import { section } from '../components.js';
import { reorderState, stockStatus } from '../core/stock.js';
import { plural } from '../core/text.js';
import { casierCode } from '../core/shelves.js';
import { shelfStrip, occupancy } from './shelves.js';
import { movementRow } from './history.js';
import { navigate } from '../router.js';
import { loadDemo } from '../demo.js';

export async function homeView() {
  const parts = repo.parts();
  const stats = repo.stats();

  const search = h('form', {
    class: 'searchbar',
    role: 'search',
    onsubmit: (e) => {
      e.preventDefault();
      const q = input.value.trim();
      navigate(`#/pieces${q ? '?q=' + encodeURIComponent(q) : ''}`);
    },
  });
  const input = h('input', {
    type: 'search',
    name: 'q',
    placeholder: 'Nom, référence, machine, casier…',
    'aria-label': 'Rechercher une pièce',
    enterkeyhint: 'search',
    autocomplete: 'off',
  });
  search.append(icon('search'), input);

  const todo = parts.filter((p) => reorderState(p) === 'todo');
  const ruptures = todo.filter((p) => stockStatus(p) === 'rupture').length;
  const ordered = parts.filter((p) => reorderState(p) === 'ordered');

  const alerts = [];
  if (todo.length) {
    alerts.push(
      h('a', { class: ['alert-row', ruptures && 'is-red'], href: '#/commandes' },
        icon('alert'),
        h('span', { class: 'grow' },
          h('strong', null, `${plural(todo.length, 'pièce', 'pièces')} à commander`),
          h('span', { class: 'hint' }, ruptures ? `dont ${plural(ruptures, 'en rupture', 'en rupture')}` : 'Stock au niveau du seuil d’alerte')
        ),
        icon('chevron')
      )
    );
  }
  if (ordered.length) {
    alerts.push(
      h('a', { class: 'alert-row is-blue', href: '#/commandes?onglet=en-cours' },
        icon('truck'),
        h('span', { class: 'grow' },
          h('strong', null, `${plural(ordered.length, 'commande', 'commandes')} en attente`),
          h('span', { class: 'hint' }, 'À réceptionner à l’arrivée')
        ),
        icon('chevron')
      )
    );
  }
  const lastBackup = repo.meta('lastExport');
  const days = relativeDays(lastBackup);
  if (parts.length >= 5 && (days == null || days > 14)) {
    alerts.push(
      h('a', { class: 'alert-row', href: '#/sauvegarde' },
        icon('download'),
        h('span', { class: 'grow' },
          h('strong', null, 'Faire une sauvegarde'),
          h('span', { class: 'hint' }, lastBackup ? `Dernière le ${formatDate(lastBackup)}` : 'Les données ne sont que dans ce téléphone')
        ),
        icon('chevron')
      )
    );
  }

  const onboarding = !parts.length
    ? section('Pour commencer', h('div', { class: 'empty' },
        h('p', { class: 'empty-title' }, 'Le stock est vide'),
        h('p', null, 'Décrivez d’abord vos étagères (niveaux, casiers par niveau), puis faites l’inventaire casier par casier : ouvrez un casier, ajoutez chaque pièce avec une photo et ses références. Ou importez un tableur existant.'),
        h('div', { class: 'row-actions', style: { width: '100%' } },
          h('a', { class: 'btn btn-primary', href: '#/etageres' }, 'Décrire mes étagères'),
          h('a', { class: 'btn', href: repo.casiers()[0] ? `#/casier/${repo.casiers()[0].id}` : '#/casiers' }, `Commencer par ${repo.casiers()[0] ? casierCode(repo.casiers()[0]) : 'un casier'}`)
        ),
        h('a', { class: 'btn btn-block', href: '#/sauvegarde' }, 'Importer un tableur'),
        h('button', {
          class: 'btn btn-block',
          type: 'button',
          onclick: async () => {
            await loadDemo();
            navigate('#/', { replace: true });
          },
        }, 'Essayer avec des pièces d’exemple')
      ))
    : null;

  const moves = await repo.movements({ limit: 4 });

  return h('div', null,
    h('header', { class: 'home-head' },
      h('h1', { class: 'wordmark' }, 'Casiers'),
      h('p', { class: 'home-stats' },
        plural(stats.parts, 'pièce', 'pièces'), h('br'), plural(stats.casiers, 'casier', 'casiers'))
    ),
    h('div', { class: 'stack' },
      h('a', { class: 'identify-cta', href: '#/identifier' },
        icon('identify'),
        h('strong', null, 'Identifier une pièce'),
        h('span', null, 'Inscriptions, machine, mesures : l’appli propose les pièces probables et leur casier.')
      ),
      search,
      alerts.length ? h('div', { class: 'alerts' }, alerts) : null
    ),
    onboarding,
    section('Les étagères', shelfStrip({ occ: occupancy(), href: (l) => `#/casiers?etagere=${l}` }), {
      action: h('a', { href: '#/casiers' }, 'Vue détaillée'),
    }),
    moves.length
      ? section('Derniers mouvements', h('div', { class: 'list' }, moves.map(movementRow)), {
          action: h('a', { href: '#/historique' }, 'Historique'),
        })
      : null
  );
}
