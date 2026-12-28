# Combats de boss : fiche du système

Fiche de référence pour un MJ, une IA ou un nouveau contributeur. État : v2.21.0.

## En bref

- Un boss annonce ses grandes attaques un tour à l'avance. Les cases dangereuses se hachurent, et les héros ont un tour pour bouger.
- L'outil calcule les cases, lance les dés et liste les héros touchés. **Le MJ valide toujours** avant que les PV changent.
- Un combat a deux phases. La seconde commence à la moitié des PV et apporte de nouvelles attaques.
- Tout se fait à la souris, au doigt ou au clavier, sur ordinateur ou depuis « Diriger » au téléphone.

## Mener un combat

1. Ouvrir « Combat de boss » dans le menu Campagne, ou « Boss » dans « Diriger ».
2. Choisir le boss et la difficulté. PV, CA, bonus et DD restent modifiables.
3. « Poser sur la carte », ou « Créer son arène » : une nouvelle scène avec ses murs, ses refuges et le boss. Les héros y arrivent quand vous l'ouvrez.
4. Lancer l'initiative.
5. Au tour du boss, choisir une attaque dans son panneau, viser, puis « Attaquer » ou « Annoncer ».

Au tour suivant du boss, « Résoudre » fait tomber l'attaque annoncée. Pour chaque héros : « Raté », « Réussi » ou « Épargné », puis « Appliquer les dégâts ». Si un héros n'a pas joué depuis l'annonce, le panneau le signale.

## Règles

- **Un tour de boss :** une action. Résoudre une attaque annoncée la remplace.
- **Attaque majeure :** demande un combat lancé. Une fois annoncée, sa zone ne bouge plus.
- **Action légendaire :** une au plus entre deux tours du boss, juste après le tour d'un héros. Aucune en Découverte.
- **Changement de phase :** un coup ne traverse pas la moitié des PV. Le surplus est perdu et affiché au MJ, l'attaque annoncée est annulée.
- **Annulation automatique :** boss vaincu, endormi, déplacé, retiré, ou combat terminé.
- **Annuler :** `Ctrl + Z` reprend une annonce, une attaque, des dégâts et un changement de phase.
- Un seul boss par scène.

| Difficulté | PV | Action légendaire |
| :--- | :--- | :--- |
| Découverte | 75 % | Non |
| Standard | 100 % | Oui |
| Difficile | 120 % | Oui |

Une sauvegarde réussie réduit les dégâts de moitié. « Épargné » les annule. Une attaque contre la CA lance le d20 du boss ; le MJ peut corriger.

## Brasecime, le dragon des remparts

140 PV, CA 16, bonus +7, DD 15. Son souffle s'arrête aux murs. Contre la fournaise, il faut atteindre un refuge.

| Attaque | Phase | Zone | Contre | Dégâts |
| :--- | :--- | :--- | :--- | :--- |
| Griffe | 1 et 2 | Un héros à 2 cases | CA | 2d6+3 perforants |
| Souffle des braises | 1 et 2, annoncée | Cône de 8 cases, 90° | Dextérité | 3d6 feu |
| Revers de queue | 1 et 2, légendaire | Secteur de 3 cases, 140°, après un héros au contact | Dextérité | 1d6+2 contondants |
| Passage rasant | 2, annoncée | Couloir de 12 × 3 cases | Dextérité | 3d6+2 contondants |
| Fournaise des remparts | 2, annoncée | Toute l'arène, sauf les refuges | Dextérité | 4d6 feu |

- L'arène est un carré de 18 cases. « Refuges et arène » la recentre et pose les refuges, case par case.
- La fournaise demande au moins un refuge libre, puis trois tours avant de resservir. L'outil prévient si un héros est à plus d'un déplacement d'un refuge.
- Le passage rasant ne déplace pas le pion.
- **Sa carte :** « La cour des remparts », trois abris de quatre cases derrière un pan de mur.

## Gardien de Basalte, le colosse aux runes

155 PV, CA 16, bonus +7, DD 15. Il faut frapper ses flancs.

| Attaque | Phase | Zone | Contre | Dégâts |
| :--- | :--- | :--- | :--- | :--- |
| Poing de pierre | 1 et 2 | Un héros à 2 cases | CA | 2d8+3 contondants |
| Fracas du rempart | 1 et 2, annoncée | Cône de 6 cases, 90° | Dextérité | 3d6+2 contondants |
| Rebond runique | 1 et 2, légendaire | Un héros à 3 cases, après une frappe sur sa garde | CA | 1d6+2 force |
| Croix de fractures | 2, annoncée | Croix, bras de 5 cases, centre à 6 cases | Dextérité | 3d6 contondants |
| Couronne de séisme | 2, annoncée | Anneau de 2 à 6 cases | Dextérité | 4d6 contondants |

- **Garde :** un quart de tour devant lui réduit les coups de moitié. En phase 2, l'arrière aussi. Deux arcs clairs la montrent autour du pion.
- Le fracas et la croix tournent sa garde vers leur cible.
- « Dégâts au boss » calcule la réduction selon le héros choisi. « Sans direction » convient à une zone. Corriger les PV du pion à la main ne réduit rien.
- **Sa carte :** « Le temple de basalte », 15 × 15 cases et quatre piliers.

## Ce que voit chacun

| | MJ | Joueur qui voit le boss | Joueur qui ne le voit pas |
| :--- | :--- | :--- | :--- |
| Barre de vie | Phase et PV | Phase, sans chiffre | Rien |
| Zone annoncée | Entière | Les cases qu'il voit | Les cases qu'il voit, sans nom |
| Dés, CA, DD, recharge | Oui | Non | Non |

La barre montre les PV aux joueurs si la campagne affiche ceux des créatures. L'écran de table suit les mêmes règles qu'un joueur. Avec les secrets gardés sur le téléphone, le boss se dirige seulement depuis ce téléphone.

## Accessibilité

- Une zone a toujours des hachures et un contour ; un refuge, un toit et un pointillé. Jamais la couleur seule.
- Les annonces sont lues par un lecteur d'écran. « Pions » donne les bornes de la zone et les héros qui s'y trouvent.
- Animations coupées : contour, symbole et nom pendant deux secondes. Aucune attaque ne secoue la carte ni ne remplit l'écran d'un éclat.

## Ce que le système ne fait pas

- Lancer les sauvegardes des joueurs, ou jouer le boss à la place du MJ.
- Détruire un abri, ou déplacer le pion d'un boss.
- Créer un nouveau boss : seuls les chiffres se modifient.

Les chiffres n'ont pas encore été éprouvés en partie : ajustez les PV et la difficulté selon votre groupe.

## Où le trouver dans le code

| Fichier | Rôle |
| :--- | :--- |
| `public/js/shared/bosses.js` | Catalogue, zones, garde et refus : le même calcul au serveur et dans le navigateur |
| `src/rules/bosses.js` | Phases, tours, annulations, lecture d'une partie, ce que chacun peut savoir |
| `src/state/bosses.js`, `src/sockets/boss.handler.js` | Commandes du MJ |
| `public/js/features/boss-ui.js` | Catalogue, panneau, visée, barre et zones au sol |
| `public/js/features/boss-fx.js` | Dix animations et deux changements de phase |
| `src/data/bosses/`, `scripts/draw-example-maps.js` | Les arènes et leur dessin |
| `test/bosses.test.js`, `test/e2e/boss.spec.js` | Tests |
