# Système de sorts de Bleu Donjon

Fiche de référence pour une IA ou un nouveau contributeur. État : v2.29.0.

## En bref
- Bleu Donjon est une table de jeu de rôle dans le navigateur. Un **MJ** (maître du jeu) dirige, les joueurs ont chacun un pion sur la carte.
- Un sort est une **animation** que toute la table voit : **une forme + une matière + un effet final**. 20 × 25 × 19 = 9 500 combinaisons, choix neutres compris.
- **Un sort de passage ne change rien aux règles** : ni points de vie, ni état, ni jet, ni position. Un sort qui **reste sur la carte** peut porter un effet (`acts`) ; le serveur lance alors les dés et le MJ valide les PV.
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
| `rounds` | 0 à 20 manches sur la carte ; 0 : le sort ne fait que passer | 0 |
| `imageUrl` | une image envoyée à la table, facultative | `null` |
| `soundId` | un bruitage de la campagne, choisi par le MJ seul | `null` |

Une fiche garde 40 sorts au plus. Un sort s'exporte et s'importe dans un petit fichier, sans son bruitage.

## Déroulement d'un lancer
1. Le lanceur choisit un sort de sa fiche (héros ou PNJ), puis vise un point ou un pion.
2. Le serveur vérifie, puis envoie à chacun ce qu'il a le droit de voir.
3. Chaque écran joue la même animation : l'énergie se rassemble, la forme se déploie, la matière l'habite, l'effet final conclut.

- **Rythme :** la rune se resserre, un bref éclat marque le départ, la forme accélère, puis un contact la conclut. La durée totale reste celle réglée.
- **Intensité du contact :** discrète pour aucun effet final, Soin, Bénédiction, Sommeil, Disparition et Cible marquée ; forte pour Explosion et Rupture ; normale pour les autres. Elle dépend seulement de l'effet final, jamais de la taille.
- **Sans visée :** Aura, Sur soi et Gardiens partent du lanceur.
- **Chaîne :** quatre cibles au plus.
- **Le MJ** peut couper les sorts des joueurs ; il garde les siens.

## Sorts qui durent
Avec `rounds` supérieur à 0, le sort reste posé sur la scène après son lancer, plus transparent.

- **Formes possibles :** `circle`, `square`, `wall`, `dome`, `sky`, `rain`, `vortex`, `cloud`, `weapon`, `aura`, `guardians`, `self`. Les trois dernières suivent le pion. Pour les autres formes, `rounds` vaut toujours 0.
- **Décompte :** une manche en moins à la fin de chaque manche de combat. Hors combat, rien ne passe. La fin du combat les efface tous.
- **Retirer :** le MJ, ou le joueur dont le héros a lancé le sort. **Diminuer** (manches, taille) : le MJ seul, jamais à la hausse. **Déplacer**, et pivoter un mur ou un carré : le MJ seul ; les manches ne changent pas. Un sort qui suit un pion ne se déplace pas.
- **Pion retiré ou parti :** le sort qui le suivait s'efface. **Limite :** huit par scène.
- **Copie :** modifier ou supprimer le sort de la fiche ne change pas celui qui est posé.
- **Concentration (`concentration`) :** facultative, seulement si le sort reste. Un seul sort par héros, ou par pion pour un PNJ. Des PV perdus, forme comprise, ajoutent un DD à `checks` (moitié des dégâts, de 10 à 30) ; le MJ ou le lanceur répond par `spell:hold` ou `spell:end`. 0 PV, « Endormi », pion retiré ou nouveau sort à concentration : il s'efface. Seuls le MJ et le lanceur reçoivent `checks` ; le pion porte `concentrating` pour les autres, sauf PNJ réservé ou créature déguisée.
- **Secret :** un joueur reçoit un sort posé s'il voit un point de sa zone, ou le pion suivi. Le nom et la vraie orientation ne vont qu'à ceux qui voyaient le lanceur (orientation montrée à tous si le MJ a pivoté le sort) ; les manches restantes, au MJ et au lanceur.

## Effet d'un sort posé (`acts`)
Facultatif, seulement si `rounds` est supérieur à 0. Sans lui, le sort posé reste une image.

- **Réglages :** `damage` (« 5d8 »), `effect` (un état), `slow` (terrain difficile), `save` (DEX, STR, CON, WIS, INT, CHA), `dc` (absent : DD de la fiche, fixé au lancer), `half` (moitié si réussi), `foes` (adversaires du lanceur seulement).
- **Quand :** à l'apparition ; quand un pion entre, traverse ou voit le sort arriver sur lui ; quand il y finit son tour (`turn:next`, `turn:finish`). Une fois par pion et par tour (`struck`). Hors combat, à chaque entrée.
- **Qui :** tout le monde, ou les adversaires. Aura, gardiens et « sur soi » épargnent leur porteur. Un pion à 0 PV n'est plus concerné.
- **Résultat :** le jet se voit au-dessus du pion ; les PV et l'état attendent le MJ dans `map.blows` (`spellId`), réunis par sort et par tour, réglés par `monster:resolve`. Un boss le reçoit comme une zone.
- **Terrain difficile :** la vitesse d'un héros est divisée par deux, comme dans une zone du MJ.
- **Secret :** l'effet va au MJ et au lanceur. Les autres savent seulement si le sort les ralentit. Le total d'une créature n'est pas dit aux joueurs, et rien ne s'anime pour un pion qu'ils ne voient pas.

## Formes (20)
**Attaque**
- Projectile (`projectile`) : un trait vole vers la cible.
- Volée (`volley`) : plusieurs traits courbes, l'un après l'autre.
- Rayon (`ray`) : une ligne continue du lanceur à la cible.
- Chaîne (`chain`) : l'énergie saute de cible en cible.
- Lien (`tether`) : un fil souple qui ondule et pulse entre le lanceur et la cible.
- Cône (`cone`) : un souffle qui s'élargit depuis le lanceur.
- Croissant (`crescent`) : une lame en arc balaie devant le lanceur ; la taille donne sa portée, comme pour le cône.
- Arme spectrale (`weapon`) : une arme apparaît et frappe ; épée, hache ou marteau selon la matière.

**Zone**
- Cercle (`circle`) : une zone ronde au point visé.
- Carré (`square`) : une zone carrée, orientée depuis le lanceur.
- Mur (`wall`) : une barrière en travers de la visée.
- Dôme (`dome`) : une coque translucide.
- Colonne du ciel (`sky`) : un trait tombe d'en haut sur la zone.
- Pluie (`rain`) : des impacts successifs, répartis dans la zone.
- Vortex (`vortex`) : trois bras en spirale tournent autour du point visé.
- Nuage (`cloud`) : une masse irrégulière qui dérive ; elle ne change pas la vision.

**Soi et déplacement**
- Aura (`aura`) : une zone autour du lanceur.
- Gardiens (`guardians`) : des esprits tournent autour du pion et le suivent.
- Sur soi (`self`) : l'effet enveloppe le lanceur.
- Téléportation (`teleport`) : deux portails, au départ et à l'arrivée. Le pion ne bouge pas tout seul.

## Matières (24, plus « Aucune »)
Chaque matière a ses deux couleurs, ses particules et son bruit fabriqué par le navigateur.

**Éléments**
- Feu (`fire`) : flammes orange.
- Glace (`ice`) : éclats bleu clair.
- Foudre (`lightning`) : éclairs violets.
- Tonnerre (`thunder`) : ondes sonores cuivrées.
- Eau (`water`) : gouttes bleues.
- Vent (`wind`) : tourbillons pâles.
- Brume (`mist`) : volutes pâles et diffuses.

**Minéral**
- Pierre (`stone`) : roches brunes.
- Sable (`sand`) : grains ocres.
- Cristal (`crystal`) : prismes verts à facettes.
- Métal (`metal`) : lames argentées et étincelles.

**Nature et corps**
- Ronces (`brambles`) : lianes et feuilles vertes.
- Toile (`web`) : fils d'araignée blancs.
- Tentacules (`tentacles`) : bras sombres à ventouses.
- Insectes (`insects`) : un essaim au vol irrégulier.
- Poison (`poison`) : bulles vert acide.
- Sang (`blood`) : gouttes rouge sombre.

**Magie**
- Arcane (`arcane`) : runes violettes.
- Force (`force`) : facettes turquoise.
- Lumière (`light`) : étincelles dorées.
- Ombre (`shadow`) : fumée noire et violette.
- Esprit (`mind`) : spirales roses.
- Spectre (`spirit`) : petits fantômes vert pâle.
- Musique (`music`) : notes dorées sur une portée bleue qui bat la mesure.

## Effets finaux (18, plus « Aucun »)
**Choc**
- Explosion (`explosion`) : éclat de lumière et anneau.
- Onde (`wave`) : anneaux successifs.
- Rupture (`shatter`) : le cercle de runes se brise en morceaux.
- Tranchage (`slash`) : trois entailles successives.
- Éblouissement (`dazzle`) : une seule montée de lumière, puis un fondu.
- Cendres (`ash`) : la cible se disperse en flocons (animation seulement).

**Aide**
- Soin (`heal`) : des croix lumineuses montent.
- Bénédiction (`bless`) : une auréole sous une lumière.

**Contrôle**
- Entrave (`bind`) : des liens se resserrent.
- Cible marquée (`target`) : des crochets se referment sur la cible.
- Aspiration (`pull`) : tout tourne vers un trou noir.
- Trace au sol (`mark`) : une marque sombre qui s'efface.

**Altération** (animation seulement : aucun état n'est posé)
- Congélation (`freeze`) : des cristaux se referment autour de la cible.
- Pétrification (`petrify`) : un anneau de pierre se ferme, puis s'effrite. L'image du pion ne change pas.
- Sommeil (`sleep`) : des Z montent en grandissant.
- Corruption (`corrupt`) : des fissures sombres se propagent.

**Passage**
- Invocation (`summon`) : cercle de runes et colonne de lumière.
- Disparition (`vanish`) : tout se replie sur un point.

## Modèles « Partir d'un sort connu » (26)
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
- Rayon de lune : Colonne du ciel, lumière ; 2 cases, 5 s, couleur #a9c4ff ; 10 manches, concentration. Effet : 2d10, Constitution, moitié.
- Colonne de flamme : Colonne du ciel, feu, explosion ; 4 cases, 2 s.
- Vague tonnante : Carré, tonnerre, onde ; 3 cases, 1 s.

**Protection et soin**
- Bouclier : Dôme, force ; 2 cases, 2 s ; 1 manche.
- Bénédiction : Chaîne, lumière, bénédiction ; 1 case, 1 s.
- Soins : Cercle, lumière, soin ; 2 cases, 2 s.
- Contresort : Rayon, arcane, rupture ; 2 cases, 1 s.
- Globe d’invulnérabilité : Dôme, arcane ; 4 cases, 6 s ; 10 manches, concentration.

**Contrôle et présence**
- Esprits gardiens : Gardiens, spectre ; 6 cases, 10 s ; 20 manches, concentration. Effet : 3d8, Sagesse, moitié, terrain difficile, adversaires.
- Arme spirituelle : Arme spectrale, lumière ; 2 cases, 3 s ; 10 manches, concentration.
- Toile d’araignée : Carré, toile, entrave ; 4 cases, 4 s ; 20 manches, concentration. Effet : entravé, Dextérité, terrain difficile.
- Marque du chasseur : Projectile, sang, cible marquée ; 2 cases, 3 s.
- Foulée brumeuse : Téléportation, vent, disparition ; 2 cases, 1 s.

**Zones qui agissent**
- Mur de feu : Mur, feu ; 12 cases, 4 s ; 10 manches, concentration. Effet : 5d8, Dextérité, moitié.
- Barrière de lames : Mur, métal ; 12 cases, 4 s ; 20 manches, concentration. Effet : 6d10, Dextérité, moitié, terrain difficile.
- Brume mortelle : Nuage, poison ; 8 cases, 4 s ; 20 manches, concentration. Effet : 5d8, Constitution, moitié.
- Fléau d’insectes : Nuage, insectes ; 8 cases, 4 s ; 20 manches, concentration. Effet : 4d10, Constitution, moitié, terrain difficile.
- Tentacules noirs : Carré, tentacules, entrave ; 4 cases, 4 s ; 10 manches, concentration. Effet : 3d6, entravé, Force, terrain difficile.
- Graisse : Carré, sable ; 2 cases, 2 s, couleur #7a6a3a ; 10 manches. Effet : à terre, Dextérité, terrain difficile.

## Règles à respecter pour toute évolution
- **Secret :** un lanceur caché ou une cible hors de vue ne doivent jamais se deviner. Le serveur filtre, pas le navigateur. Un trait s'arrête au dernier point vu ; un saut de chaîne se montre seulement si ses deux bouts sont vus ; un lien sans cible visible ne montre que l'incantation, et sans lanceur visible, que la boucle sur la cible.
- **Animations réduites :** chaque brique doit avoir une image fixe lisible.
- **Flashs :** une montée de lumière au plus par effet, deux éclats par seconde au plus tous effets confondus, jamais de clignotement. « Sans éclats de lumière » les atténue.
- **Durée :** le rythme peut changer, pas la durée totale d'un sort.
- **Légèreté :** six sorts, huit coups et 420 particules à la fois au plus, coups compris ; près de cette limite, les traînes s'arrêtent d'abord ; huit sorts posés, 120 particules et environ 15 images par seconde ; aucune image ni aucun son à télécharger, tout est calculé.
- **Compatibilité :** les clés entre parenthèses sont enregistrées dans les parties : ne pas les renommer. Une valeur inconnue reprend celle par défaut.
- **Noms :** contenu du SRD seulement, pour des raisons de licence.

## Pas encore possible
- Lancer soi-même le jet de concentration, ou faire avancer un sort tout seul à chaque manche.
- Blesser d'un seul côté d'un mur, ou retirer l'état en sortant de la zone.
- Transformer un pion : la métamorphose est une commande à part, sans lien avec les briques (`form-ui.js`, `src/rules/forms.js`).

## Où c'est dans le code
| Fichier | Rôle |
| :--- | :--- |
| `public/js/shared/spell-parts.js` | Listes, limites et modèles : la source de vérité |
| `public/js/features/spell-fx.js`, `spell-shapes.js`, `spell-bricks.js` | Dessin et animation |
| `public/js/shared/game-feel.js` | Courbes, intensités, contacts et coups, limite d'éclats, secousse |
| `public/js/features/token-life.js` | Coups, soins, états, chutes, glissement des pions, portes |
| `public/js/features/spell-ui.js` | Compositeur, visée, liste des sorts |
| `public/js/features/sound-ui.js` | Bruits des matières et des effets finaux |
| `public/js/features/sandbox-ui.js` | Bac à sable de l'accueil : sorts gardés dans le navigateur, ennemi immobile, aucun échange avec le serveur |
| `src/rules/spells.js` | Ce que chacun a le droit de voir d'un lancer |
| `src/rules/lastingSpells.js` | Sorts posés : lecture, décompte, retrait, ce que chacun en sait |
| `src/rules/spellEffects.js` | Effet d'un sort posé : qui est touché, jet, coup à régler |
| `src/rules/concentration.js` | Compare la partie avant et après chaque commande : jets à faire, sorts rompus |
| `src/state/spells.js`, `src/sockets/spell.handler.js` | Enregistrement et lancer |
| `test/spells.test.js`, `test/lasting-spells.test.js`, `test/spell-effects.test.js`, `test/concentration.test.js`, `test/gamefeel.test.js`, `test/e2e/spells.spec.js`, `test/e2e/gamefeel.spec.js`, `test/e2e/sandbox.spec.js` | Tests |
