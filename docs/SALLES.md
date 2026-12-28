# Salles à assembler

Fiche de référence pour un MJ, une IA ou un nouveau contributeur. État : v2.22.0.

## S'en servir

1. « Assembler un lieu », dans le menu des scènes ou dans « Gérer les scènes ».
2. Choisissez une salle, puis une case du plateau. Seize salles au plus, sur quatre cases de côté.
3. Touchez une salle posée pour la tourner, la déplacer, la retirer ou régler ses côtés.
4. « Créer la scène » l'ajoute à la liste sans déplacer la table. « Ajouter à la scène ouverte » pose les salles sur la carte en cours ; `Ctrl + Z` les retire d'un coup.

« Repartir de ce plan », dans la liste des scènes, rouvre l'assemblage et en fait une nouvelle scène. L'ancienne ne change pas.

**Au clavier :** flèches pour changer de case, `Entrée` pour poser, `R` pour tourner, `Suppr` pour retirer, `Échap` pour lâcher la salle tenue.

## Les douze salles

| Code | Salle | Catégorie |
| :--- | :--- | :--- |
| A01 | Vestibule de pierre | Circulation |
| A02 | Carrefour aux quatre arches | Circulation |
| A03 | Galerie des colonnes | Circulation |
| A06 | Passage partiellement effondré | Circulation |
| B01 | Corps de garde | Forteresse |
| C02 | Grenier et réserve | Services |
| D01 | Crypte à sarcophages | Ruines et cryptes |
| E02 | Salle du rituel | Temples et savoir |
| E04 | Bibliothèque | Temples et savoir |
| F03 | Rivière souterraine | Grottes et mines |
| G01 | Salle des dalles à symboles | Énigmes |
| I01 | Place de marché | Extérieurs |

Aucune n'impose un monstre, un piège ou un trésor. Une note du MJ par salle propose une idée de jeu et une variante ; décochez-la si elle ne sert pas.

## Raccords

- Un module fait 24 cases sur 24. Chaque côté a une ouverture de deux cases en son milieu : un pion de deux cases passe partout.
- Deux salles voisines communiquent d'elles-mêmes. Un côté sans voisin est fermé.
- Chaque côté se règle : fermé, passage libre, porte, porte verrouillée. Un côté ouvert vers le dehors est une entrée ; les héros arrivent à la première.
- Un côté fermé est rebouché jusqu'à la salle : aucun couloir en cul-de-sac.
- Trois alertes, qui n'empêchent rien : aucune entrée, salles sans lien, salle derrière une porte verrouillée.

## Ce qui arrête quoi

| Élément | Pions | Vue et lumière |
| :--- | :--- | :--- |
| Mur, pilier, gravats, étagère, guérite | arrêtés | arrêtées |
| **Obstacle bas** : table, banc, caisse, sarcophage, étal, eau, cercle rituel | arrêtés | passent |
| Tapis, dalles gravées, fissures, pont | passent | passent |

Les feux dessinés sont de vraies lumières : en scène de nuit, eux seuls éclairent.

## Secret

Le plan, les noms des salles et les notes restent chez le MJ. Un joueur, un spectateur ou l'écran de table ne reçoit que l'image et les murs de la scène ouverte.

## Ajouter une salle

Tout est dans `public/js/shared/rooms.js`, lu par le navigateur et par le serveur.

1. Ajoutez une entrée à la liste des salles : code, nom, catégorie, taille du carré central (12, 16 ou 20 cases), description, idée de jeu, variante, mobilier, lumières.
2. Le mobilier vient des fonctions du haut du fichier. Chaque meuble donne son dessin et les cases qu'il occupe : les murs s'en déduisent.
3. Laissez libres les deux cases du milieu de chaque côté, jusqu'à un point commun.
4. Lancez `node --test test/rooms.test.js` : il vérifie les chemins pour chaque combinaison d'ouvertures, chaque rotation, et des pions d'une et deux cases.
5. Traduisez les nouveaux textes dans `public/js/i18n/en.js`.

## Limites

- Douze salles sur les 66 du catalogue de départ.
- Pas de générateur automatique, ni d'éditeur de salle.
- Une salle ajoutée à une carte ne se déplace pas avec ses murs : annulez, puis reposez-la.
- Une carte complète de seize salles se crée en deux secondes environ sur la machine de test.
