# Casiers — pièces détachées

Application web pour téléphone qui gère les pièces de rechange rangées dans les casiers numérotés :
retrouver une pièce démontée (même cassée), savoir où elle est rangée et s'il en reste, suivre le stock
et préparer les commandes quand un casier se vide.

Pas de compte, pas de serveur, pas d'abonnement, pas d'IA payante : tout tourne dans le téléphone.

## Les choix tranchés

| Question ouverte | Décision | Pourquoi |
|---|---|---|
| Mode d'identification | **Indexation + filtres guidés** (inscriptions, machine, type, mesures, matière, mots-clés). Pas de photo à prendre ni de reconnaissance d'image, pas de filtre couleur ni de casier supposé. | Une pièce cassée ne ressemble plus à l'original ; la machine d'origine, les mesures et les inscriptions sont des indices plus fiables et gratuits. |
| Rôle de la photo | Sur les fiches seulement : la photo de la fiche s'affiche avec chaque candidat pour vérifier à l'œil. La couleur dominante y est détectée dans le téléphone et notée sur la fiche, à titre descriptif. | Zéro coût d'analyse ; la personne garde le contrôle. |
| Format | **Application web installable (PWA)**, hors-ligne, données dans le navigateur (IndexedDB). | Marche sur iPhone et Android, sans magasin d'applications ; utilisable au sous-sol sans réseau. |
| Premier périmètre | Tout est livré : inventaire, recherche, identification, mouvements, ruptures, commandes, sauvegarde, import tableur. | La photo est facultative partout : on peut démarrer sans. |
| Seuil d'alerte | **0 par défaut** (alerte quand il n'en reste plus), réglable par pièce. | La plupart des pièces de rechange ne sont détenues qu'en un exemplaire ; un seuil à 1 les mettrait toutes « à commander ». |
| Cadre photo | Fond uni clair, lumière du jour, vue de dessus, + gros plan des inscriptions. **Gabarit A4 quadrillé** à imprimer (`gabarit.html`). | Des photos comparables entre elles, avec l'échelle visible. |

## Ce que fait l'appli

- **Identifier une pièce** (onglet central) : inscriptions lisibles (tolère les caractères usés ou mal
  lus : 0/O, 1/I… et les morceaux de référence), machine d'origine, type, mesures au pied à coulisse
  (tolérance 5 à 15 %), matière, mots-clés. Les 3 candidats les plus probables s'affichent avec la photo
  de leur fiche, leur **casier**, leur **stock** et les **raisons** du classement. « C'est elle : sortir 1 »
  décrémente le stock. Pas trouvée : création de la fiche pré-remplie avec les critères.
- **Fiche pièce** : photos, références (champ libre, une par ligne, copiables), emplacements (plusieurs
  casiers possibles, avec précision « boîte bleue, au fond »), stock, seuil d'alerte, machines compatibles,
  caractéristiques, fournisseurs (réf., prix, lien, délai, appel/e-mail en un geste), notes, historique.
- **Stock** : − / + rapides avec annulation, sortie « pour une machine », ajout, déplacement entre casiers,
  **recomptage d'un casier** (les écarts sont tracés).
- **Casiers** : le meuble en vue de face (alertes par tiroir), contenu de chaque casier, navigation
  casier par casier pour l'inventaire initial, bouton « Enregistrer et en ajouter une autre ».
- **Disposition de l'armoire** (Casiers → Disposition) : nombre de colonnes et de lignes (ex. 5 colonnes de
  10 casiers), numéros colonne par colonne ou ligne par ligne, création des casiers manquants, et
  déplacement d'un casier en deux touchers (le casier, puis sa vraie place). Les casiers déplacés à la main
  gardent leur place quand on agrandit la grille ; ceux qui n'y tiennent plus restent « hors de l'armoire ».
  La fiche d'un casier indique sa place (« Colonne 2, ligne 4 »).
- **Commandes** : pièces à commander regroupées par fournisseur, message de commande prêt à envoyer
  (e-mail ou partage), « marquer commandée », puis **réception** qui remet en stock dans le bon casier.
- **Machines** : pièces compatibles, pièces utilisées sur la machine (historique de maintenance),
  identification pré-filtrée sur la machine.
- **Historique** de tous les mouvements.
- **Sauvegarde** complète (un fichier JSON avec les photos), **export/import tableur** CSV (Excel, LibreOffice,
  Google Sheets) avec modèle à télécharger, **données d'exemple** pour découvrir.
- Thème clair/sombre, gros boutons utilisables avec des gants, fonctionne sans réseau.

## Essayer en local

```bash
npm start
```

Puis ouvrir http://localhost:8080. Pour l'ouvrir depuis un téléphone sur le même Wi-Fi :

```bash
npm run start:lan
```

L'adresse à taper sur le téléphone s'affiche dans le terminal. En HTTP simple sur le réseau local,
l'appli marche (photo comprise) mais ne peut pas s'installer ni fonctionner hors-ligne : il faut HTTPS
pour ça, d'où la mise en ligne ci-dessous.

## Mettre en ligne (gratuit, HTTPS)

Le dossier est un site statique : aucun build. N'importe quel hébergement statique convient.

- **GitHub Pages** : pousser le dossier dans un dépôt, puis *Settings → Pages → Deploy from a branch*.
- **Netlify Drop** : glisser le dossier sur https://app.netlify.com/drop.
- **Cloudflare Pages** : dépôt Git ou envoi direct du dossier.

Ensuite, sur le téléphone : ouvrir l'adresse, puis *Partager → Sur l'écran d'accueil* (iPhone) ou
*menu → Installer l'application* (Android).

À chaque nouvelle version mise en ligne, l'appli se met à jour d'elle-même au prochain lancement avec réseau.

## Où sont les données ?

Dans le navigateur du téléphone (IndexedDB), et nulle part ailleurs. Conséquences :

- **Installez l'appli sur l'écran d'accueil.** Sur iPhone, Safari peut effacer les données d'un site non
  installé et non ouvert depuis 7 jours ; une appli installée n'est pas concernée.
- **Faites des sauvegardes** (Plus → Sauvegarde) et rangez le fichier dans Drive, iCloud ou un e-mail.
  L'accueil rappelle de le faire au bout de 14 jours. La même sauvegarde sert à passer sur un nouveau téléphone.
- Chaque téléphone a ses propres données : l'appli est pensée pour une personne. Pour partager le stock à
  plusieurs, il faudra une synchronisation (voir « Suites possibles »).

## Structure du code

```
index.html, css/app.css      coquille et identité visuelle
sw.js, manifest.webmanifest  hors-ligne et installation
gabarit.html                 gabarit photo A4 à imprimer
js/core/                     logique pure, testée : recherche/identification, stock, couleur, CSV
js/db.js, js/repo.js         stockage IndexedDB et opérations (mouvements, commandes…)
js/views/                    écrans
js/photo.js                  réduction des photos (≈ 150 Ko), vignettes, visionneuse
js/backup.js                 sauvegarde JSON, export/import tableur
tests/                       tests (node --test)
```

```bash
npm test
```

## Suites possibles

- Synchronisation entre plusieurs téléphones (petit back-end ou stockage partagé).
- Étiquettes QR collées sur les casiers pour ouvrir directement leur contenu.
- Historique de consommation par pièce pour ajuster les seuils automatiquement.
