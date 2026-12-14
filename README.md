# Casiers — pièces détachées

Application web pour téléphone qui gère les pièces de rechange rangées dans des casiers : retrouver une
pièce démontée (même cassée), savoir où elle est rangée et s'il en reste, suivre le stock et préparer les
commandes quand un casier se vide. Chaque casier a un code qui se lit sur le meuble : **A305** = étagère A,
niveau 3, casier 05.

Pas de compte, pas de serveur, pas d'abonnement, pas d'IA payante : tout tourne dans le téléphone.

## Les choix tranchés

| Question ouverte | Décision | Pourquoi |
|---|---|---|
| Mode d'identification | **Indexation + filtres guidés** (inscriptions, machine, secteur, mesures, mots-clés). Pas de photo à prendre ni de reconnaissance d'image, pas de filtre couleur ni de casier supposé. | Une pièce cassée ne ressemble plus à l'original ; la machine d'origine, les mesures et les inscriptions sont des indices plus fiables et gratuits. |
| Rôle de la photo | Sur les fiches seulement : la photo de la fiche s'affiche avec chaque candidat pour vérifier à l'œil. | Zéro coût d'analyse ; la personne garde le contrôle. |
| Classement des pièces | **Un secteur par pièce**, pris dans une liste que l'on tient soi-même (Plus → Secteurs, ou « Nouveau secteur » depuis une fiche). Plus de type, de couleur ni de matière : les anciennes valeurs restent dans les données mais ne sont plus affichées. | Le secteur correspond à l'organisation de l'atelier ; une liste fermée évite les doublons d'orthographe. |
| Étiquettes | **Planche A4 imprimée depuis le téléphone** (ou en PDF) : code du casier en gros, bandes de niveau, lettre d'étagère, étiquette par emplacement de pièce. Pas de QR code. | Aucun matériel spécial ; le code A305 se lit à distance, et sur iPhone l'appli installée ne partage pas ses données avec Safari, où un QR code s'ouvrirait. |
| Format | **Application web installable (PWA)**, hors-ligne, données dans le navigateur (IndexedDB). | Marche sur iPhone et Android, sans magasin d'applications ; utilisable au sous-sol sans réseau. |
| Nom des casiers | **Lettre + niveau + casier** : A305 = étagère A, niveau 3, 5ᵉ casier depuis la gauche (au 10ᵉ niveau : A1001). Lettres données dans l'ordre (A, B, C…), rien à nommer soi-même. 10 niveaux maximum par étagère, jusqu'à 20 casiers par niveau, et chaque niveau peut être divisé différemment. Niveau 1 en haut par défaut, réglable « en bas » pour toutes les étagères. | Le code se lit sans plan, comme un numéro de chambre d'hôtel : la lettre donne l'étagère, le chiffre suivant le niveau, les deux derniers le casier. |
| Anciens casiers numérotés | Convertis automatiquement au premier lancement : l'armoire « 5 colonnes de 10 » devient l'étagère A (10 niveaux de 5 casiers, ligne 1 = niveau 1). Chaque casier garde son contenu, et sa fiche rappelle son ancien numéro. | Rien à ressaisir ; la forme des étagères se règle ensuite. |
| Premier périmètre | Tout est livré : inventaire, recherche, identification, mouvements, ruptures, commandes, sauvegarde, import tableur. | La photo est facultative partout : on peut démarrer sans. |
| Seuil d'alerte | **0 par défaut** (alerte quand il n'en reste plus), réglable par pièce. | La plupart des pièces de rechange ne sont détenues qu'en un exemplaire ; un seuil à 1 les mettrait toutes « à commander ». |
| Cadre photo | Fond uni clair, lumière du jour, vue de dessus, + gros plan des inscriptions. **Gabarit A4 quadrillé** à imprimer (`gabarit.html`). | Des photos comparables entre elles, avec l'échelle visible. |

## Ce que fait l'appli

- **Identifier une pièce** (onglet central) : inscriptions lisibles (tolère les caractères usés ou mal
  lus : 0/O, 1/I… et les morceaux de référence), machine d'origine, secteur, mesures au pied à coulisse
  (tolérance 5 à 15 %), mots-clés. Les 3 candidats les plus probables s'affichent avec la photo
  de leur fiche, leur **casier**, leur **stock** et les **raisons** du classement. « C'est elle : sortir 1 »
  décrémente le stock. Pas trouvée : création de la fiche pré-remplie avec les critères.
- **Fiche pièce** : photos, secteur, références (champ libre, une par ligne, copiables), emplacements (plusieurs
  casiers possibles, avec précision « boîte bleue, au fond »), stock, seuil d'alerte, machines compatibles,
  caractéristiques, fournisseurs (réf., prix, lien, délai, appel/e-mail en un geste), notes, historique.
- **Stock** : − / + rapides avec annulation, sortie « pour une machine », ajout, déplacement entre casiers,
  **recomptage d'un casier** (les écarts sont tracés).
- **Étagères** : chaque étagère dessinée de face, niveaux numérotés, chaque casier avec son code, son
  nombre de références et ses alertes ; des miniatures pour passer d'une étagère à l'autre (aussi sur
  l'accueil). La fiche d'un casier affiche sa plaque (A | 3 | 05), sa place en toutes lettres (« 3ᵉ niveau en
  partant du haut, 5ᵉ casier en partant de la gauche ») et l'étagère avec ce casier allumé ; « Tout déplacer
  vers un autre casier » ; navigation casier par casier pour l'inventaire initial.
- **Nommer** sans toucher aux codes : un petit descriptif écrit à côté de l'étagère (« A · Électricité »), de
  chaque niveau (bande sur la planche) et de chaque casier (sous son code, crayon de la page du casier).
  Casiers → « Nommer l'étagère et ses niveaux ». Repris sur la page du casier et sur les étiquettes imprimées.
- **Régler les étagères** (Casiers → crayon) : ajouter l'étagère suivante (B, C…), choisir le nombre de
  niveaux et de casiers par niveau, ou niveau par niveau, avec l'aperçu des casiers créés et retirés. Un
  casier qui contient encore des pièces n'est jamais supprimé. Sens de numérotation des niveaux (haut ou bas).
- **Secteurs** (Plus → Secteurs) : la liste est la vôtre, à compléter, renommer ou élaguer ; retirer un
  secteur laisse ses pièces sans secteur. Filtre par secteur dans la liste des pièces.
- **Étiquettes à imprimer** (Casiers, fiche d'un casier, fiche d'une pièce, ou Plus) : planche A4 à la taille
  réelle, avec aperçu. Casiers (code en pochoir et contenu, 48 × 22 mm), lettre d'étagère et bande par niveau
  (« Niveau 3 · A301 à A305 »), et une étiquette par emplacement de pièce (nom, référence, secteur, casier ;
  64 × 30 mm) pour la boîte ou le sachet. Imprimer à 100 %, découper le long des pointillés.
- **Se repérer** : sur la fiche d'une pièce, ses casiers s'allument sur le dessin de l'étagère ; pour ranger,
  on choisit le casier en touchant l'étagère dessinée ; taper « A305 » dans la recherche ouvre le casier.
- **Commandes** : pièces à commander regroupées par fournisseur, message de commande prêt à envoyer
  (e-mail ou partage), « marquer commandée », puis **réception** qui remet en stock dans le bon casier.
- **Machines** : pièces compatibles, pièces utilisées sur la machine (historique de maintenance),
  identification pré-filtrée sur la machine.
- **Historique** de tous les mouvements.
- **Sauvegarde** complète (un fichier JSON avec les photos), **export/import tableur** CSV (Excel, LibreOffice,
  Google Sheets) avec modèle à télécharger (emplacements écrits « A305:4, B102:1 », les casiers absents sont
  ajoutés aux étagères, les secteurs inconnus rejoignent la liste), **données d'exemple** pour découvrir.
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
js/core/                     logique pure, testée : recherche/identification, stock, étagères et codes, CSV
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
- Historique de consommation par pièce pour ajuster les seuils automatiquement.
