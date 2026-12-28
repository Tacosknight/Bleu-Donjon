# Système de sorts de Bleu Donjon

Fiche de référence pour une IA ou un nouveau contributeur. État : v2.14.0.

## En bref
- Bleu Donjon est une table de jeu de rôle dans le navigateur. Un **MJ** (maître du jeu) dirige, les joueurs ont chacun un pion sur la carte.
- Un sort est une **animation** que toute la table voit : **une forme + une matière + un effet final**. 15 × 18 × 13 = 3 510 combinaisons, choix neutres compris.
- **Un sort ne change jamais les règles** : ni points de vie, ni état, ni jet, ni position. Les dégâts se décident à la table.
- À ne pas confondre avec les 339 sorts du « Contenu 5E », qui sont des textes de règles avec leurs jets de dés, sans animation.

## Réglages d'un sort
| Réglage | Valeurs | Par défaut |
| :--- | :--- | :--- |
| `name` | 60 caractères au plus | « Sort sans nom » |
| `form` | une forme de la liste | `circle` |
| `matter` | une matière de la liste | `none` (runes neutres) |
| `ending` | un effet final de la liste | `none` |
| `color` | `#rrggbb`, ou `null` pour la couleur de la matière | `null` |
| `size` | 1 à 12 cases | 3 |
| `duration` | 1 à 10 secondes | 2 |
| `imageUrl` | une image envoyée à la table, facultative | `null` |
| `soundId` | un bruitage de la campagne, choisi par le MJ seul | `null` |

Une fiche garde 40 sorts au plus. Un sort s'exporte et s'importe dans un petit fichier, sans son bruitage.

## Déroulement d'un lancer
1. Le lanceur choisit un sort de sa fiche (héros ou PNJ), puis vise un point ou un pion.
2. Le serveur vérifie, puis envoie à chacun ce qu'il a le droit de voir.
3. Chaque écran joue la même animation : l'énergie se rassemble, la forme se déploie, la matière l'habite, l'effet final conclut.

- **Sans visée :** Aura, Sur soi et Gardiens partent du lanceur.
- **Chaîne :** quatre cibles au plus.
- **Le MJ** peut couper les sorts des joueurs ; il garde les siens.

## Formes (15)
**Attaque**
- Projectile (`projectile`) : un trait vole vers la cible.
- Volée (`volley`) : plusieurs traits courbes, l'un après l'autre.
- Rayon (`ray`) : une ligne continue du lanceur à la cible.
- Chaîne (`chain`) : l'énergie saute de cible en cible.
- Cône (`cone`) : un souffle qui s'élargit depuis le lanceur.
- Arme spectrale (`weapon`) : une arme apparaît et frappe ; épée, hache ou marteau selon la matière.

**Zone**
- Cercle (`circle`) : une zone ronde au point visé.
- Carré (`square`) : une zone carrée, orientée depuis le lanceur.
- Mur (`wall`) : une barrière en travers de la visée.
- Dôme (`dome`) : une coque translucide.
- Colonne du ciel (`sky`) : un trait tombe d'en haut sur la zone.

**Soi et déplacement**
- Aura (`aura`) : une zone autour du lanceur.
- Gardiens (`guardians`) : des esprits tournent autour du pion et le suivent.
- Sur soi (`self`) : l'effet enveloppe le lanceur.
- Téléportation (`teleport`) : deux portails, au départ et à l'arrivée. Le pion ne bouge pas tout seul.

## Matières (17, plus « Aucune »)
Chaque matière a ses deux couleurs, ses particules et son bruit fabriqué par le navigateur.

**Éléments**
- Feu (`fire`) : flammes orange.
- Glace (`ice`) : éclats bleu clair.
- Foudre (`lightning`) : éclairs violets.
- Tonnerre (`thunder`) : ondes sonores cuivrées.
- Eau (`water`) : gouttes bleues.
- Vent (`wind`) : tourbillons pâles.
- Pierre (`stone`) : roches brunes.

**Nature et corps**
- Ronces (`brambles`) : lianes et feuilles vertes.
- Toile (`web`) : fils d'araignée blancs.
- Poison (`poison`) : bulles vert acide.
- Sang (`blood`) : gouttes rouge sombre.

**Magie**
- Arcane (`arcane`) : runes violettes.
- Force (`force`) : facettes turquoise.
- Lumière (`light`) : étincelles dorées.
- Ombre (`shadow`) : fumée noire et violette.
- Esprit (`mind`) : spirales roses.
- Spectre (`spirit`) : petits fantômes vert pâle.

## Effets finaux (12, plus « Aucun »)
**Choc**
- Explosion (`explosion`) : éclat de lumière et anneau.
- Onde (`wave`) : anneaux successifs.
- Rupture (`shatter`) : le cercle de runes se brise en morceaux.
- Cendres (`ash`) : la cible se disperse en flocons (animation seulement).

**Aide**
- Soin (`heal`) : des croix lumineuses montent.
- Bénédiction (`bless`) : une auréole sous une lumière.

**Contrôle**
- Entrave (`bind`) : des liens se resserrent.
- Cible marquée (`target`) : des crochets se referment sur la cible.
- Aspiration (`pull`) : tout tourne vers un trou noir.
- Trace au sol (`mark`) : une marque sombre qui s'efface.

**Passage**
- Invocation (`summon`) : cercle de runes et colonne de lumière.
- Disparition (`vanish`) : tout se replie sur un point.

## Modèles « Partir d'un sort connu » (20)
Noms tirés du SRD 5.2.1. Ils remplissent les réglages, tout reste modifiable.

**Attaque**
- Boule de feu : Projectile, feu, explosion ; 8 cases, 2 s.
- Projectile magique : Volée, force ; 2 cases, 1 s.
- Rayon ardent : Volée, feu, explosion ; 1 case, 1 s.
- Éclair : Rayon, foudre ; 3 cases, 1 s.
- Désintégration : Rayon, force, cendres ; 2 cases, 1 s, couleur #5fd13a.

**Foudre et ciel**
- Chaîne d’éclairs : Chaîne, foudre, explosion ; 2 cases, 1 s.
- Appel de la foudre : Colonne du ciel, foudre, explosion ; 3 cases, 1 s.
- Rayon de lune : Colonne du ciel, lumière ; 2 cases, 5 s, couleur #a9c4ff.
- Colonne de flamme : Colonne du ciel, feu, explosion ; 4 cases, 2 s.
- Vague tonnante : Carré, tonnerre, onde ; 3 cases, 1 s.

**Protection et soin**
- Bouclier : Dôme, force ; 2 cases, 2 s.
- Bénédiction : Chaîne, lumière, bénédiction ; 1 case, 1 s.
- Soins : Cercle, lumière, soin ; 2 cases, 2 s.
- Contresort : Rayon, arcane, rupture ; 2 cases, 1 s.
- Globe d’invulnérabilité : Dôme, arcane ; 4 cases, 6 s.

**Contrôle et présence**
- Esprits gardiens : Gardiens, spectre ; 6 cases, 10 s.
- Arme spirituelle : Arme spectrale, lumière ; 2 cases, 3 s.
- Toile d’araignée : Carré, toile, entrave ; 4 cases, 4 s.
- Marque du chasseur : Projectile, sang, cible marquée ; 2 cases, 3 s.
- Foulée brumeuse : Téléportation, vent, disparition ; 2 cases, 1 s.

## Règles à respecter pour toute évolution
- **Secret :** un lanceur caché ou une cible hors de vue ne doivent jamais se deviner. Le serveur filtre, pas le navigateur. Un trait s'arrête au dernier point vu ; un saut de chaîne se montre seulement si ses deux bouts sont vus.
- **Animations réduites :** chaque brique doit avoir une image fixe lisible.
- **Légèreté :** six sorts et 420 particules à la fois au plus ; aucune image ni aucun son à télécharger, tout est calculé.
- **Compatibilité :** les clés entre parenthèses sont enregistrées dans les parties : ne pas les renommer. Une valeur inconnue reprend celle par défaut.
- **Noms :** contenu du SRD seulement, pour des raisons de licence.

## Pas encore possible
- Un sort qui reste plusieurs minutes sur la carte.
- Changer l'image d'un pion (métamorphose).

## Où c'est dans le code
| Fichier | Rôle |
| :--- | :--- |
| `public/js/shared/spell-parts.js` | Listes, limites et modèles : la source de vérité |
| `public/js/features/spell-fx.js`, `spell-shapes.js` | Dessin et animation |
| `public/js/features/spell-ui.js` | Compositeur, visée, liste des sorts |
| `public/js/features/sound-ui.js` | Bruits des matières et des effets finaux |
| `src/rules/spells.js` | Ce que chacun a le droit de voir |
| `src/state/spells.js`, `src/sockets/spell.handler.js` | Enregistrement et lancer |
| `test/spells.test.js`, `test/e2e/spells.spec.js` | Tests |
