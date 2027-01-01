# Guide complet

[Accueil](../README.md) · [English](GUIDE.en.md) · [Créer et rejoindre une partie](JOUER-ENSEMBLE.md) · [Exploitation et sécurité](OPERATIONS.md) · [Modèles de fiche](MODELES-DE-FICHE.md)

Aller à : [Première partie](#première-partie) · [Fonctionnalités](#fonctionnalités) · [Raccourcis clavier](#raccourcis-clavier) · [Au doigt et au clavier](#au-doigt-et-au-clavier) · [Sécurité](#sécurité-et-anti-triche) · [Architecture](#architecture)

## Première partie

Sur l'accueil, « Essayer une partie d'exemple » crée « Le Donjon bleu », dont vous êtes le MJ. Un guide en six étapes, posé sur la carte, montre les gestes utiles :

- **Montrer** centre la carte ou entoure le bouton à utiliser. **Passer** saute l'étape.
- Une étape se coche quand le geste est fait, dans l'ordre que vous voulez.
- **Fermer le guide** le range ; il se retrouve dans le menu Campagne, « Guide du MJ ».
- Le scénario est dans le Journal, lu de vous seul. Les joueurs y trouvent « La rumeur ».
- **Autres parties d'exemple**, sous ce bouton : « La Cloche du gué », une enquête presque sans combat, et « Le Phare des brumes », deux scènes avec embuscades. Chacune a son guide.
- C'est une campagne ordinaire : invitez, modifiez, supprimez. Chaque clic sur le bouton en crée une nouvelle.

## Fonctionnalités

### 1. Direction Artistique
- **Module des années 1980 :** L'interface reprend les plans de donjon imprimés en bleu à l'intérieur des couvertures des vieux modules de jeu de rôle : bleu de plan (`#1f5f8b`), bleu pâle (`#dce9ef`), encre (`#14242e`) et blanc, en aplats.
- **Typographies :** Federo pour les titres et les résultats de dés, Hanken Grotesk pour le reste, servies localement.
- **Moutarde réservée :** `#e3b021` désigne le MJ et le tour actif, rien d'autre.
- **Couleur par joueur :** Une bande ou une pastille sur la fiche, le pion et les messages.
- **Sans dépendance de style :** CSS écrit à la main, sans étape de build ni CDN.

### 2. Création de Héros & Suivi d'Équipe
- **Dix lignées et races jouables :** Humain, Elfe, Nain, Demi-Orc, Halfelin, Drakéide, Tieffelin, Gnome, Gobelin, Demi-Elfe (modificateurs de points de vie, d'énergie, vision dans le noir et passifs d'ascendance).
- **Six classes équilibrées :** Guerrier, Mage, Voleur, Clerc, Rôdeur, Paladin.
- **Attribution des caractéristiques (FOR, DEX, INT, CHA) :** Point Buy (20 points) ou tirage aléatoire d'une répartition valide des 20 points, fait par le serveur.
- **Titres d'origine dynamiques :** 23 statuts sociaux combinés à 27 concepts abstraits (ex. *« Fossoyeur des cendres »*, *« Héraut de la flamme noire »*).
- **Tableau de bord d'équipe en direct :** Suivi en temps réel des jauges, inventaires et altérations avec commandes rapides pour le MJ (`-5`, `-1`, `+1`, `+5`).
- **Gestion d'inventaire avec compression :** Téléversement d'illustrations d'objets avec conversion Canvas WebP locale.
* **Héros créé par le MJ :** onglet « Créer un héros », ou bouton du même nom dans « Équipe ». « Confier à » le donne à un joueur. Sans joueur, confiez-le plus tard depuis Campagne, Participants.

### 3. La Taverne & Moteur de Dés Runiques
- **Journal commun :** Messages et jets de dés triés par heure, filtrables, visibles à côté de la carte, de l'équipe et de l'enquête.
- **Dés polyédriques runiques :** d4, d6, d8, d10, d12, d20, d100.
- **Composeur de jets (« Composer un jet », dans le panneau de table) :** formule composée au clic, avantage et désavantage, jets nommés et enregistrés pour chaque participant.
- **Formules composées :** `/r 1d20+1d4+2`, `/r 2d20kh1+5` (avantage), `/r 2d20kl1` (désavantage), `/r 4d6dl1`. `kh`/`kl` gardent les meilleurs/pires dés, `dh`/`dl` les retirent. 100 dés au plus.
- **Visibilité d'un jet :** toute la table, lanceur et MJ, ou MJ seulement (le lanceur ne connaît pas le résultat). Le serveur choisit les destinataires. Le mode choisi vaut aussi pour `/r` et les dés du panneau, qui l'affiche.
- **Chuchotements :** menu « Écrire à » ou `/w Nom message` (`/w mj message`). Le MJ ne voit pas ceux échangés entre joueurs.
- **Tirage cryptographique :** générateur `crypto` de Node.js, côté serveur.
- **Effets cinématographiques d20 :** Le dé roule au centre de l'écran des joueurs ; il devient blanc avec des confettis sur un 20 naturel, rouge sur un 1 naturel.

### 4. Carte Tactique & Moteur Canvas Avancé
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

### 5. Lumière Dynamique & Brouillard de Guerre
- **Plein Jour vs Nuit Obscure :** Bascule en un clic de l'ambiance lumineuse du donjon. La nuit, la carte du MJ s'assombrit un peu hors des lumières, sans rien cacher.
- **Ombres portées et calcul de visibilité :** L'obscurité masque la carte aux joueurs avec opacité réglable ; les sources lumineuses percent le brouillard selon le rayon réel.
- **Torches héroïques portatives :** Rayon lumineux de 12 m activable par chaque héros (`T` ou bouton d'interface).
- **Foyers lumineux & Braseros fixes (MJ) :** Dépôt libre sur la carte (`L`, 12 m par défaut) ; clic droit pour régler la portée, éteindre ou retirer.
- **Exploration persistante du brouillard :** Les zones explorées restent visibles en mémoire pour les aventuriers.
- **Pinceaux de brouillard pour le MJ :** Révéler ou masquer (`J` pour basculer) au rectangle (`F`), au cercle (`H`) ou au polygone (`Shift + H`), ou tout recouvrir (`Shift + F`).

### 6. Murs, Gouffres & Portes Interactives
- **Murs de pierre (`W`) :** Segments opaques bloquant à la fois le regard et le passage physique.
- **Gouffres & Failles (`G`) :** Précipices infranchissables pour les pions, mais transparents à la ligne de vue et à la lumière.
- **Fenêtres (`Shift + W`) :** On voit au travers, on ne passe pas.
- **Portes interactives (`D`) :**
  * Passages ouvrables et fermables au clic par le MJ ou par les joueurs à portée (< 2m / 120 px, touche `E`).
  * Verrouillage par le MJ (clic droit, réglages de la porte) empêchant l'ouverture par les joueurs. Une difficulté peut rendre la serrure crochetable.
- **Aimantation intelligente (Snapping) :** Jonction automatique des sommets des murs, et des murs sur la grille si la scène est aimantée.
- **Outil de démolition (`X`) :** Destruction rapide de n'importe quel segment.

### 7. Terrains Difficiles & Zones de Danger
- **Terrains ralentissants :** Marais (`1`), Eau profonde (`2`), Gravats (`3`), Toiles d'araignée (`4`) divisant la vitesse par deux (50%).
- **Zones de danger actif :**
  * Flammes (`5`) : 4 dégâts continus + statut Brûlé.
  * Poison (`6`) : 3 dégâts continus + statut Empoisonné.
  * Acide (`7`) : 5 dégâts corrosifs immédiats.
- **Zones réglables :** clic droit du MJ pour changer nom, dégâts (nombre ou formule comme `2d6+1`) et état infligé.
- **Dissipation de zone (`8`) :** Retrait d'un clic d'une surface d'effet.
- **Déclencheurs (`9`) :** entrer dans la zone envoie un message, agit sur une porte, téléporte le pion ou révèle un pion, un piège, le brouillard d'une zone ou une page du journal. Cinq actions au plus, une seule fois ou à chaque passage. Les joueurs ne voient pas la zone. Toute zone peut porter un déclencheur (clic droit).

### 8. Pièges & Secrets Détectables
- **Mécanismes dissimulés :** Fosse secrète (`Shift + 1`, DD 12), Mâchoires d'acier (`Shift + 2`, DD 13), Fléchettes empoisonnées (`Shift + 3`, DD 14), Passage secret (`Shift + 4`, DD 13).
- **Perception Passive automatique :** Si la perception passive d'un aventurier atteint le Degré de Difficulté (DD) du piège alors qu'il se trouve dans son champ de vision, le mécanisme est automatiquement révélé.
- **Déclenchement physique :** Si un pion franchit la case d'un piège dissimulé, son mouvement est immédiatement interrompu et l'alerte retentit.
- **Panneau d'administration des pièges (`K`, ou clic droit sur un piège) :** Nom, difficulté, dégâts, état infligé, révélation manuelle, désamorçage ou réarmement par le MJ.

### 9. Conditions & Altérations d'État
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

### 10. Gestionnaire de Scènes & Téléporteurs (Donjons Multi-Niveaux)
- **Stockage 100% local depuis le PC :** Remplacement des URLs externes par un gestionnaire de fichiers qui charge directement les cartes depuis l'ordinateur du MJ.
- **Import Universal VTT :** Un fichier `.dd2vtt`, `.uvtt` ou `.df2vtt` devient une scène à l'échelle, avec image, murs, portes et lumières.
- **Vue de départ :** Position et zoom à l'ouverture de la scène, où le groupe arrive.
- **Préchargement complet (Preload) :** Possibilité de précharger toutes les scènes et étages du donjon en arrière-plan pour éliminer tout temps de chargement lors des transitions.
- **Téléporteurs & Escaliers interactifs (`Shift + T`) :**
  * Pose de bornes de transition au sol (escaliers descendants, portails arcaniques, trappes).
  * Déclenchement par le serveur lorsque le pion d'un joueur entre dans la zone du téléporteur, même si celui-ci reste invisible aux joueurs : transition immédiate de toute la table vers la scène cible aux coordonnées définies.
  * Démantèlement d'escalier via l'outil dédié (`Shift + X`).

### 11. Volet Ancré des Raccourcis Clavier Tactiques
- **Panneau ancré rétractable :** Volet fixé à droite de l'écran, actif exclusivement sur la page Carte Tactique.
- **Onglets dédiés Joueur et MJ :** Vue synoptique de toutes les touches d'action rapides (déplacement, caméra, zoom, torche, portes, tours, craie, pings, murs, pièges, monstres...).
- **Feedback visuel discret (HUD Toast) :** Confirmation en temps réel de chaque raccourci activé sans perturber la partie.
- **Protection de saisie :** Les raccourcis sont ignorés intelligemment si l'utilisateur saisit du texte dans un champ ou si une modale est ouverte.

* **Téléphone, tablette, clavier :** voir [Au doigt et au clavier](#au-doigt-et-au-clavier).

### 12. Le Carnet d'Enquête & Mur de Liens Collaboratif
- **Mur de détective partagé :** Espace d'investigation où aventuriers et MJ épinglent des indices, témoignages, rumeurs, portraits de suspects et parchemins.
- **Ficelles d'investigation rouges :** Outil interactif permettant de relier deux indices entre eux pour tracer des déductions et hypothèses collectives.
- **Épinglage libre :** Création de fiches d'indices avec nom, type, texte, couleur et illustration locale depuis le PC.
- **Zéro automatisme contraignant :** Outil purement narratif favorisant la réflexion et l'immersion d'enquête.

### 13. Dessin Libre & Craie Tactique Éphémère (Pings)
- **Craie tactile à main levée (`Q`) :** Permet aux joueurs et au MJ d'esquisser des manœuvres, fissures, barricades improvisées ou zones d'embuscade.
- **Palette flottante complète :** 7 couleurs thématiques (craie blanche, or, sang, céruléen, émeraude, violet améthyste, pierre ardoise) et 3 calibres de pointe (Fine, Moyenne, Large).
- **Mode Éphémère vs Permanent :**
  * *Éphémère (~5 secondes) :* Le trait disparaît tout seul avec fondu arcanique progressif.
  * *Permanent :* Le croquis reste ancré sur la carte jusqu'à son effacement.
- **Gomme à craie (`Shift + Q`) :** Chacun efface ses propres traits permanents ; le MJ efface tous les traits.
- **Signaux d'attention lumineux (Pings, `Alt + Clic` ou `I`) :** Halo lumineux animé avec ondes sonores et badge de l'émetteur pour désigner un élément en une seconde.

### 14. Fiches de PNJ & Objets Personnalisables "Bac à Sable"
- **Dépôt d'éléments interactifs (`Shift + O`) :** Coffres vermoulus, autels de sang, leviers en bronze, cadavres à fouiller, grimoires anciens, statues avec icônes runiques (`[■]`, `[T]`, `[+]`, `[B]`, `[X]`, `[S]`, `[♨]`, `[O]`, `[#]`, `[?]`).
- **Illustrations locales depuis le PC :** Import direct d'images de décor via téléversement sécurisé.
- **Règle tactile de portée (< 2m / 120 px) :** Les joueurs doivent s'approcher à portée pour ouvrir la fiche narrative de l'objet.
- **Documents secrets & Notes privées :**
  * Parchemin scellé révélable ou masqué aux joueurs en un clic (« Montrer le document »).
  * Notes secrètes réservées au MJ (pièges, trésors, conséquences).
- **Actionnement de portes liées :** Possibilité de lier un levier à une porte du donjon et de l'actionner directement depuis la fiche (`[⊓ Actionner Porte]`).
- **Épinglage sur le Mur d'Enquête :** Export instantané de l'objet et de ses indices vers le Carnet d'Enquête (`[# Épingler Enquête]`).
- **Improvisation sans script :** Espace libre pour formuler des actions (*"Je verse de l'eau bénite sur l'autel"*) transmises directement dans le chat de taverne.

### 15. Préparer & Réutiliser
- **Bibliothèque commune (Campagne, Bibliothèque) :** créatures, objets, notes, cartes et images du MJ, disponibles dans toutes ses campagnes. Dossiers, étiquettes, recherche, export et import. Une créature reposée arrive avec tous ses PV et sans état.
- **Jeton depuis une image :** cadrage au doigt ou à la souris, découpe ronde faite dans le navigateur.
- **Journal partagé :** pages rangées par dossier, lues ou modifiées selon les droits de chacun, avec notes réservées au MJ. `[[Titre]]` mène à une autre page ; une page liée à un pion s'ouvre d'un clic droit ou d'un appui long.
- **Image montrée :** à toute la table ou à quelques participants, écran de table compris.
- **Pions réservés :** visibles par certains joueurs, ou par le MJ seul.
- **Second appareil du MJ (Campagne, Lier mon téléphone) :** un QR code lie son téléphone à la même identité.

### 16. Second écran du MJ
- **Onglet Diriger (téléphone du MJ) :** tours, ordre, pause, PV, états, notes et cadrage de l'écran de table.
- **Secrets sur le téléphone :** messages privés, jets cachés et notes ne sont plus envoyés à l'ordinateur.

### 17. Fiches pour n'importe quel jeu
- **Modèles (Campagne, Modèles de fiche) :** « Bleu Donjon », « Générique », « 5E minimal », ou le vôtre, composé sans code. Export et import en JSON ([format](MODELES-DE-FICHE.md)).
- **Fiche vivante :** remplie par son joueur, jets calculés avec ses valeurs, privée tant qu'elle n'est pas montrée, imprimable.
- **PNJ (Campagne, PNJ) :** une fiche par PNJ, autant de pions que voulu, réutilisable dans toutes les campagnes.

### 18. Sons et musiques
- **Préparer (Campagne, Sons) :** musiques et bruitages du MJ, en MP3, OGG, WAV ou M4A.
- **Lancer (Diriger, Sons) :** bruitages en un appui, une musique en boucle, pour toute la table ou l'écran de table seul.
- **Listes de lecture :** dans l'ordre ou en aléatoire, morceau suivant, fondu réglable entre deux musiques.
- **Chez soi :** chaque participant règle ou coupe le son de son appareil. « Sorts, coups et portes » règle à part les sons fabriqués par l'application.

### 19. Ambiance des scènes et images sur la carte
- **Ambiance (Diriger, Scènes) :** chaque scène a sa liste de lecture, sa lumière et sa météo (pluie, neige, brume). Ouvrir une scène depuis le téléphone suffit : l'écran de table et les joueurs suivent, avec un fondu au noir et le nom du lieu.
- **Moments forts :** un 20 naturel public ou un héros qui tombe est souligné par une image et un son.
- **Images :** glissez un fichier sur la carte, ou « Ajouter une image » au téléphone ; déplacez, redimensionnez, pivotez, cachez ou supprimez sur place.
- **Animations :** chacun peut les couper sur son appareil (bouton « Aa »).
- **Retours visuels (bouton « Aa », propres à chaque appareil) :** « Intensité des effets » de 0 à 100 % ; « Secousse de la carte », à 0 au départ, seulement pour un coup lourd, une explosion ou une rupture en vue ; « Sans éclats de lumière ».

### 20. Dés runiques en 3D
- **Mes dés :** l'icône à côté des dés rapides ouvre le choix de la matière : Pierre, Braise, Glace, Foudre, Ronces, Os gravé, Verre étoilé, Métal de forge, Bois et mousse ou Nacre.
- **Plateau de lancer :** au même endroit, choisissez Feutre de taverne, Dalle de runes, Carte ancienne, Pont de bateau ou Autel nocturne. « Aucun » garde le cercle de runes. Toute la table voit votre dé et votre plateau.
- **Jet privé ou caché :** toujours en pierre, sans plateau, sans effet ni son, pour ne pas dire qui lance.
- **Charger le lancer :** cochez l'option, touchez un dé, secouez le téléphone, puis arrêtez-vous : les dés partent. Sans adresse en `https://`, frottez les dés du doigt.
- **Sans tricherie :** le serveur tire le résultat ; la force ne change que l'élan. Toute la table et l'écran de table voient le même lancer.

### 21. Sorts en briques & pions vivants
- **Composer :** sur la fiche, « Nouveau sort » assemble une forme (20), une matière (24) et un effet final (18), avec couleur, taille et durée. L'aperçu se met à jour aussitôt. Sans réglage : un cercle de runes neutre. Image au choix ; le MJ peut ajouter un de ses bruitages.
- **Lancer :** « Sorts » sur le téléphone, ou l'orbe du rail. Touchez la cible puis « Lancer » ; à la souris, un clic ; au clavier, flèches puis `Entrée`, `Échap` annule.
- **Liste complète :** formes, matières, effets finaux et modèles sont décrits dans [SORTS.md](SORTS.md).
- **Essayer sans table :** « Essayer les sorts », sur l'accueil. Glissez votre pion, touchez l'ennemi : le sort choisi part. L'ennemi ne bouge pas. Vos sorts restent dans ce navigateur ; « Exporter », puis « Importer un sort » sur une fiche, les amène en partie.
- **Laisser un sort en place :** « Reste sur la carte », de 1 à 20 manches, pour un cercle, un carré, un mur, un dôme, une colonne du ciel, une pluie, un vortex, un nuage, une arme spectrale, une aura, des gardiens ou un sort sur soi. Une manche en moins à chaque fin de manche ; hors combat, il reste. La fin du combat efface tout. Huit au plus par scène.
- **Le retirer :** clic droit ou appui long sur le sort, ou « Sorts » sous la carte. Le MJ les retire tous, un joueur les siens. Le MJ peut aussi « Diminuer » les manches et la taille.
- **Le déplacer (MJ) :** même menu, « Déplacer », puis cliquez sur sa nouvelle place. Au doigt : touchez la place, puis « Poser ici ». Au clavier : flèches, Entrée, et Q ou E pour pivoter un mur ou un carré. Une aura ou des gardiens suivent leur pion.
- **Concentration :** cochez « Demande de la concentration » sous « Reste sur la carte ». Le lanceur n'en tient qu'un à la fois. S'il est blessé, une barre donne le DD au MJ et à lui : lancez le dé, puis « Maintenir » ou « Rompre ». Le sort s'efface seul s'il tombe à 0 PV, s'endort ou quitte la carte.
- **Partir d'un sort connu :** vingt-six modèles (Boule de feu, Bouclier, Esprits gardiens, etc.) remplissent les réglages. Tout reste modifiable.
- **Chaîne :** touchez jusqu'à quatre cibles, puis « Lancer ». « Retirer la dernière » corrige ; au clavier, `Espace` choisit et `Entrée` lance.
- **Gardiens :** ils partent sans viser et suivent le pion. Ils s'effacent s'il disparaît de la vue.
- **Partager :** « Exporter » enregistre le sort et son image dans un petit fichier ; « Importer un sort » l'ajoute à une autre fiche. Le bruitage reste dans la campagne.
- **Un sort posé qui agit :** dans le compositeur, « Effet sur la zone » : dégâts, jet et difficulté, état, terrain difficile, tout le monde ou les adversaires seulement. Mur de feu, Toile d'araignée et sept autres modèles l'ont déjà.
- **Quand il agit :** à son apparition, quand on y entre ou le traverse, quand il arrive sur quelqu'un, et en fin de tour. Une fois par tour et par créature ; hors combat, à chaque entrée. Le dé se lance seul, le MJ règle les PV.
- **À savoir :** sans « Effet sur la zone », un sort reste une image : ni PV, ni état, ni jet. L'état donné dure une manche, même si l'on sort de la zone. Un lanceur caché ou une cible hors de vue ne se devinent pas.
- **Pions vivants :** des PV perdus montrent un coup et un léger recul ; à partir de 40 % des PV d'un seul coup, il est plus lourd (si les barres de PV sont montrées). Un soin, un état gagné ou perdu et une chute à 0 PV ont chacun leur signe.
- **D'où vient le coup :** du pion dont c'est le tour, si vous le voyez. Sinon, le contact n'indique aucune direction.
- **Sort puis PV retirés :** si un sort vient de toucher le pion, seul le chiffre s'ajoute, sans second coup.
- **Déplacements et portes :** un pion glisse vers sa place confirmée et le battant d'une porte tourne. La partie, elle, est déjà à jour.

### 22. Crochetage
- **Jouer :** cliquez sur une porte verrouillée proche, ou ouvrez un coffre. Orientez le crochet, maintenez pour tourner : plus la serrure tourne, plus l'angle est bon. Relâchez quand elle tremble, sinon le crochet casse.
- **Essais :** trois, puis il faut attendre son tour suivant. Hors combat, le MJ les redonne.
- **MJ :** clic droit sur la porte, ou fiche de l'objet, pour choisir parmi cinq difficultés. Un coffre peut montrer son document et ouvrir une porte.
- **Aux dés :** « Lancer les dés à la place » joue un d20 (plus Dextérité si la fiche en a une). Chaque jet coûte un essai.

### 23. Tables aléatoires et machine à sous
- **Écrire :** menu Campagne, « Tables aléatoires » (sur téléphone : Diriger, « Tables »). Un résultat par ligne. Sans nombre, chances égales ; avec « 1-3 : », « 4 : », chacun choisit son poids. Une liste copiée d'un tableur se colle telle quelle.
- **Enrichir :** « 2d6 pièces d'or » lance les dés, « [Butin] » tire aussi dans la table Butin.
- **Tirer :** le résultat ne s'affiche que pour le MJ. « Montrer à la table » lance la machine à sous chez tout le monde : trois rouleaux s'arrêtent sur le nombre tiré, puis un ticket donne le résultat. « Cacher le nom de la table » affiche « Tirage du MJ ».
- **Partager :** « Exporter » enregistre la table et celles qu'elle cite dans un petit fichier ; « Importer une table » les ajoute sans remplacer les vôtres.
- **Sans animation :** la machine apparaît déjà arrêtée, avec le ticket. Le résultat reste dans le journal.

### 24. Plusieurs pions à la fois (MJ)
- **Choisir :** outil « Choisir plusieurs pions » du rail, puis entourez ou touchez les pions. Avec l'outil Sélection, `Shift + glisser` entoure et `Shift + clic` ajoute ou retire un pion. « Liste » permet de cocher sans viser.
- **Agir :** glissez un pion choisi pour déplacer tout le groupe, ou utilisez les flèches. La barre du haut gère PV, états, visibilité, copie et suppression.
- **Murs :** un seul pion arrêté bloque tout le groupe. « Traverser les murs » refait le déplacement.
- **Autre scène :** copiez, changez de scène, collez. Le groupe arrive au milieu de la vue. Les héros ne se copient pas.

### 25. Langue
- **Choisir :** lien « English » en bas de l'accueil, ou bouton « Aa », « Langue ». La page se recharge. Le choix vaut pour cet appareil seulement.
- **Table mixte :** chacun lit les menus, erreurs et annonces du jeu dans sa langue. Les messages et les noms écrits par la table ne changent pas.

### 26. Contenu 5E
- **Ouvrir :** menu Campagne, « Contenu 5E » (sur téléphone : Diriger). Les joueurs ont « Sorts et objets 5E » dans l'onglet Équipe, sans les créatures.
- **Chercher :** par nom français ou anglais, puis avec les deux filtres.
- **Poser une créature :** choisissez un nombre, puis « Poser sur la carte ». Les pions arrivent au centre de la vue, chacun avec ses points de vie. « Ajouter aux PNJ » la garde pour plus tard.
- **Jouer la créature :** « Ouvrir la fiche ». Chaque attaque a deux lignes à lancer, le toucher et les dégâts. Tout se modifie ; la créature d'origine reste intacte dans « Contenu 5E ».
- **Donner un sort ou un objet :** le MJ choisit le héros, un joueur l'ajoute au sien. Tout peut aussi se faire depuis la fiche.
- **Depuis la fiche d'un héros (modèle 5E) :** « Sorts et objets 5E » ouvre un volet. Glissez une ligne sur la fiche, ou touchez son bouton +. Cliquez sur un nom pour lire le texte.
- **Jets d'une arme :** « toucher », dégâts, et une ligne à deux mains si elle est polyvalente. Ils suivent le niveau, la Force ou la Dextérité. L'arme va aussi dans le sac.
- **Jets d'un sort :** l'attaque s'il en demande une, puis son premier jet de dégâts ou de soins. Si le DD des sorts est à 0, la fiche propose de le remplir.
- **Lancer plus haut :** sous le sort, choisissez « Lancer au niveau », puis lancez ses dés. « Dépenser l'emplacement » le décompte.
- **Emplacements de sorts :** choisissez le « Type de lanceur ». Ils suivent le niveau du héros ; « Récupérer les emplacements » les rend après un repos. « Réglage à la main » les laisse libres.
- **Classe d'armure :** une armure ajoutée est portée si la place est libre. Cochez ou décochez « Porté » : la classe d'armure se recalcule. Un objet magique se coche une fois lié.

### 27. Préparer une rencontre 5E
- **Ouvrir :** menu Campagne, « Préparer une rencontre » (sur téléphone : Diriger, « Rencontre »).
- **Les héros :** leur niveau vient de leur fiche. Corrigez-le, retirez un absent ou ajoutez un personnage.
- **Choisir :** touchez + à droite d'une créature, puis réglez leur nombre. La difficulté se met à jour aussitôt.
- **Poser :** centrez la vue, puis « Poser sur la carte ». « Poser cachée aux joueurs » laisse les pions invisibles : sélectionnez le groupe pour les montrer.
- **Garder :** donnez un nom, puis « Garder ». La rencontre se retrouve ici et dans la bibliothèque, pour toutes vos campagnes.

### 28. Jouer par Internet
- **Ouvrir (MJ)** : **Campagne**, **Jouer par Internet**, **Ouvrir la table sur Internet**, depuis l'ordinateur où tourne Bleu Donjon. Ouvrez-la un quart d'heure avant la partie : Cloudflare tarde parfois à publier l'adresse.
- **Nouveau joueur** : **Inviter une nouvelle personne**. Le lien porte déjà la bonne adresse.
- **Joueur qui revient** : **Copier son lien** à côté de son nom. Il retrouve sa place et son héros.
- **Finir** : **Couper l'accès**. L'adresse change à la prochaine ouverture. Limites et dépannage : [Jouer à distance](OPERATIONS.md#jouer-à-distance-tunnel).

### 29. Métamorphose
- **Transformer (MJ) :** ouvrez un pion, puis « Métamorphose ». Partez d'une créature 5E ou d'un PNJ du recueil, ou écrivez la forme à la main.
- **PV de la forme :** les dégâts les touchent d'abord, le surplus passe aux vrais PV. À 0, le pion reprend sa forme. Un soin va aux vrais PV. Laissez 0 pour ne changer que l'apparence.
- **Un joueur :** sur la fiche de son héros, « Permettre une forme » ajoute une forme à sa liste (20 au plus). Il la prend et la quitte seul, depuis sa fiche.
- **Déguiser une créature :** cochez « Cacher sa vraie identité aux joueurs ». Ils ne reçoivent que la forme. Pour vous, un masque marque le pion.
- **Revenir :** « Reprendre sa forme ». Nom, image, taille et place reviennent. La fiche et les jets n'ont pas changé.

### 30. Combats de boss (MJ)

- **Choisir :** « Combat de boss » dans le menu Campagne, ou « Boss » dans « Diriger ». « Poser sur la carte », ou « Créer son arène » pour une scène prête à jouer.
- **Attaquer :** au tour du boss, choisissez une attaque dans son panneau et visez. Une grande attaque s'annonce, puis tombe à son tour suivant : « Résoudre ». Le dé de chaque héros se lance seul ; réglez les PV perdus, puis « Appliquer ».
- **Bourgeons et échos :** Roncevieille sème des bourgeons, la Liche laisse des échos. Un héros voisin touche l'objet à son tour pour le détruire, sans jet. Au tour suivant du boss, faites-le partir, différez-le ou enlevez-le.
- **Poteaux :** la charge de Brise-Fer s'arrête au premier poteau et le brise. Déplacez son pion jusqu'au cercle pointillé. Il est déstabilisé : le prochain coup lui fait moitié plus de dégâts. Ailleurs que dans son arène, « Placer les poteaux ».
- **Têtes :** face à l'Hydre, le joueur choisit la tête ou le corps avant ses dés. Une tête coupée repousse une fois ; un héros voisin peut neutraliser le moignon à son tour, sans jet.
- **Blesser le boss :** « Dégâts au boss », avec le héros qui frappe. La garde et la limite entre deux phases se calculent seules.
- **Refuges :** « Refuges et arène », puis touchez les cases à l'abri de la fournaise.
- **Composer le vôtre :** « Mes boss », puis « Créer un boss », ou « Copier et modifier » un boss fourni. Une à trois phases, douze attaques au plus, avec bourgeons ou échos si vous voulez. Un fichier permet de le partager.
- **Règles et attaques :** dans [BOSS.md](BOSS.md).

### 31. Assembler un lieu (MJ)

- **Ouvrir :** « Assembler un lieu », dans le menu des scènes ou « Gérer les scènes ».
- **Poser :** choisissez une salle, puis une case du plateau. Touchez une salle posée pour la tourner, la déplacer, la retirer ou régler ses côtés.
- **Créer :** « Créer la scène » l'ajoute à la liste, avec murs, portes et lumières. « Ajouter à la scène ouverte » pose les salles sur la carte en cours.
- **Refaire :** « Repartir de ce plan », dans la liste des scènes.
- **Mécanismes :** choisissez une salle posée pour relier ses vannes à une porte, ses trappes et portails à une arrivée, et remplir ses coffres. Sur la carte : clic droit ou appui long.
- **Énigmes :** dalles, balances, statues tournantes et labyrinthe de miroirs se jouent. Choisissez la porte à ouvrir sous « Énigme ». Sur la carte, clic droit sur une pièce : solution, indices et effet. Détail : [SALLES.md](SALLES.md).
- **Donjon au hasard :** en haut de « Assembler un lieu ». Thème, taille et difficulté, puis « Tirer un donjon ». Le plan arrive avec monstres, coffres, leviers et pièges ; changez ce que vous voulez, puis « Créer la scène ».
- **Habitants :** choisissez une salle posée, puis Faible, Modérée ou Élevée. « Peupler tout le lieu » fait toutes les salles vides et les coffres vides. Le niveau des héros se corrige sous « Le groupe ».
- **Sur la carte :** clic droit ou appui long sur un monstre pour « Révéler la salle » ou « Combat avec la salle ». L'initiative ne prend que les salles vues par un héros.
- **Butin :** dans un coffre, pièces d'or et objets, à la main ou « Remplir au hasard ». Le joueur ouvre, puis « Prendre » ou « Tout prendre ».
- **Butin des vaincus :** un monstre tombe, « Butin à valider » vous propose ce qu'il laisse. Laissez, changez ou refusez. Les héros proches fouillent ensuite son pion ; retiré, il laisse un sac. « Butin », dans l'éditeur du pion, le prépare d'avance. Tirage à couper dans les réglages de la campagne.
- **Expérience :** le combat fini, « Expérience à valider » additionne les PX des vaincus. Partagez, changez ou refusez. Un héros prêt à monter de niveau s'y affiche aussi. Il faut une fiche avec « Niveau » et « Expérience (PX) », comme « 5E minimal ».
- **Repos :** le bouton « Repos », hors combat. Court : vous choisissez les dés de vie dépensés. Long : tout revient au maximum. Ctrl + Z rend l'état d'avant ; les attaques rendues aux monstres des autres scènes restent rendues.
- **Marchands :** « Marchands », dans le menu des pions ou dans « Diriger ». Donnez un nom et un type, retouchez le stock et les prix, puis « Poser le marchand ». « Boutique », dans l'éditeur d'un pion, fait de même pour un PNJ déjà là. Ouvrez-la à qui s'approche ou à toute la table. Un achat est immédiat ; une vente attend votre accord dans « Demandes », où vous pouvez changer le prix.
- **Pièces :** chaque héros paie avec celles de son sac. « Donner des pièces », dans son inventaire, en passe à un autre héros.
- **Dessiner la vôtre :** « Dessiner une salle ». Tracez murs et sol, posez meubles et feux, donnez un nom, puis « Enregistrer cette salle ». Elle rejoint « Mes salles » et se raccorde à toutes les autres.
- **Être prévenu :** l'éditeur signale un passage coupé ou trop étroit. Vous pouvez enregistrer quand même.
- **Partager :** choisissez votre salle, puis « Enregistrer dans un fichier ». « Importer une salle » la relit.
- **Salles et raccords :** dans [SALLES.md](SALLES.md).

### 32. Attaques des monstres (MJ)

- **Ouvrir la fiche :** pendant un combat, cliquez sur le monstre. Hors combat : clic droit sur le pion, fiche du PNJ ou « Diriger », puis « Attaques ».
- **Attaquer :** choisissez l'attaque, puis cliquez sur le héros. Pour un souffle ou un cri, cliquez l'endroit visé. L'attaque part aussitôt.
- **Régler les PV :** si le héros est touché, le total des dés est proposé. Modifiez-le, puis « Appliquer », ou « Aucun PV perdu ». La case de l'état (À terre, Empoisonné…) est cochée d'avance.
- **Attaques multiples :** le bouton en tête de la fiche. Cliquez sur un héros : les attaques partent l'une après l'autre, puis un seul panneau donne le détail et le total. Hors de portée, une attaque est signalée et ne part pas.
- **Le héros tombe avant la fin :** cliquez sur un autre héros pour le reste, ou « Arrêter là ».
- **Changer la suite :** écrivez le nombre de chaque attaque, dix coups au plus. La suite reste sur la fiche du monstre ; « Reprendre la suite officielle » l'efface.
- **Limites par jour :** « Reste 1 sur 2 » à côté de l'attaque. Cliquez dessus pour rendre un usage. « Nouveau jour » les rend à tous les monstres, sur toutes les scènes.
- **Attaque chargée :** un « ! » marque le monstre. Elle part seule au début de son prochain tour. « Lâcher maintenant » et « Annuler la charge » sont sur sa fiche.
- **Trop loin ou derrière un mur :** la fiche le dit. « Attaquer quand même » passe outre, pour une cible unique.
- **Un héros attaque :** son jet ouvre le même panneau, avec l'ennemi le plus proche. Mauvais ennemi : cliquez sur le bon. « Manqué » ferme sans rien retirer.
- **Monstre fait à la main :** réglez « Corps » et « Force du monstre » en bas de sa fiche d'attaque.
- **Vos attaques :** « Créer une attaque », ou « Copier » à côté d'une attaque. L'aperçu joue l'animation. Elle s'ajoute en tête de la fiche, avec l'étiquette « à vous » ; « Modifier » permet aussi de la supprimer. « Garder et partager » la range dans la bibliothèque ou dans un fichier.
- **À savoir :** seules les attaques sur un héros s'enchaînent ; un souffle, un cri ou une attaque chargée se lance à part. Un boss garde son propre panneau. Avec les secrets gardés au téléphone, la fiche n'est que sur le téléphone.

### 33. Demandes au MJ et actions comptées

- **Côté joueur :** faites comme d'habitude. Un gain (objet, pouvoir, soin, repos, caractéristique, attaque) s'affiche « En attente du MJ ». « Annuler » le retire. Dix demandes au plus à la fois.
- **Côté MJ :** le panneau « Demandes des joueurs », ou « Diriger » sur téléphone, montre qui, quoi, et la valeur avant et après. « Accepter », « Refuser », ou « Tout accepter » pour un héros. Un co-MJ peut répondre aussi.
- **Toujours libre :** perdre des PV, dépenser un emplacement, noter ses jets contre la mort, jeter un objet, mettre ou enlever une armure déjà possédée, portrait, histoire et notes.
- **Fiche neuve :** le joueur la remplit, puis « Envoyer au MJ ». Acceptée, elle se verrouille. Pour un passage de niveau : ouvrez sa fiche, « Rouvrir la fiche ». Les héros du modèle classique sont verrouillés dès leur création.
- **En combat, à son tour :** la première attaque ou le premier sort prend l'action, le suivant l'action bonus, le reste se demande. Une métamorphose prend l'action. Portes et torches ne comptent pas. Les dégâts non plus.
- **Hors de son tour :** l'attaque ou le sort devient une réaction à accepter, une par manche.
- **Corriger le compteur (MJ) :** cliquez sur « Action », « Action bonus » ou « Réaction », sous le nom du combattant actif. « Attaques par action » se règle sur la fiche du héros.
- **Jet libre :** le panneau des PV le signale quand les dés d'un joueur ne viennent pas de sa fiche.
- **Tout couper :** « Réglages » de la campagne, « Les joueurs demandent avant de gagner quelque chose » et « Compter les actions en combat, réactions à demander ».
- **À savoir :** le logiciel ne sait pas si un sort coûte une action ou une action bonus. Il compte dans l'ordre. Une demande d'action tombe quand le tour ou la scène change.

## Raccourcis clavier
| Raccourci | Rôle | Action |
| :--- | :--- | :--- |
| `V` | Tous | Mode Sélection & Déplacement de pion |
| `O` | Tous | Mode Vue Caméra libre (Pan) |
| `C` ou `Espace` | Tous | Centrer la caméra sur son héros (ou vue globale) |
| `+` / `-` / `0` | Tous | Zoom avant / Zoom arrière / Réinitialiser à 100% |
| `T` | Joueur | Allumer / Éteindre sa torche portative (12 m) |
| `E` | Joueur | Actionner la porte la plus proche (< 2 m) |
| `P` | Joueur | Confirmer et terminer son tour de jeu |
| `M` | Tous | Réglette tactique de mesure de distance ; les autres la voient en direct s'ils en voient les deux bouts |
| `Q` | Tous | Craie tactique (dessin libre éphémère ou permanent) |
| `Shift + Q` | Tous | Gomme à craie (ses propres traits ; tous pour le MJ) |
| Clic droit sur un pion, une porte, un piège, une zone ou une note | MJ | Modifier l'élément |
| `Maj` pendant un glisser | MJ | Faire traverser les murs au pion |
| `Shift + S` | MJ | Choisir plusieurs pions |
| `Shift + glisser` / `Shift + clic` | MJ | Entourer des pions / en ajouter ou en retirer un |
| `Ctrl + C` / `Ctrl + V` / `Suppr` / `Échap` | MJ | Pions choisis : copier / coller / supprimer / ne plus choisir |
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

## Au doigt et au clavier
| Geste | Effet |
| :--- | :--- |
| Glisser son pion | Le déplacer |
| Glisser à côté | Déplacer la vue |
| Pincer | Zoomer ; annule un geste commencé |
| Toucher un pion | Voir son nom, ses PV et ses états ; fouiller un vaincu marqué d'un sac |
| Appui long | Signaler un point ; pour le MJ, modifier l'élément touché |
| Flèches ou pavé numérique | Avancer le pion d'une case (MJ : le dernier pion choisi) |
| `Maj` + flèches | Déplacer la vue |
| `Maj + L` ou bouton « Pions » | Lister ce que montre la carte |

- Sur téléphone, l'onglet **Jeu** réunit le héros, le tour, les dés et le chat. Le MJ a en plus l'onglet **Diriger**.
- **Aa** règle la taille du texte et le contraste de l'appareil.
- **Carte X** prévient toute la table qu'il faut s'arrêter ou changer de sujet. Ni le MJ ni les joueurs ne savent qui l'a levée, et rien n'est enregistré.

## Sécurité et Anti-Triche
- **Autorité serveur stricte :** Statistiques vitales, déplacements, brouillard de guerre, résolution des dés et inventaires validés côté backend. Limite connue : la géométrie des murs est transmise au navigateur des joueurs pour calculer la vue.
- **Contrôle des rôles :** Toutes les commandes d'arbitrage vérifient le rôle `mj` en mémoire.
- **Sauvegarde à écriture différée :** Écritures groupées et limitées à la campagne modifiée. Copies automatiques, corbeille et archive ZIP avec images : voir [Exploitation](OPERATIONS.md).

## Architecture

Un serveur Node.js (Express 5, Socket.io) fait autorité. Le navigateur reçoit seulement ce que son rôle a le droit de voir. Interface en JavaScript et CSS sans étape de construction.

| Dossier | Contenu |
| :--- | :--- |
| `src/sockets/` | Commandes reçues en direct : carte, dés, fiches, sons, sorts, serrures |
| `src/rules/` | Règles pures : dés, brouillard, déplacements, déclencheurs, serrures |
| `src/security/` | Autorisations et filtre de tout ce qui sort vers chaque appareil |
| `src/state/`, `src/persistence/` | État des campagnes, écriture sur disque, migrations |
| `src/services/`, `src/routes/` | Images, sons, archives, bibliothèque, connexion |
| `public/js/` | `app.js` (socle, chargé en premier), `map-*.js` (carte), `network.js` (réseau) ; `features/` par fonction ; `shared/` commun au serveur |
| `public/js/i18n/` | Textes anglais ; le texte français du code sert de clé |
| `public/css/` | Couleurs, composants, écrans |
| `data/` | Campagnes, images, sons, bibliothèque, corbeille |
