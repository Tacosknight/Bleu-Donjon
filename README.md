# Bleu Donjon - Table Ronde Virtuelle Old-School / Virtual Tabletop

> FR : avant déploiement ou migration, consultez le [guide d'exploitation et de sécurité](docs/OPERATIONS.md). Les indications historiques ci-dessous peuvent ne pas refléter les changements en cours.
>
> EN: before deployment or migration, read the [operations and security guide](docs/OPERATIONS.md#english). Historical descriptions below may not reflect ongoing changes.

[![Node.js](https://img.shields.io/badge/Node.js-v18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express-v5.3-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-v4.8-010101?logo=socket.io&logoColor=white)](https://socket.io/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)

---

## Sommaire / Table of Contents
- [Français](#version-française)
  - [Présentation](#présentation)
  - [Fonctionnalités Principales](#fonctionnalités-principales)
    - [1. Direction Artistique](#1-direction-artistique)
    - [2. Création de Héros & Suivi d'Équipe](#2-création-de-héros--suivi-déquipe)
    - [3. La Taverne & Moteur de Dés Runic](#3-la-taverne--moteur-de-dés-runiques)
    - [4. Carte Tactique & Moteur Canvas Avancé](#4-carte-tactique--moteur-canvas-avancé)
    - [5. Lumière Dynamique & Brouillard de Guerre](#5-lumière-dynamique--brouillard-de-guerre)
    - [6. Murs, Gouffres & Portes Interactives](#6-murs-gouffres--portes-interactives)
    - [7. Terrains Difficiles & Zones de Danger](#7-terrains-difficiles--zones-de-danger)
    - [8. Pièges & Secrets Détectables](#8-pièges--secrets-détectables)
    - [9. Conditions & Altérations d'État](#9-conditions--altérations-détat)
    - [10. Gestionnaire de Scènes & Téléporteurs (Donjons Multi-Niveaux)](#10-gestionnaire-de-scènes--téléporteurs-donjons-multi-niveaux)
    - [11. Volet Ancré des Raccourcis Clavier Tactiques](#11-volet-ancré-des-raccourcis-clavier-tactiques)
    - [12. Le Carnet d'Enquête & Mur de Liens Collaboratif](#12-le-carnet-denquête--mur-de-liens-collaboratif)
    - [13. Dessin Libre & Craie Tactique Éphémère (Pings)](#13-dessin-libre--craie-tactique-éphémère-pings)
    - [14. Fiches de PNJ & Objets Personnalisables Bac à Sable](#14-fiches-de-pnj--objets-personnalisables-bac-à-sable)
  - [Architecture Technique](#architecture-technique)
  - [Prérequis et Installation](#prérequis-et-installation)
  - [Guide d'Utilisation](#guide-dutilisation)
  - [Sécurité et Anti-Triche](#sécurité-et-anti-triche)
- [English](#english-version)
  - [Overview](#overview)
  - [Core Features](#core-features)
  - [Technical Architecture](#technical-architecture-1)
  - [Prerequisites and Setup](#prerequisites-and-setup)
  - [User Guide](#user-guide-1)
  - [Security and Anti-Tamper](#security-and-anti-tamper)

---

## Version Française

### Présentation
Bleu Donjon est une application web auto-hébergée de table virtuelle de jeu de rôle (Virtual Tabletop / VTT) axée sur l'immersion dark fantasy, l'exploration de donjons et le jeu sur table traditionnel (dans l'esprit des cRPG classiques tels que *Baldur's Gate*, *Diablo II* et des modules immersifs de *Foundry VTT*).

Le projet s'appelait Foundry Lite jusqu'à la v1.8. Il n'a aucun lien avec Foundry VTT.

L'application assure une synchronisation multijoueur en temps réel via WebSockets avec une séparation stricte des rôles : un Maître du Jeu (MJ) et ses co-MJ, jusqu'à douze joueurs, des observateurs et un écran de table pour télévision ou projecteur.

---

### Fonctionnalités Principales

#### 1. Direction Artistique
- **Module des années 1980 :** L'interface reprend les plans de donjon imprimés en bleu à l'intérieur des couvertures des vieux modules de jeu de rôle : bleu de plan (`#1f5f8b`), bleu pâle (`#dce9ef`), encre (`#14242e`) et blanc, en aplats.
- **Typographies :** Federo pour les titres et les résultats de dés, Hanken Grotesk pour le reste, servies localement.
- **Moutarde réservée :** `#e3b021` désigne le MJ et le tour actif, rien d'autre.
- **Couleur par joueur :** Une bande ou une pastille sur la fiche, le pion et les messages.
- **Sans dépendance de style :** CSS écrit à la main, sans étape de build ni CDN.

#### 2. Création de Héros & Suivi d'Équipe
- **Dix lignées et races jouables :** Humain, Elfe, Nain, Demi-Orc, Halfelin, Drakéide, Tieffelin, Gnome, Gobelin, Demi-Elfe (modificateurs de points de vie, d'énergie, vision dans le noir et passifs d'ascendance).
- **Six classes équilibrées :** Guerrier, Mage, Voleur, Clerc, Rôdeur, Paladin.
- **Attribution des caractéristiques (FOR, DEX, INT, CHA) :** Point Buy (20 points) ou tirage aléatoire d'une répartition valide des 20 points, fait par le serveur.
- **Titres d'origine dynamiques :** 23 statuts sociaux combinés à 27 concepts abstraits (ex. *« Fossoyeur des cendres »*, *« Héraut de la flamme noire »*).
- **Tableau de bord d'équipe en direct :** Suivi en temps réel des jauges, inventaires et altérations avec commandes rapides pour le MJ (`-5`, `-1`, `+1`, `+5`).
- **Gestion d'inventaire avec compression :** Téléversement d'illustrations d'objets avec conversion Canvas WebP locale.

#### 3. La Taverne & Moteur de Dés Runiques
- **Journal commun :** Messages et jets de dés triés par heure, filtrables, visibles à côté de la carte, de l'équipe et de l'enquête.
- **Dés polyédriques runiques :** d4, d6, d8, d10, d12, d20, d100.
- **Composeur de jets (« Composer un jet », dans le panneau de table) :** formule composée au clic, avantage et désavantage, jets nommés et enregistrés pour chaque participant.
- **Formules composées :** `/r 1d20+1d4+2`, `/r 2d20kh1+5` (avantage), `/r 2d20kl1` (désavantage), `/r 4d6dl1`. `kh`/`kl` gardent les meilleurs/pires dés, `dh`/`dl` les retirent. 100 dés au plus.
- **Visibilité d'un jet :** toute la table, lanceur et MJ, ou MJ seulement (le lanceur ne connaît pas le résultat). Le serveur choisit les destinataires. Le mode choisi vaut aussi pour `/r` et les dés du panneau, qui l'affiche.
- **Chuchotements :** menu « Écrire à » ou `/w Nom message` (`/w mj message`). Le MJ ne voit pas ceux échangés entre joueurs.
- **Tirage cryptographique :** générateur `crypto` de Node.js, côté serveur.
- **Effets cinématographiques d20 :** Le dé roule au centre de l'écran des joueurs ; il devient blanc avec des confettis sur un 20 naturel, rouge sur un 1 naturel.

#### 4. Carte Tactique & Moteur Canvas Avancé
* **Grille au choix, scène par scène :** Déplacement libre ou aimanté (`Alt` pendant le glisser pour s'en passer), valeur et unité d'une case, diagonales à vol d'oiseau, par cases ou en alternance. La grille se cale sur l'image en encadrant quelques cases.
* **Contrôle d'autorité et tours de combat :** Hors combat, les joueurs explorent librement avec leur héros ; en combat, ils le déplacent pendant leur tour. Le MJ déplace tous les pions sans limite de vitesse (`Maj` maintenue : à travers les murs).
* **Initiative commune :** Héros (DEX) et créatures (modificateur propre) partagent un ordre conservé d'une manche à l'autre. Le MJ corrige les valeurs, réordonne, retire, revient au tour précédent ou termine le combat.
* **Pions modifiables :** Clic droit du MJ sur un pion pour changer PV, nom, taille, illustration, verrouiller sa position, le dupliquer (créatures, 20 copies numérotées au plus) ou le retirer.
* **Barres de PV** sur les pions et dans l'ordre d'initiative ; bouton cible pour centrer la vue sur un combattant.
* **Notes du MJ :** menu « Objets & PNJ » → « Note du MJ ». Elles ne sont jamais transmises aux joueurs.
* **Réglages de campagne :** le MJ active ou coupe séparément vitesse, pièges, dégâts et vision, masque les PV des créatures ou suspend les déplacements (« Pause »).
* **Moteur Ghost Pathing & Périmètre de mouvement délimité :**
  * Ligne de visée directe avec encoches métriques tous les 1.5 m.
  * Périmètre de mouvement calculé dynamiquement (vitesse de base, traits raciaux, terrains difficiles, état au sol).
  * Restriction physique du curseur au rayon de mouvement alloué : le joueur ne peut pas dépasser sa portée autorisée.
  * Aucune fin de tour forcée ou automatique : le joueur reste maître de son tour d'action jusqu'à confirmation manuelle (`P` ou bouton "Finir mon tour").
  * Détection continue des collisions physiques contre les murs et gouffres.
- **Navigation caméra :** Panoramique à la souris (clic molette ou clic droit) et zoom fluide centré sur le curseur.

#### 5. Lumière Dynamique & Brouillard de Guerre
- **Plein Jour vs Nuit Obscure :** Bascule en un clic de l'ambiance lumineuse du donjon.
- **Ombres portées et calcul de visibilité :** L'obscurité masque la carte aux joueurs avec opacité réglable ; les sources lumineuses percent le brouillard selon le rayon réel.
- **Torches héroïques portatives :** Rayon lumineux de 12 m activable par chaque héros (`T` ou bouton d'interface).
- **Foyers lumineux & Braseros fixes (MJ) :** Dépôt libre sur la carte (`L`, 12 m par défaut) ; clic droit pour régler la portée, éteindre ou retirer.
- **Exploration persistante du brouillard :** Les zones explorées restent visibles en mémoire pour les aventuriers.
- **Pinceaux de brouillard pour le MJ :** Révéler ou masquer (`J` pour basculer) au rectangle (`F`), au cercle (`H`) ou au polygone (`Shift + H`), ou tout recouvrir (`Shift + F`).

#### 6. Murs, Gouffres & Portes Interactives
- **Murs de pierre (`W`) :** Segments opaques bloquant à la fois le regard et le passage physique.
- **Gouffres & Failles (`G`) :** Précipices infranchissables pour les pions, mais transparents à la ligne de vue et à la lumière.
- **Fenêtres (`Shift + W`) :** On voit au travers, on ne passe pas.
- **Portes interactives (`D`) :**
  * Passages ouvrables et fermables au clic par le MJ ou par les joueurs à portée (< 2m / 120 px, touche `E`).
  * Verrouillage par le MJ (clic droit, réglages de la porte) empêchant l'ouverture par les joueurs. Une difficulté peut rendre la serrure crochetable.
- **Aimantation intelligente (Snapping) :** Jonction automatique des sommets des murs, et des murs sur la grille si la scène est aimantée.
- **Outil de démolition (`X`) :** Destruction rapide de n'importe quel segment.

#### 7. Terrains Difficiles & Zones de Danger
- **Terrains ralentissants :** Marais (`1`), Eau profonde (`2`), Gravats (`3`), Toiles d'araignée (`4`) divisant la vitesse par deux (50%).
- **Zones de danger actif :**
  * Flammes (`5`) : 4 dégâts continus + statut Brûlé.
  * Poison (`6`) : 3 dégâts continus + statut Empoisonné.
  * Acide (`7`) : 5 dégâts corrosifs immédiats.
- **Zones réglables :** clic droit du MJ pour changer nom, dégâts (nombre ou formule comme `2d6+1`) et état infligé.
- **Dissipation de zone (`8`) :** Retrait d'un clic d'une surface d'effet.
- **Déclencheurs (`9`) :** entrer dans la zone envoie un message, agit sur une porte, téléporte le pion ou révèle un pion, un piège, le brouillard d'une zone ou une page du journal. Cinq actions au plus, une seule fois ou à chaque passage. Les joueurs ne voient pas la zone. Toute zone peut porter un déclencheur (clic droit).

#### 8. Pièges & Secrets Détectables
- **Mécanismes dissimulés :** Fosse secrète (`Shift + 1`, DD 12), Mâchoires d'acier (`Shift + 2`, DD 13), Fléchettes empoisonnées (`Shift + 3`, DD 14), Passage secret (`Shift + 4`, DD 13).
- **Perception Passive automatique :** Si la perception passive d'un aventurier atteint le Degré de Difficulté (DD) du piège alors qu'il se trouve dans son champ de vision, le mécanisme est automatiquement révélé.
- **Déclenchement physique :** Si un pion franchit la case d'un piège dissimulé, son mouvement est immédiatement interrompu et l'alerte retentit.
- **Panneau d'administration des pièges (`K`, ou clic droit sur un piège) :** Nom, difficulté, dégâts, état infligé, révélation manuelle, désamorçage ou réarmement par le MJ.

#### 9. Conditions & Altérations d'État
- **États inspirés de la 5e édition :**
  * *Aveuglé (Blinded) :* Champ de vision réduit à 0 case, écran plongé dans les ténèbres.
  * *Entravé (Restrained) :* Vitesse de déplacement bloquée à 0 m.
  * *Endormi (Asleep) :* Vitesse bloquée à 0 m, impossible d'agir.
  * *À terre (Prone) :* Vitesse divisée par deux (ramper).
  * *Brûlé (Burning) :* Dégâts réguliers de feu.
  * *Empoisonné (Poisoned) :* Affaiblissement toxique continu.
  * *Invisible :* Pion masqué pour les autres joueurs, rendu en semi-transparence (`alpha 0.45`) pour le MJ et le propriétaire.
- **États personnalisés :** nom, icône, couleur et description au choix du MJ ; durée en tours ou sans limite.
- **Panneau d'administration (`A`) :** Application, retrait et décompte automatique de durée en rounds.

#### 10. Gestionnaire de Scènes & Téléporteurs (Donjons Multi-Niveaux)
- **Stockage 100% local depuis le PC :** Remplacement des URLs externes par un gestionnaire de fichiers qui charge directement les cartes depuis l'ordinateur du MJ.
- **Import Universal VTT :** Un fichier `.dd2vtt`, `.uvtt` ou `.df2vtt` devient une scène à l'échelle, avec image, murs, portes et lumières.
- **Vue de départ :** Position et zoom à l'ouverture de la scène, où le groupe arrive.
- **Préchargement complet (Preload) :** Possibilité de précharger toutes les scènes et étages du donjon en arrière-plan pour éliminer tout temps de chargement lors des transitions.
- **Téléporteurs & Escaliers interactifs (`Shift + T`) :**
  * Pose de bornes de transition au sol (escaliers descendants, portails arcaniques, trappes).
  * Déclenchement par le serveur lorsque le pion d'un joueur entre dans la zone du téléporteur, même si celui-ci reste invisible aux joueurs : transition immédiate de toute la table vers la scène cible aux coordonnées définies.
  * Démantèlement d'escalier via l'outil dédié (`Shift + X`).

#### 11. Volet Ancré des Raccourcis Clavier Tactiques
- **Panneau ancré rétractable :** Volet fixé à droite de l'écran, actif exclusivement sur la page Carte Tactique.
- **Onglets dédiés Joueur et MJ :** Vue synoptique de toutes les touches d'action rapides (déplacement, caméra, zoom, torche, portes, tours, craie, pings, murs, pièges, monstres...).
- **Feedback visuel discret (HUD Toast) :** Confirmation en temps réel de chaque raccourci activé sans perturber la partie.
- **Protection de saisie :** Les raccourcis sont ignorés intelligemment si l'utilisateur saisit du texte dans un champ ou si une modale est ouverte.

* **Téléphone, tablette, clavier :** voir [Au doigt et au clavier](#au-doigt-et-au-clavier).

#### 12. Le Carnet d'Enquête & Mur de Liens Collaboratif
- **Mur de détective partagé :** Espace d'investigation où aventuriers et MJ épinglent des indices, témoignages, rumeurs, portraits de suspects et parchemins.
- **Ficelles d'investigation rouges :** Outil interactif permettant de relier deux indices entre eux pour tracer des déductions et hypothèses collectives.
- **Épinglage libre :** Création de fiches d'indices avec nom, type, texte, couleur et illustration locale depuis le PC.
- **Zéro automatisme contraignant :** Outil purement narratif favorisant la réflexion et l'immersion d'enquête.

#### 13. Dessin Libre & Craie Tactique Éphémère (Pings)
- **Craie tactile à main levée (`Q`) :** Permet aux joueurs et au MJ d'esquisser des manœuvres, fissures, barricades improvisées ou zones d'embuscade.
- **Palette flottante complète :** 7 couleurs thématiques (craie blanche, or, sang, céruléen, émeraude, violet améthyste, pierre ardoise) et 3 calibres de pointe (Fine, Moyenne, Large).
- **Mode Éphémère vs Permanent :**
  * *Éphémère (~5 secondes) :* Le trait disparaît tout seul avec fondu arcanique progressif.
  * *Permanent :* Le croquis reste ancré sur la carte jusqu'à son effacement.
- **Gomme à craie (`Shift + Q`) :** Chacun efface ses propres traits permanents ; le MJ efface tous les traits.
- **Signaux d'attention lumineux (Pings, `Alt + Clic` ou `I`) :** Halo lumineux animé avec ondes sonores et badge de l'émetteur pour désigner un élément en une seconde.

#### 14. Fiches de PNJ & Objets Personnalisables "Bac à Sable"
- **Dépôt d'éléments interactifs (`Shift + O`) :** Coffres vermoulus, autels de sang, leviers en bronze, cadavres à fouiller, grimoires anciens, statues avec icônes runiques (`[■]`, `[T]`, `[+]`, `[B]`, `[X]`, `[S]`, `[♨]`, `[O]`, `[#]`, `[?]`).
- **Illustrations locales depuis le PC :** Import direct d'images de décor via téléversement sécurisé.
- **Règle tactile de portée (< 2m / 120 px) :** Les joueurs doivent s'approcher à portée pour ouvrir la fiche narrative de l'objet.
- **Documents secrets & Notes privées :**
  * Parchemin scellé révélable ou masqué aux joueurs en un clic (« Montrer le document »).
  * Notes secrètes réservées au MJ (pièges, trésors, conséquences).
- **Actionnement de portes liées :** Possibilité de lier un levier à une porte du donjon et de l'actionner directement depuis la fiche (`[⊓ Actionner Porte]`).
- **Épinglage sur le Mur d'Enquête :** Export instantané de l'objet et de ses indices vers le Carnet d'Enquête (`[# Épingler Enquête]`).
- **Improvisation sans script :** Espace libre pour formuler des actions (*"Je verse de l'eau bénite sur l'autel"*) transmises directement dans le chat de taverne.

---

#### 15. Préparer & Réutiliser
- **Bibliothèque commune (Campagne, Bibliothèque) :** créatures, objets, notes, cartes et images du MJ, disponibles dans toutes ses campagnes. Dossiers, étiquettes, recherche, export et import.
- **Jeton depuis une image :** cadrage au doigt ou à la souris, découpe ronde faite dans le navigateur.
- **Journal partagé :** pages rangées par dossier, lues ou modifiées selon les droits de chacun, avec notes réservées au MJ. `[[Titre]]` mène à une autre page ; une page liée à un pion s'ouvre d'un clic droit ou d'un appui long.
- **Image montrée :** à toute la table ou à quelques participants, écran de table compris.
- **Pions réservés :** visibles par certains joueurs, ou par le MJ seul.
- **Second appareil du MJ (Campagne, Lier mon téléphone) :** un QR code lie son téléphone à la même identité.

#### 16. Second écran du MJ
- **Onglet Diriger (téléphone du MJ) :** tours, ordre, pause, PV, états, notes et cadrage de l'écran de table.
- **Secrets sur le téléphone :** messages privés, jets cachés et notes ne sont plus envoyés à l'ordinateur.

#### 17. Fiches pour n'importe quel jeu
- **Modèles (Campagne, Modèles de fiche) :** « Bleu Donjon », « Générique », « 5E minimal », ou le vôtre, composé sans code. Export et import en JSON ([format](docs/MODELES-DE-FICHE.md)).
- **Fiche vivante :** remplie par son joueur, jets calculés avec ses valeurs, privée tant qu'elle n'est pas montrée, imprimable.
- **PNJ (Campagne, PNJ) :** une fiche par PNJ, autant de pions que voulu, réutilisable dans toutes les campagnes.

#### 18. Sons et musiques
- **Préparer (Campagne, Sons) :** musiques et bruitages du MJ, en MP3, OGG, WAV ou M4A.
- **Lancer (Diriger, Sons) :** bruitages en un appui, une musique en boucle, pour toute la table ou l'écran de table seul.
- **Listes de lecture :** dans l'ordre ou en aléatoire, morceau suivant, fondu réglable entre deux musiques.
- **Chez soi :** chaque participant règle ou coupe le son de son appareil.

#### 19. Ambiance des scènes et images sur la carte
- **Ambiance (Diriger, Scènes) :** chaque scène a sa liste de lecture, sa lumière et sa météo (pluie, neige, brume). Ouvrir une scène depuis le téléphone suffit : l'écran de table et les joueurs suivent, avec un fondu au noir et le nom du lieu.
- **Moments forts :** un 20 naturel public ou un héros qui tombe est souligné par une image et un son.
- **Images :** glissez un fichier sur la carte, ou « Ajouter une image » au téléphone ; déplacez, redimensionnez, pivotez, cachez ou supprimez sur place.
- **Animations :** chacun peut les couper sur son appareil (bouton « Aa »).

#### 20. Dés runiques en 3D
- **Mes dés :** l'icône à côté des dés rapides ouvre le choix de la matière : Pierre, Braise, Glace, Foudre ou Ronces.
- **Charger le lancer :** cochez l'option, touchez un dé, secouez le téléphone, puis arrêtez-vous : les dés partent. Sans adresse en `https://`, frottez les dés du doigt.
- **Sans tricherie :** le serveur tire le résultat ; la force ne change que l'élan. Toute la table et l'écran de table voient le même lancer.

#### 21. Sorts en briques & pions vivants
- **Composer :** sur la fiche, « Nouveau sort » assemble une forme (8), une matière (12) et un effet final (7), avec couleur, taille et durée. L'aperçu se met à jour aussitôt. Sans réglage : un cercle de runes neutre. Image au choix ; le MJ peut ajouter un de ses bruitages.
- **Lancer :** « Sorts » sur le téléphone, ou l'orbe du rail. Touchez la cible puis « Lancer » ; à la souris, un clic ; au clavier, flèches puis `Entrée`, `Échap` annule.
- **Sans effet sur les règles :** un sort ne change ni PV, ni état, ni jet. Un lanceur caché ou une cible hors de vue ne se devinent pas.
- **Pions vivants :** ils tressaillent sous un coup, s'éclairent avec un soin, signalent un nouvel état et se couchent à 0 PV.

#### 22. Crochetage
- **Jouer :** cliquez sur une porte verrouillée proche, ou ouvrez un coffre. Orientez le crochet, maintenez pour tourner : plus la serrure tourne, plus l'angle est bon. Relâchez quand elle tremble, sinon le crochet casse.
- **Essais :** trois, puis il faut attendre son tour suivant. Hors combat, le MJ les redonne.
- **MJ :** clic droit sur la porte, ou fiche de l'objet, pour choisir parmi cinq difficultés. Un coffre peut montrer son document et ouvrir une porte.
- **Aux dés :** « Lancer les dés à la place » joue un d20 (plus Dextérité si la fiche en a une). Chaque jet coûte un essai.

---

### Architecture Technique

```text
├── data/
│   ├── campaigns/              # Un dossier par campagne : état, chat, copies automatiques
│   ├── trash/                  # Campagnes supprimées depuis moins de 30 jours
│   ├── library/                # Bibliothèque de chaque MJ
│   ├── sounds/                 # Musiques et bruitages
│   └── assets/                 # Images
├── public/
│   ├── css/
│   │   ├── tokens.css          # Couleurs, typographies, mesures
│   │   ├── base.css            # Éléments HTML, focus, rôles
│   │   ├── components.css      # Boutons, champs, fenêtres, listes
│   │   └── screens.css         # Mise en page de chaque écran
│   ├── fonts/                  # Federo, Hanken Grotesk (SIL OFL 1.1)
│   ├── js/
│   │   ├── app.js              # Interface, outils et raccourcis
│   │   ├── network.js          # Réception de l'état, différences, glissements, latence
│   │   ├── map-vision.js       # Vision et brouillard
│   │   ├── map-render.js       # Dessin de la carte
│   │   ├── map-input.js        # Souris, doigts et clavier sur la carte
│   │   ├── display.js          # Taille du texte et contraste
│   │   ├── shared/             # Code commun au serveur et au navigateur
│   │   ├── features/
│   │   │   ├── campaign-ui.js  # Menu Campagne et ses fenêtres
│   │   │   ├── combat-ui.js    # Initiative et éditeur de pion
│   │   │   ├── table-ui.js     # Jets, messages privés, réglages, éditeurs du MJ
│   │   │   ├── library-ui.js   # Bibliothèque commune
│   │   │   ├── journal-ui.js   # Journal partagé
│   │   │   ├── lead-ui.js      # Second écran du MJ : onglet « Diriger », secrets
│   │   │   ├── sheet-ui.js     # Fiche : champs, jets, impression
│   │   │   ├── templates-ui.js # Éditeur de modèles de fiche
│   │   │   ├── npc-ui.js       # Recueil de PNJ
│   │   │   ├── phone-ui.js     # Vue téléphone
│   │   │   ├── accessibility-ui.js # Annonces, liste des pions, affichage, carte X
│   │   │   └── icons.js        # Pictogrammes SVG
│   │   └── vendor/
│   │       └── confetti.js     # canvas-confetti
│   ├── uploads/                # Stockage des illustrations d'inventaire, scènes et objets
│   └── index.html              # Vue unique SPA (écrans et fenêtres)
├── src/
│   ├── config/
│   │   └── multer.js           # Configuration Multer (WebP, PNG, JPEG)
│   ├── data/
│   │   └── rpgRules.js         # Règles, équilibrages et tables de statistiques
│   ├── routes/
│   │   └── uploadRoutes.js     # Route API REST POST /api/upload
│   ├── services/
│   │   └── roomService.js      # Gestion des salons en mémoire et reconnexions
│   ├── sockets/
│   │   ├── char.handler.js     # Fiches de personnages et conditions
│   │   ├── chat.handler.js     # Salon de discussion et résolution des dés
│   │   ├── inv.handler.js      # Gestion des inventaires
│   │   ├── map.handler.js      # Pions, lumière, brouillard, scènes, props, dessins, enquêtes
│   │   ├── roomHandler.js      # Authentification et synchronisation d'état
│   │   └── index.js            # Routeur principal Socket.io
│   └── state/
│       └── RoomManager.js      # Gestionnaire d'état temps réel avec écriture différée
├── package.json
└── server.js                   # Point d'entrée HTTP Express et Socket.io
```

---

### Prérequis et Installation

#### Prérequis
- **Node.js** (version 20.9 ou supérieure / v20.9 or higher) — *npm est automatiquement inclus avec l'installateur officiel.*
- Navigateur moderne prenant en charge WebSockets, Canvas 2D et Web Audio API.

---

#### Méthode 1 : Démarrage Rapide en 1 clic (Recommandé)

Après avoir cloné ou téléchargé le projet :

- **Sous Windows :**
  Double-cliquez simplement sur le fichier `start.bat` (ou lancez-le depuis votre terminal).
- **Sous Linux / macOS :**
  ```bash
  chmod +x start.sh
  ./start.sh
  ```

> *Ces scripts vérifient automatiquement Node.js, génèrent le fichier `.env` si nécessaire, installent les dépendances manquantes (`npm install`), puis lancent le serveur.*

---

#### Méthode 2 : Installation Manuelle (Terminal)

1. **Cloner le dépôt :**
   ```bash
   git clone https://github.com/Tacosknight/FoundryLite.git
   cd FoundryLite
   ```

2. **Installer les dépendances :**
   ```bash
   npm install
   ```

3. **Créer le fichier de configuration :**
   - *Windows (Invite de commandes CMD) :*
     ```cmd
     copy .env.example .env
     ```
   - *Linux / macOS / PowerShell :*
     ```bash
     cp .env.example .env
     ```
   *(Le port par défaut est `3000`. Vous pouvez éditer `PORT` dans `.env` si besoin).*

4. **Lancer le serveur :**
   - Mode développement (rechargement à chaud) :
     ```bash
     npm run dev
     ```
   - Mode production :
     ```bash
     npm start
     ```

Accès à l'application : [http://localhost:3000](http://localhost:3000)

#### Méthode 3 : Docker
```bash
docker compose up -d --build
```
La table est sur `http://localhost:3000` et les campagnes dans un volume. Détails dans `docs/OPERATIONS.md`.

#### Inviter des joueurs
1. Au démarrage, le serveur affiche les adresses à partager sur le réseau local (ex. `http://192.168.1.10:3000`). Autorisez Node.js dans le pare-feu si l'on vous le demande.
2. Dans la table, le MJ clique sur **Inviter** et envoie le lien : il sert une seule fois et expire après 24 heures. La même fenêtre crée les liens de co-MJ, d'observateur et d'écran de table, et teste l'adresse avant l'envoi. Une table accueille jusqu'à douze joueurs, qui peuvent mener plusieurs héros.
3. Pour jouer à distance, suivez le [guide de tunnel](docs/OPERATIONS.md#jouer-à-distance-tunnel).

Aucune ressource n'est chargée depuis Internet : une table locale fonctionne hors ligne.

### Guide d'Utilisation

#### Démarrage du serveur
- Mode production :
```bash
npm start
```
- Mode développement (rechargement automatique) :
```bash
npm run dev
```
Accès par défaut : `http://localhost:3000`

#### Guide rapide des Raccourcis Clavier sur la Carte Tactique
| Raccourci | Rôle | Action |
| :--- | :--- | :--- |
| `V` | Tous | Mode Sélection & Déplacement de pion |
| `O` | Tous | Mode Vue Caméra libre (Pan) |
| `C` ou `Espace` | Tous | Centrer la caméra sur son héros (ou vue globale) |
| `+` / `-` / `0` | Tous | Zoom avant / Zoom arrière / Réinitialiser à 100% |
| `T` | Joueur | Allumer / Éteindre sa torche portative (12 m) |
| `E` | Joueur | Actionner la porte la plus proche (< 2 m) |
| `P` | Joueur | Confirmer et terminer son tour de jeu |
| `M` | Tous | Réglette tactique de mesure de distance |
| `Q` | Tous | Craie tactique (dessin libre éphémère ou permanent) |
| `Shift + Q` | Tous | Gomme à craie (ses propres traits ; tous pour le MJ) |
| Clic droit sur un pion, une porte, un piège, une zone ou une note | MJ | Modifier l'élément |
| `Maj` pendant un glisser | MJ | Faire traverser les murs au pion |
| `Alt` pendant un glisser | Tous | Ignorer l'aimantation à la grille |
| `Alt + Clic` ou `I` | Tous | Émettre un signal d'attention lumineux (Ping) |
| `W` | MJ | Tracer un segment de mur de pierre |
| `Shift + W` | MJ | Poser une fenêtre |
| `Ctrl + Z` | MJ | Annuler sa dernière action (pion, mur, lumière, zone, piège, PV...) |
| `D` | MJ | Poser une porte interactive |
| `G` | MJ | Tracer un gouffre infranchissable (vue libre) |
| `X` | MJ | Démolir un mur, une fenêtre, un gouffre ou une porte |
| `L` / `Shift + L` | MJ | Poser / Retirer un foyer lumineux ; clic droit pour le régler |
| `N` | MJ | Basculer Plein Jour / Nuit Obscure |
| `F` / `H` / `Shift + H` | MJ | Brouillard : rectangle / cercle / polygone |
| `J` / `Shift + F` | MJ | Basculer entre révéler et masquer / tout recouvrir |
| `1` à `9` | MJ | Poser des zones de terrain / danger, dissiper (`8`), tracer un déclencheur (`9`) |
| `Shift + 1` à `5` | MJ | Poser des pièges secrets et passage dérobé |
| `K` | MJ | Ouvrir le panneau de contrôle des pièges |
| `A` | MJ | Ouvrir le panneau des altérations d'état |
| `S` | MJ | Ouvrir le gestionnaire de scènes et étages |
| `Shift + T` / `Shift + X` | MJ | Poser / Démanteler un téléporteur de scène |
| `B` / `Shift + B` | MJ | Invoquer un monstre / Invoquer un pion joueur |
| `Shift + O` / `Shift + D` | MJ | Poser / Supprimer un objet personnalisé |
| `Shift + P` | MJ | Ouvrir le catalogue d'objets interactifs |
| `Tab` / `Shift + R` | MJ | Passer au tour suivant / Nouveau round de combat |

#### Au doigt et au clavier
| Geste | Effet |
| :--- | :--- |
| Glisser son pion | Le déplacer |
| Glisser à côté | Déplacer la vue |
| Pincer | Zoomer ; annule un geste commencé |
| Toucher un pion | Voir son nom, ses PV et ses états |
| Appui long | Signaler un point ; pour le MJ, modifier l'élément touché |
| Flèches ou pavé numérique | Avancer le pion d'une case (MJ : le dernier pion choisi) |
| `Maj` + flèches | Déplacer la vue |
| `Maj + L` ou bouton « Pions » | Lister ce que montre la carte |

- Sur téléphone, l'onglet **Jeu** réunit le héros, le tour, les dés et le chat. Le MJ a en plus l'onglet **Diriger**.
- **Aa** règle la taille du texte et le contraste de l'appareil.
- **Carte X** prévient toute la table qu'il faut s'arrêter ou changer de sujet. Ni le MJ ni les joueurs ne savent qui l'a levée, et rien n'est enregistré.

---

### Sécurité et Anti-Triche
- **Autorité serveur stricte :** Statistiques vitales, déplacements, brouillard de guerre, résolution des dés et inventaires validés côté backend. Limite connue : la géométrie des murs est transmise au navigateur des joueurs pour calculer la vue.
- **Contrôle des rôles :** Toutes les commandes d'arbitrage vérifient le rôle `mj` en mémoire.
- **Sauvegarde à écriture différée :** Écritures groupées et limitées à la campagne modifiée. Copies automatiques, corbeille et archive ZIP avec images : voir [Exploitation](docs/OPERATIONS.md).

---

## English Version

### Overview
Bleu Donjon is a self-hosted Virtual Tabletop (VTT) web application designed for dark fantasy immersion, dungeon exploration, and traditional tabletop roleplaying (in the spirit of classic cRPGs like *Baldur's Gate*, *Diablo II*, and immersive modules of *Foundry VTT*).

The project was called Foundry Lite up to v1.8. It is not affiliated with Foundry VTT.

The application delivers real-time multiplayer synchronization via WebSockets with strict role separation: one Game Master (GM) with optional co-GMs, up to twelve players, observers, and a read-only table screen for a TV or projector.

---

### Core Features

* **Old-School Module Look:** The interface borrows from the blue dungeon plans printed inside 1980s adventure modules: plan blue, white and ink, flat colours, Federo and Hanken Grotesk. Mustard marks the GM and the active turn, nothing else. Styles, fonts and icons are served locally, with no build step.
* **Hero Forge & Party Ledger:** 10 ancestries, 6 classes, 20-point buy or server-rolled valid spread, origin titles, custom color signatures, and real-time vital tracking.
* **Tavern Chat & Polyhedral Dice:** Real-time roleplay ledger, polyhedral runic dice (d4 to d100), rolls for players and GM alike, cinematic critical animations, compound formulas (`/roll 2d20kh1+5`, `1d20+1d4+2`), saved rolls, public, private or blind rolls, and whispers (`/w name message`).
* **Shared Initiative:** Heroes and creatures (own modifier) share one persistent order; the GM can edit, reorder, step back, or end combat. Right-click a token to edit HP, name, size, or art, lock it, or duplicate it.
* **Campaign Settings & GM Notes:** The GM can switch off speed limits, traps, damage, and vision separately, pause player movement, hide creature HP, and pin notes that never reach players.
* **Tactical Battlemap Canvas:** Free exploration outside combat, unrestricted GM moves (hold `Shift` to cross walls), per-scene grid (free or snapped, custom unit, three diagonal rules, calibrated on the image), GM undo (`Ctrl + Z`), direct trajectory ghost pathing, bounded movement radius, manual turn confirmation, and cursor-centered zoom.
* **Dynamic Lighting & Fog of War:** Day/Night cycle, hero torches (12 m), adjustable light sources, raycasted obstacle shadows, and persistent fog exploration.
* **Walls, Chasms & Doors:** Stone walls (blocking line of sight and movement), chasms and windows (blocking movement, open sight), and interactable doors with key locking.
* **Difficult Terrains & Hazards:** Mud, deep water, webs (-50% speed), fire, poison, and corrosive acid surfaces with one-click clearing.
* **Traps & Secrets:** Pit traps, bear snares, poison darts, secret passages, passive perception checks, and trigger warnings.
* **Conditions Tracker:** Blinded (blackout vision), Restrained, Asleep, Prone, Burning, Poisoned, and Invisible (client-side transparency) with round tracking.
* **Multi-Level Scenes & Teleporters:** 100% local map loading from PC, Universal VTT import (`.dd2vtt`, `.uvtt`: image, walls, doors, lights), starting view, instant scene preloading, and interactable teleporters/stairs connecting dungeon floors.
* **Anchored Keyboard Shortcuts Panel:** Collapsible right-hand panel with dedicated Player and GM tabs, on-screen trigger feedback, and full battlemap keybindings.
* **Phone, Tablet & Keyboard:** Drag your token, pan, pinch to zoom, long-press to ping or edit. On phones, a bottom tab gathers hero, turn, dice and chat. Arrow keys move a token, and a text list describes the map. Text size, contrast and screen-reader announcements are built in.
* **X-Card:** Anyone can ask the table to stop or change the subject, anonymously.
* **Shared Library & Journal:** One GM library across campaigns (creatures, props, notes, maps, images) with folders, tags and search; journal pages with per-player rights, links between pages and tokens, and private GM notes; show an image to all or some; tokens visible to chosen players only.
* **Simple Triggers:** Entering a zone sends a message, moves a door, teleports the token, or reveals something. No code, invisible to players.
* **GM's Second Device:** Pair a phone by QR code under the same identity; one-time code, removable device.
* **Sheets for Any Simple Game:** Built-in classic, generic and minimal 5E templates, or build your own without code: text, numbers, counters, checkboxes, lists, computed values, portrait, and rolls that read the sheet. Players edit their own sheet, share it or print it. NPC roster with tokens. Templates export as documented JSON.
* **Sounds & Music:** The GM uploads music and sound effects, then plays them from a phone, to the whole table or the table screen only. Everyone sets their own volume or mutes. Playlists loop or shuffle, with adjustable crossfades.
* **Scene Mood:** Each scene can carry a playlist, a light setting and animated weather. The GM switches scenes from a phone and the table screen follows, with a fade to black and the place name. Everyone can turn animations off.
* **Brick-Built Spells & Living Tokens:** Combine a shape, a matter and an ending, aim by finger, mouse or keyboard, and the whole table sees it. Purely visual: never changes rules or results. Tokens flinch, glow, and fall at 0 HP.
* **Lockpicking:** Angle the pick, hold to turn, let go before it snaps. Three tries, five difficulties, doors or chests, and a dice alternative. The right angle never leaves the server.
* **3D Rune Dice:** Carved stone dice with real physics, in five materials. Players can shake their phone to charge a throw (HTTPS required; rubbing the dice works everywhere). The server always draws the result.
* **Images on the Map:** The GM drops an image on the scene, then moves, resizes, rotates, hides or deletes it in place.
* **Investigation Board (Detective Wall):** Shared conspiracy pinboard with clue cards, evidence linking red strings, and PC image uploads.
* **Chalk Drawing & Animated Pings:** Freehand drawing with 7 colors, 3 stroke widths, ephemeral (5s fade) or permanent mode, eraser tool, and animated pings (`Alt + Click` or `I`).
* **Sandbox Freeform Props & NPCs:** Deposit chests, altars, levers, corpses, or books with PC images; 2m range check; revealable secret documents; linked door toggles; and direct chat improvisation.

---

### Technical Architecture

```text
├── data/
│   ├── campaigns/              # One directory per campaign: state, chat, automatic backups
│   ├── trash/                  # Campaigns deleted less than 30 days ago
│   ├── library/                # Each GM's library
│   ├── sounds/                 # Musiques et bruitages
│   └── assets/                 # Images
├── public/
│   ├── css/
│   │   ├── tokens.css          # Colours, type, sizes
│   │   ├── base.css            # HTML elements, focus, roles
│   │   ├── components.css      # Buttons, fields, windows, lists
│   │   └── screens.css         # Layout of each screen
│   ├── fonts/                  # Federo, Hanken Grotesk (SIL OFL 1.1)
│   ├── js/
│   │   ├── app.js              # UI, tools and shortcuts
│   │   ├── network.js          # State sync, patches, live drags, latency
│   │   ├── map-vision.js       # Vision and fog
│   │   ├── map-render.js       # Map drawing
│   │   ├── shared/             # Code shared by server and browser
│   │   ├── features/
│   │   │   ├── campaign-ui.js  # Campaign menu and dialogs
│   │   │   ├── combat-ui.js    # Initiative and token editor
│   │   │   ├── table-ui.js     # Rolls, whispers, settings, GM editors
│   │   │   └── icons.js        # SVG icons
│   │   └── vendor/
│   │       └── confetti.js     # canvas-confetti
│   ├── uploads/                # Local asset storage (inventories, maps, props, clues)
│   └── index.html              # Single page: screens and windows
├── src/
│   ├── config/
│   │   └── multer.js           # Multer storage and file type configuration
│   ├── data/
│   │   └── rpgRules.js         # Balancing tables and class definitions
│   ├── routes/
│   │   └── uploadRoutes.js     # Upload API endpoint POST /api/upload
│   ├── services/
│   │   └── roomService.js      # In-memory rooms and socket session management
│   ├── sockets/
│   │   ├── char.handler.js     # Character vitals and condition events
│   │   ├── chat.handler.js     # Chronicle messages and dice rolls
│   │   ├── inv.handler.js      # Inventory transactions
│   │   ├── map.handler.js      # Map, fog, lights, scenes, props, drawings, clues
│   │   ├── roomHandler.js      # Authentication and state synchronization
│   │   └── index.js            # Main socket router
│   └── state/
│       └── RoomManager.js      # Real-time state manager with debounced disk persistence
├── package.json
└── server.js                   # Express and Socket.io entry point
```

---

### Prerequisites and Setup

1. **Prerequisites:**
   * Node.js (v20.9 or higher)
   * Modern browser with Canvas 2D, WebSockets, and Web Audio API support

2. **Setup:**
```bash
git clone https://github.com/Tacosknight/FoundryLite.git
cd FoundryLite
npm install
```
*On macOS/Linux or PowerShell:*
```bash
cp .env.example .env
```
*On Windows (CMD):*
```cmd
copy .env.example .env
```

3. **Running:**
- Production: `npm start`
- Development: `npm run dev`
- Default URL: `http://localhost:3000`
- Docker: `docker compose up -d --build` (campaigns live in a volume)
- LAN play: share an address printed at startup, or use the **Inviter** button for a single-use link. Works without Internet. For remote play, see the tunnel guide in `docs/OPERATIONS.md`.

---

### Security and Anti-Tamper
- **Server Authority:** All vitals, inventory items, dice math, and fog exploration are verified on Node.js.
- **Role Verification:** GM-exclusive actions check session memory on every socket event.
- **Debounced Persistence:** Disk writes are debounced and limited to the campaign that changed, with automatic backups, a trash folder and ZIP archives including images.

---

### Licence / License
Ce projet est sous licence [ISC](LICENSE). Développé pour les passionnés de jeux de rôle sur table.
Distributed under the [ISC License](LICENSE). Crafted for dark fantasy tabletop enthusiasts.

Pictogrammes / Icons: [Game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Polices / Fonts: Federo, Hanken Grotesk, [SIL OFL 1.1](public/fonts/LICENSES.txt).
