# Réparer les bases, puis alléger la table

Les utilisateurs attendent d'un VTT gratuit et léger six choses : **rejoindre par un lien sans configuration réseau, une carte jouable en quelques minutes, des dés et une initiative utilisables par tous, un contenu maison réutilisable, une table fluide sur machine modeste ou téléphone, et des mises à jour qui ne cassent rien**. Bleu Donjon possède déjà le plus difficile (murs, portes, lumières, vision, brouillard, scènes), mais plusieurs fonctions de base sont bloquées ou défectueuses : les joueurs ne peuvent pas lancer de dés, les monstres n'entrent pas dans l'initiative et l'accès par le réseau local est refusé par défaut. Je recommande donc de réparer d'abord, de poser ensuite deux fondations (synchronisation, puis stockage), et seulement après d'ajouter grille, rôles, tactile et fiches génériques. La v2.0 demande **54 à 94 semaines de travail à temps partiel (environ 12 à 21 mois), soit 15 à 26 mois de calendrier** avec une marge d'interruption. Ces durées sont des hypothèses : votre temps disponible n'est pas connu. Le nom du projet et la licence sont à trancher avant de le faire connaître.

| Version | Objectif | Contenu principal | Durée (semaines) | Cumul |
|---|---|---|---|---|
| **v1.2** | Les bases marchent | Dés joueurs, monstres en initiative, réseau local, hors ligne, téléporteurs, MJ libre, pions modifiables | 5-9 | 5-9 |
| **v1.3** | Combat et dés confortables | Avantage, jets secrets, chuchotements, barres de PV, règles désactivables | 5-9 | 10-18 |
| **v1.4** | Table fluide | Brouillard fusionné et manuel, envoi des seuls changements | 5-9 | 15-27 |
| **v1.5** | Données en sécurité | Un stockage par campagne, migrations, archive ZIP avec images | 5-9 | 20-36 |
| **v1.6** | Carte prête en cinq minutes | Grille, échelle, import UVTT, annulation simple | 6-10 | 26-46 |
| **v1.7** | Toute la table | Plus de 4 joueurs, co-MJ, observateur, écran TV, aide à la connexion | 5-8 | 31-54 |
| **v1.8** | Téléphone et tablette | Gestes tactiles, vue fiche/dés/chat, accessibilité de base | 5-9 | 36-63 |
| **v1.9** | Préparer et réutiliser | Bibliothèque commune, dossiers, journal, déclencheurs simples, appairage du téléphone du MJ par QR code | 7-11 | 43-74 |
| **v1.10** | Second écran du MJ | Téléphone du MJ en télécommande : tour, PV, secrets, cadrage de la TV, journal | 3-6 | 46-80 |
| **v1.11** | Sons et musiques | Bruitages en un appui, une musique en boucle, volume, sortie table ou écran | 1-2 | 47-82 |
| **v2.0** | N'importe quel jeu simple | Fiches à champs personnalisés reliées aux dés, PNJ réutilisables | 7-12 | 54-94 |
| **v2.1** | Immersion et musique | Listes de lecture, fondus, ambiance et météo par scène, transition, moments forts, images posées sur la carte | 4-7 | 58-101 |
| **v2.2** | Dés runiques en 3D | Physique réaliste, cinq matières, lancer chargé en secouant le téléphone | 2-4 | 60-105 |
| **v2.3** | Sorts composables et crochetage | Sorts en briques visés sur la carte, pions qui réagissent, serrures à crocheter | 3-5 | 63-110 |
| **v2.4** | Tables aléatoires et groupes de pions | Tirage secret puis machine à sous pour toute la table, actions sur plusieurs pions, copie entre scènes | 2-3 | 65-113 |
| **v2.5** | Interface anglaise | Français ou anglais au choix de chaque appareil, y compris à une même table | 1-2 | 66-115 |
| **v2.6** | Contenu 5E | Créatures, sorts et objets du SRD 5.2.1 en français et en anglais, prêts à poser ou à donner | 2-3 | 68-118 |
| **v2.7** | Démarrage facile | Lanceur à double-cliquer sans installer Node.js, partie d'exemple et guide du MJ | 1-2 | 69-120 |
| **v2.8** | Fiches 5E reliées au SRD | Sorts et objets glissés sur la fiche, jets d'attaque, de dégâts et de soins prêts à lancer | 1-2 | 70-122 |
| **v2.9** | Préparation de rencontre | Choix de créatures, difficulté estimée, pose de tout le groupe en une fois ; sorts et tables à partager dans un fichier | 1-2 | 71-124 |
| **v2.10** | Jouer par Internet | Adresse publique en un clic par le relais gratuit de Cloudflare, lien personnel pour retrouver sa place | 1 | 72-125 |
| **v2.11** | Compléments 5E | Classe d'armure calculée, emplacements de sorts, dés des niveaux supérieurs | 1 | 73-126 |
| **v2.12** | Autres parties d'exemple | Une enquête et une aventure en deux scènes, chacune avec son guide | 1 | 74-127 |

*Portée des preuves.* La plupart des forums et sites officiels étaient bloqués : ils n'ont été lus qu'à travers des extraits de moteur de recherche, donc leurs chiffres sont à revérifier (signalés **†**). Les pages GitHub ont été ouvertes. Aucun fil Reddit n'a été lu pour les attentes générales ou les concurrents. Les votes sont petits, non représentatifs et non comparables entre plateformes. Aucune source ne mesure l'usage réel de chaque fonction. La répartition par version est mon jugement, pas un résultat de sondage.

## La demande vise le confort avant le spectaculaire

**Le contenu réutilisable et le contrôle de ce que chacun voit dominent les votes de Roll20.** Le compendium personnalisé y compte 1 621 votes, la copie de dossiers 550, les dossiers et étiquettes 535, l'affichage des fiches aux autres 433, les jetons visibles par certains joueurs 394 et les jets cachés 375 († [Roll20](https://wiki.roll20.net/Roll20_Community_FAQ)). Chez Foundry, les votes GitHub sont bien plus faibles (24 au maximum relevé) et portent sur la confiance : [authentification](https://github.com/foundryvtt/foundryvtt/issues/3568), [mise à jour vérifiée avant installation](https://github.com/foundryvtt/foundryvtt/issues/8732), [sauvegarde intégrée](https://github.com/foundryvtt/foundryvtt/issues/2912).

**Les modules Foundry les plus installés indiquent des besoins, pas un usage.** Dés 3D : 55 % des utilisateurs ; plateau de dés cliquable : 42 % ; déclencheurs : 32 % ; import de cartes UVTT : 19 % († [Foundry 2026](https://foundryvtt.com/article/year-in-review-2026/)). L'automatisation avancée du combat reste minoritaire (21 %) et divise les joueurs († [RPG Pub](https://www.rpgpub.com/threads/random-vtt-rant.6393/page-2)). D'où la règle proposée : **automatiser le calcul, laisser l'humain appliquer l'effet, tout rendre désactivable**.

**« Léger » signifie surtout « vite prêt ».** Les éloges d'Owlbear Rodeo portent sur une carte téléversée, des jetons posés et un lien partagé († [Sly Flourish](https://slyflourish.com/owlbear_rodeo.html)). Les motifs de rejet de Foundry relevés sont l'entretien des modules, l'apprentissage, le réseau et la préparation († [EN World](https://www.enworld.org/threads/vtt-recommendations.713608/page-2), [sondage sur l'hébergement](https://www.enworld.org/threads/poll-vtt-users-do-you-prefer-self-hosted-or-cloud-based-vtts.715442/)) ; le prix vient rarement en premier.

**« Gratuit et auto-hébergé » ne suffit plus à se distinguer.** [CozyVTT](https://github.com/CheekyChinchilla/CozyVTT), créé en mai 2026, propose déjà murs, éclairage, fiches, mobile et import UVTT. Foundry s'est aussi engagé sur le mobile et le brouillard manuel pour sa V15 († [vote V15](https://foundryvtt.com/article/v15-patreon-vote/)). Les atouts crédibles de Bleu Donjon sont l'absence de modules à entretenir, une interface française et une mise en route très courte.

## L'audit révèle des bases cassées à réparer d'abord

Constats sur la v1.1.0 (commit 8dd1c26), par lecture du code et, pour la plupart, par exécution. Abréviations : `app.js` = `public/js/app.js`, `RM` = `src/state/RoomManager.js`, `map.handler` et `chat.handler` = `src/sockets/`.

| Défaut | Preuve | Correction |
|---|---|---|
| Un joueur ne peut pas lancer de dés | `chat.handler.js:145-150` | v1.2 |
| Un monstre n'apparaît pas dans l'initiative ; l'ordre est relancé à chaque manche | `RM:1927-1948`, `2099-2107` | v1.2 |
| Le MJ est limité par la vitesse des pions | `map.handler.js:158`, `src/rules/tactical.js:67-68` | v1.2 |
| Un joueur qui marche sur un téléporteur ne change pas de scène | `src/security/projections.js:53`, `app.js:8564-8569` | v1.2 |
| Connexion depuis une autre machine du réseau local refusée (403) par défaut | `server.js:7`, `.env.example` | v1.2 |
| Interface inutilisable sans Internet (CSS chargé à distance) | `public/index.html:8` | v1.2 |
| PV, nom et taille d'un monstre non modifiables après création | aucun événement serveur dédié ; seuls pièges et zones changent les PV (`RM:1425`, `1522`) | v1.2 |
| Exploration libre impossible pour les joueurs hors tour actif | `app.js:7131-7134` | v1.2 |
| L'utilisateur peut être éjecté de la carte 500 ms après connexion | `app.js:2999-3009` | v1.2 |

**Dépendances.** `npm audit --omit=dev` signale **4 vulnérabilités, dont 3 élevées** (ws, engine.io et l'adaptateur socket.io) et 1 modérée (semver). `npm audit fix` propose un correctif pour toutes. Il faut l'appliquer en v1.2 et ajouter ce contrôle à l'intégration continue.

**README à corriger dès maintenant.** Il annonce des fonctions absentes ou différentes : tirage « 3d6 » (ligne 68, en réalité 20 points répartis au hasard), contrôle absolu du MJ (81), masquage du brouillard au cercle (96, l'outil révèle), crochetage (103), règles 5e (122, sans Sagesse ni Constitution), brûlure périodique (127), téléporteurs (137), gomme pour tous (296, réservée au MJ), ping sonore (159), SVG (188) et Node 18 (214, alors que `sharp` exige au moins 20.9). Il affiche aussi la licence ISC (426) sans fichier LICENSE. L'accès en réseau local, la limite de quatre joueurs et la visibilité technique des murs par les joueurs doivent aussi y figurer.

**Deux limites bloquent la suite.** L'état complet est renvoyé à chaque joueur après chaque commande (`src/sockets/index.js:35-52`), et le brouillard exploré grossit sans fin (`RM:925`). Dans un essai synthétique, un déplacement passe d'environ 23 ms à 903 ms et de 14 à 797 Ko par joueur entre 0 et 100 zones explorées. Ajouter des joueurs avant de corriger cela multiplierait le problème. Le client tient en outre dans un seul fichier de 12 304 lignes, sans test unitaire : **chaque version doit en extraire la partie qu'elle modifie**, sans réécriture générale. Owlbear est reparti de zéro pour sa 2.0, sortie environ un an et demi plus tard ([post-mortem](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy)).

## Onze versions courtes mènent à la v2.0

Chaque version contient au plus un gros chantier (L). Échelle d'effort, tests compris, pour une personne à temps partiel : **S** ≤ 2 jours ; **M** 1-2 semaines ; **L** 3-6 semaines ; **XL** ≥ 2 mois. Les durées incluent environ une semaine de recette et d'extraction de code (deux à trois pour la v2.0, avec bêta).

### v1.2 : les bases marchent (5-9 semaines)
**Contenu.** Dés pour les joueurs ; monstres en initiative avec modificateur, ordre manuel, retour au tour précédent et ordre conservé entre les manches ; pions modifiables (PV, nom, taille, image) ; déplacement libre du MJ et exploration hors combat ; téléporteurs déclenchés par le serveur ; gomme joueur pour ses propres traits. S'y ajoutent l'accès réseau local, l'invitation par lien, un guide de tunnel, les ressources servies localement, `npm start` dans les scripts, le correctif des 500 ms, les dépendances, le README, LICENSE et le nom.
**Prérequis.** Décisions sur le nom et la licence ; identifiant de pion à la place du numéro de joueur dans l'ordre du tour.
**Terminé quand.** Deux machines du même réseau, Internet coupé, jouent une rencontre complète : un joueur entre par lien, lance un dé, franchit un téléporteur ; le MJ déplace librement un monstre, change ses PV et suit son tour. `npm audit --omit=dev` ne signale rien.

### v1.3 : combat et dés confortables (5-9 semaines)
**Contenu.** Formules composées, avantage, garder/retirer ; plateau de dés cliquable et jets enregistrés ; jets publics, privés ou cachés au lanceur ; chuchotements ; bandeau d'initiative ; barres de PV ; états personnalisés ; pions verrouillés ou dupliqués ; pause des déplacements joueurs ; dégâts et difficultés de pièges réglables ; notes de carte réservées au MJ ; interrupteurs par campagne pour vitesse, pièges, dégâts et vision ; tirage par générateur cryptographique ; ping sonore.
**Prérequis.** v1.2 ; analyseur de dés isolé et testé ; destinataires contrôlés par le serveur.
**Terminé quand.** `2d20kh1+5` et `1d20+1d4+2` passent les tests ; un jet secret n'atteint jamais le navigateur d'un joueur non autorisé ; une campagne se joue avec toutes les automatisations coupées.

### v1.4 : table fluide (5-9 semaines)
**Contenu.** Gros chantier unique : brouillard fusionné, envoi des seuls changements et vision mise en cache. Le même travail apporte le brouillard manuel (masquer à nouveau, polygone). Petits ajouts : glissement visible en direct, latence de chaque joueur visible par le MJ, cache des images, extension du contrôle des modifications simultanées.
**Prérequis.** Essai de performance automatisé ; extraction de la couche réseau et du rendu d'`app.js`.
**Terminé quand.** Avec MJ, 4 joueurs, 60 murs et 100 explorations, un déplacement prend moins de 100 ms et moins de 20 Ko par joueur sur la machine de l'audit. Ces seuils sont proposés, à ajuster.

### v1.5 : données en sécurité (5-9 semaines)
**Contenu.** Gros chantier unique : stockage séparé par campagne (fichiers ou SQLite) avec migration automatique, copie avant migration et retour arrière. Puis archive ZIP avec images, bibliothèque et réglages ; sauvegardes espacées dans le temps ; chat conservé et paginé ; interface pour lister et supprimer les campagnes et révoquer un joueur ; quota de médias réglable ; avis de nouvelle version sans installation automatique.
**Prérequis.** v1.4, afin de ne pas migrer un brouillard qui grossit sans fin.
**Terminé quand.** Une campagne v1.1 s'ouvre sans perte ; son ZIP se restaure, images comprises, sur une installation vierge ; une migration interrompue laisse l'original intact.

### v1.6 : carte prête en cinq minutes (6-10 semaines)
**Contenu.** Grille carrée avec aimantation, calibration, échelle et mesure par scène ; import `.uvtt`/`.dd2vtt` (image, murs, portes, lumières) ; fenêtres ; portée de lumière réglable ; murs aimantés à la grille ; position et zoom de départ ; annulation limitée aux actions courantes du MJ (déplacer, supprimer, poser un mur, changer des PV).
**Prérequis.** Suppression de l'échelle fixe de 50 px, côté client et serveur (`app.js:5274-5276`).
**Terminé quand.** Un MJ novice prépare une carte importée en moins de cinq minutes ; des fichiers venant d'au moins trois éditeurs différents tombent juste sur la grille ; chaque action listée s'annule.

### v1.7 : toute la table (5-8 semaines)
**Contenu.** Fin des quatre emplacements fixes, plusieurs personnages par joueur, co-MJ et observateur ; vue TV en lecture seule et sans secrets ; test de connexion et assistant de lien ; image Docker ; politique de sécurité du navigateur (CSP).
**Prérequis.** v1.4 pour la charge, v1.5 pour les rôles enregistrés.
**Terminé quand.** Huit joueurs, un co-MJ et un écran TV tiennent les seuils de la v1.4 ; un test prouve que la TV ne reçoit ni note ni pion caché ; l'assistant indique clairement pourquoi une connexion échoue.

### v1.8 : téléphone et tablette (5-9 semaines)
**Contenu.** Gros chantier unique : pincement, panoramique et glisser tactiles, plus une vue téléphone centrée sur personnage, dés, chat et tour. S'y ajoutent navigation clavier, noms accessibles, annonces du chat, liste textuelle des pions, taille de texte et contraste, et une carte de sécurité (X-Card).
**Prérequis.** Outils de carte extraits d'`app.js` ; observateur de la v1.7.
**Terminé quand.** Sur un téléphone Android et un iPad réels, un joueur rejoint, lance un dé et déplace son pion sans aide ; le même parcours, hors dessin de carte, se fait au clavier.

### v1.9 : préparer et réutiliser (7-11 semaines)
**Contenu.** Bibliothèque commune à toutes les campagnes, dossiers, étiquettes, recherche, copie et nettoyage des images ; création de jeton depuis une image ; journal partagé avec droits par joueur et liens entre notes et pions ; image montrée à tous ; pions visibles par certains joueurs ; déclencheurs simples (entrée dans une zone vers message, porte, téléportation ou révélation). Les races, classes et états reçoivent des identifiants stables. **Appairage d'un second appareil du MJ par QR code**, avancé de la v1.10 : même identité, donc aucun participant de plus dans la liste.
**Sécurité de l'appairage.** Le code sert une seule fois, expire en deux minutes et ne s'affiche qu'à la demande du MJ. Le téléphone reçoit tous les droits du MJ, y compris sur ses autres campagnes : le PC liste les appareils liés et peut en retirer un aussitôt.
**Prérequis.** v1.5 pour les données, v1.7 pour les droits.
**Terminé quand.** Une rencontre préparée dans une campagne se retrouve et se copie dans une autre en moins d'une minute ; un document destiné à un joueur reste invisible aux autres ; un déclencheur se crée sans code. Le MJ lie son téléphone en moins de trente secondes, sans participant de plus ; un test prouve qu'un code déjà utilisé ou expiré est refusé et qu'un téléphone retiré perd l'accès.

### v1.10 : second écran du MJ (3-6 semaines)
*Ajoutée le 27 décembre 2026 à la demande du propriétaire du projet.* Le téléphone du MJ sert de télécommande pendant que le PC garde la carte.

**Contenu.** Gros chantier unique : un onglet MJ pensé pour le pouce, avec tour suivant, ordre d'initiative, pause des déplacements, PV et états des créatures. S'y ajoutent :
- jets cachés, messages privés et notes du MJ sur le téléphone, avec une option pour masquer sur le PC les panneaux qui y sont passés (S-M) ;
- cadrage de l'écran de table : garder la vue du PC, montrer toute la carte ou suivre un pion (S) ;
- ouverture du journal et image montrée aux joueurs (S, grâce à la v1.9).

**Hors périmètre.** Préparer la carte sur le téléphone : murs, brouillard, zones.

**Déjà possible en v1.8** (essai du 27 décembre 2026, téléphone simulé dans Chromium). Le MJ peut inviter son téléphone comme co-MJ :

| Fonction | État en v1.8 |
|---|---|
| Lancer l'initiative, tour suivant ou précédent, ordre, pause | Fonctionne depuis l'onglet « Jeu » |
| Jets cachés, messages privés au MJ | Arrivent sur le téléphone, mais **aussi sur le PC** |
| PV et états d'une créature | Seulement par la carte : appui long, ou outil « États des pions » |
| Toucher un nom dans l'initiative | **Lui donne le tour** : un geste malheureux change le combat |
| Cadrer la TV | Montre la vue du téléphone, pas celle du PC |
| Participants | Le téléphone compte comme un **co-MJ de plus** |
| Connexion | Lien d'invitation à transmettre soi-même ; pas de QR code |

**Prérequis.** v1.8 pour la vue téléphone ; v1.9 pour l'appairage par QR code, le journal et les images.
**Terminé quand.** Sur un vrai téléphone lié par QR code, le MJ mène une rencontre de trois manches sans toucher au PC : tours, PV, un état, un jet caché, une réponse privée et un cadrage de la TV. La liste ne compte aucun participant de plus. Un test prouve que rien de secret ne s'affiche sur le PC quand les panneaux y sont masqués.
**État.** Développée le 27 décembre 2026. La rencontre de trois manches et le masquage sont vérifiés avec un téléphone simulé ; l'essai sur un vrai téléphone reste à faire.

### v1.11 : sons et musiques (1-2 semaines)
*Ajoutée le 27 décembre 2026 à la demande du propriétaire du projet.* Le MJ ajoute ses sons avant la partie et les lance depuis l'onglet « Diriger ».

**Contenu.** Bruitages en un appui, une musique en boucle, volume, sortie vers toute la table ou l'écran de table seul, réglage du son par appareil, sons dans l'archive ZIP (M).
**Hors périmètre.** Listes de lecture et fondus.
**Terminé quand.** Une musique lancée du téléphone s'entend chez un joueur qui arrive en cours de route, au même endroit ; en sortie « écran », aucun joueur ne la reçoit ; un joueur coupe le son sans effet sur les autres.
**État.** Développée le 27 décembre 2026 et vérifiée dans Chromium ; l'essai sur un vrai iPhone reste à faire.

### v2.0 : n'importe quel jeu simple (7-12 semaines)
**Contenu.** Gros chantier unique : modèle commun pour personnages et PNJ, avec champs texte, nombre, compteur, case, liste et portrait, et des jets reliés à ces champs ; plusieurs modèles peuvent coexister dans une campagne. Livré avec **un modèle générique et un modèle 5E minimal**. Puis recueil de PNJ maison, fiche modifiable par son joueur, montrable et imprimable, et export du modèle en JSON documenté.
**Prérequis.** Dés v1.3, migrations v1.5, bibliothèque et identifiants v1.9.
**Terminé quand.** Deux jeux différents se jouent sans toucher au code ; les personnages v1.x migrent sans perte ; une bêta d'au moins trois groupes ne laisse aucun défaut bloquant.
**État.** Développée le 27 décembre 2026. Les deux premiers critères sont vérifiés par des tests automatiques ; la bêta avec trois groupes reste à faire.

### v2.1 : immersion et musique (4-7 semaines)
**Contenu, dans cet ordre.**
1. **Listes de lecture** : le MJ regroupe ses musiques, en boucle ou en ordre aléatoire, et passe au morceau suivant.
2. **Fondus** : une musique s'efface pendant que la suivante monte, avec une durée réglable.
3. **Ambiance par scène** : chaque scène peut avoir sa liste de lecture et sa lumière, lancées au changement de scène. Le MJ peut désactiver cet automatisme.
4. **Transition de scène** : fondu au noir avec le nom du lieu, sur l'écran de table et chez les joueurs.
5. **Météo** : pluie, neige et brume animées sur la carte, réglables par scène.
6. **Moments forts** : effet visuel et sonore sur un coup critique ou la chute d'un héros.
7. **Images sur la carte** : le MJ dépose une image sur la scène et elle apparaît aussitôt à cet endroit. Il la déplace, la redimensionne, la fait pivoter, la cache aux joueurs ou la supprime directement sur la carte. Sur téléphone, un bouton « Ajouter une image » fait la même chose.

**Contraintes.** Tout se pilote depuis le téléphone du MJ. Chacun coupe le son et les animations sur son appareil, et le réglage système « réduire les animations » est respecté. La carte reste fluide sur téléphone. Aucun effet ne révèle un secret : créature cachée, image cachée, jet privé ou scène non montrée. Aucune musique protégée n'est livrée : le MJ ajoute ses fichiers. Les campagnes v2.0 et leurs sons continuent de fonctionner.
**Prérequis.** Sons v1.11, onglet « Diriger » v1.10, écran de table v1.7.
**Terminé quand.** Le MJ change de scène depuis son téléphone, et la musique, la lumière et la météo suivent sur l'écran de table sans autre action.
**État.** Développée le 27 décembre 2026. Le critère est vérifié par un test automatique avec un téléphone, un écran de table et une joueuse simulés ; l'essai sur de vrais appareils reste à faire.

### v2.2 : dés runiques en 3D (2-4 semaines)
**Contenu.**
1. Dés en pierre gravée, dont les runes s'illuminent : pierre, braise, glace, foudre ou ronces, au choix de chaque joueur.
2. Physique réaliste : poids, rebonds, frottement, chocs entre dés, bruit selon la matière et la vitesse.
3. Lancer chargé en secouant le téléphone, au choix du joueur ; le doigt remplace la secousse là où le capteur est refusé.
4. Runes qui s'embrasent sur un 20 naturel ; dé qui se fissure et s'éteint sur un 1.
5. Même lancer sur tous les écrans, écran de table compris.

**Contraintes.** Le serveur tire toujours le résultat : ni la force ni la matière ne le changent. Un jet privé ou caché ne paraît pas ailleurs. Les dés 3D se coupent sur chaque appareil et suivent « réduire les animations ». Aucune bibliothèque 3D ajoutée.
**Prérequis.** Moments forts et sons (v2.1).
**Terminé quand.** Un joueur secoue son téléphone, les dés partent quand il s'arrête, et l'écran de table montre les mêmes dés sur le même résultat.
**État.** Développée le 27 décembre 2026. Le critère est vérifié avec un téléphone et un capteur simulés ; l'essai sur un vrai Android et un vrai iPhone reste à faire.

### v2.3 : sorts composables et crochetage (3-5 semaines)
**Contenu.**
1. Sorts en briques : une forme (projectile, rayon, cône, cercle, mur, aura, sur soi, téléportation), une matière (feu, glace, foudre, ronces, pierre, eau, vent, lumière, ombre, poison, sang, arcane) et un effet final (explosion, onde, soin, entrave, invocation, disparition, trace au sol). Couleur, taille et durée réglables ; image et son du MJ possibles. Sans réglage : un cercle de runes neutre.
2. Sort enregistré sur la fiche, visé au doigt, à la souris ou au clavier, et montré à toute la table.
3. Pions vivants : ils réagissent aux coups, aux soins, aux états et à la chute à 0 PV.
4. Crochetage : on oriente le crochet, on tourne la serrure, elle résiste et tremble près du point de rupture, puis le crochet casse. Trois essais, puis il faut attendre son tour suivant ; hors combat, le MJ redonne les essais. La serrure se lie à une porte ou à un coffre, qui s'ouvre en cas de réussite.
5. Jet de dé à la place du mini-jeu, pour qui ne peut pas ou ne veut pas y jouer.

**Contraintes.** Un effet de sort ne change ni les règles ni les résultats. Au crochetage, c'est l'adresse du joueur qui compte. Le bon angle et le compte des essais restent sur le serveur. Un sort ne trahit ni un pion caché ni un endroit que le joueur ne voit pas. Tout se fait au doigt, à la souris et au clavier ; les animations se coupent ; la carte reste fluide sur téléphone.
**Prérequis.** Fiches (v2.0), sons (v1.11) et réglage des animations (v2.1).
**Terminé quand.** Un joueur compose un sort sur son téléphone et le lance : tous ceux qui voient l'endroit voient le même effet. Il crochète ensuite un coffre au doigt, et la porte liée s'ouvre sans que l'angle ait quitté le serveur.
**État.** Livré en v2.3.0. Reste à essayer sur de vrais téléphones : vibration et tenue du bouton.

### v2.4 : tables aléatoires et groupes de pions (2-3 semaines)
**Contenu.**
1. Tables aléatoires dans la bibliothèque commune : lignes pondérées, dés dans le texte, renvoi à une autre table.
2. Tirage secret du MJ, puis publication par une machine à sous animée chez tous et sur l'écran de table.
3. Choix de plusieurs pions au cadre, au doigt ou dans une liste ; déplacement, PV, états, visibilité, suppression, copie vers une autre scène.

**Contraintes.** Aucun autre résultat de la table n'est transmis aux joueurs. Une action de groupe s'annule en une fois. L'animation se coupe.
**Prérequis.** Bibliothèque (v1.9), annulation (v1.6) et sons (v1.11).
**Terminé quand.** Le MJ tire une rencontre en secret sur son téléphone, la montre à la table, puis pose et déplace le groupe de créatures en quelques gestes.
**État.** Livré en v2.4.0.

### v2.5 : interface anglaise (1-2 semaines)
**Contenu.** Toute l'interface en anglais, au choix de chaque appareil ; erreurs et annonces du serveur comprises.
**Contraintes.** Le français reste écrit dans le code. Ce que la table écrit n'est jamais traduit. Une table peut mélanger les deux langues.
**Prérequis.** Identifiants indépendants du français (v1.9).
**Terminé quand.** Un MJ anglophone et une joueuse francophone jouent à la même table, chacun dans sa langue.
**État.** Livré en v2.5.0.

### v2.6 : contenu 5E (2-3 semaines)
**Contenu.** Créatures, sorts, équipement et objets magiques du SRD 5.2.1, dans les deux langues ; modèle de fiche « Créature 5E » aux jets reliés ; pose directe sur la carte ; don à un héros.
**Contraintes.** Attribution exacte demandée par la licence. Aucune règle appliquée d'office. Fonctionne hors ligne.
**Prérequis.** Fiches et PNJ (v2.0), deux langues (v2.5).
**Terminé quand.** Un MJ cherche une créature, en pose trois et lance une attaque sans rien saisir.
**État.** Livré en v2.6.0.

### v2.7 : démarrage facile (1-2 semaines)
**Contenu.** Lanceur qui apporte son propre Node.js ; partie d'exemple complète dans les deux langues ; guide du MJ en six gestes.
**Contraintes.** Aucune modification hors du dossier du projet. Fichier téléchargé vérifié par empreinte. Lanceur essayé en CI sous Windows et Linux ; essai macOS réussi le 27 décembre 2026, puis retiré de la CI (attente trop longue).
**Prérequis.** Contenu 5E (v2.6), tables aléatoires (v2.4).
**Terminé quand.** Une personne qui n'a jamais ouvert un terminal dirige un combat dans le donjon d'exemple.
**État.** Livré en v2.7.0 ; reste à vérifier avec une vraie personne débutante.

### v2.8 : fiches 5E reliées au SRD (1-2 semaines)
**Contenu.** Volet « Sorts et objets 5E » dans la fiche ; glisser à la souris, bouton + au doigt et au clavier ; jets d'attaque, de dégâts et de soins qui suivent le héros.
**Contraintes.** Aucune règle appliquée d'office : chaque ligne reste modifiable. Mêmes jets dans les deux langues.
**Prérequis.** Contenu 5E (v2.6), fiches (v2.0).
**Terminé quand.** Un joueur glisse une épée et un sort sur sa fiche, puis lance attaque et dégâts sans écrire de formule.
**État.** Développée ; à essayer avec un vrai groupe.

### v2.9 : préparation de rencontre (1-2 semaines)
**Contenu.** Composition d'un groupe de créatures ; difficulté selon le budget de PX du SRD ; pose en une fois, cachée ou non ; rencontres gardées dans la bibliothèque. Sort ou table aléatoire à exporter et importer dans un petit fichier.
**Contraintes.** L'estimation conseille, elle n'interdit rien. Les pions cachés ne partent jamais chez les joueurs.
**Prérequis.** Contenu 5E (v2.6), bibliothèque (v1.9).
**Terminé quand.** Un MJ prépare une rencontre avant la séance, puis la pose en un geste pendant la partie.
**État.** Développée ; à essayer avec un vrai groupe.

### v2.10 : jouer par Internet (1 semaine)
**Contenu.** Ouverture d'une adresse publique temporaire par le relais gratuit de Cloudflare ; programme officiel téléchargé et contrôlé ; lien personnel pour qu'un joueur retrouve sa place.
**Contraintes.** Rien ne s'ouvre sans l'accord du MJ, depuis l'ordinateur du serveur. Une invitation reste nécessaire pour entrer.
**Prérequis.** Invitations et test de lien, appairage (v1.9).
**Terminé quand.** Un joueur hors du réseau local rejoint la table par un lien, sans que personne ne règle quoi que ce soit.
**État.** Développée ; à essayer avec un vrai groupe.

### v2.11 : compléments 5E (1 semaine)
**Contenu.** Armures et protections portées qui règlent la classe d'armure ; emplacements selon le type de lanceur et le niveau ; sorts lancés plus haut, sorts mineurs qui suivent le héros.
**Contraintes.** Rien d'imposé : chaque valeur reste modifiable à la main, les autres modèles de fiche ne changent pas.
**Prérequis.** Fiches 5E reliées au SRD (v2.8).
**Terminé quand.** Un lanceur de sorts joue un combat sans ouvrir de livre pour ses dés ni ses emplacements.
**État.** Développée ; à essayer avec un vrai groupe.

### v2.12 : autres parties d'exemple (1 semaine)
**Contenu.** « La Cloche du gué », une enquête dans une auberge ; « Le Phare des brumes », une île et son phare en deux scènes. Scénario, tables et guide pour chacune.
**Contraintes.** Contenu original, créatures du SRD, français et anglais. Le premier clic reste « Le Donjon bleu ».
**Prérequis.** Partie d'exemple (v2.7).
**Terminé quand.** Un MJ joue une soirée sans rien préparer d'autre que la lecture d'une page.
**État.** Développée ; à essayer avec un vrai groupe.

### Pourquoi deux estimations différentes circulaient
**9-15 mois** supposait une version toutes les 4 à 8 semaines, sans interruption, avec un découpage plus court. **12-24 mois** s'inspirait de projets comparables à deux à quatre versions par an ; [PlanarAlly](https://github.com/Kruptein/PlanarAlly/releases) en a livré trois principales par an de 2023 à 2025. La somme présente donne 12-21 mois de travail ; avec 25 % d'interruptions, **15-26 mois, soit environ avril 2028 à mars 2029 en partant de janvier 2027**. La v1.10, ajoutée après coup, compte pour 3-6 semaines, la v1.11 pour 1-2, et l'appairage avancé en v1.9 pour une. L'historique du dépôt (v1.0 en deux jours, v1.1 après 25 jours, puis 46 jours sans commit) ne permet pas de mieux calibrer. Mesurez le temps réel de la v1.2, puis corrigez toutes les durées par ce rapport. En cas de retard, reportez dans l'ordre : Docker, annulation, déclencheurs, écran TV. Ne coupez ni la v1.4 ni la v1.5.

## Les conflits de priorité se résolvent ainsi

| Conflit entre sources | Choix |
|---|---|
| Grille et import d'abord, ou défauts d'abord ? | Défauts d'abord : une belle carte ne compense pas des dés interdits aux joueurs. |
| Synchronisation et stockage ensemble ? | Séparés (v1.4 puis v1.5) : deux gros chantiers dans une version sont trop risqués. |
| Fiches ou SRD tôt ? | Après le modèle commun, sinon le contenu serait à refaire. |
| Vision dynamique : très demandée ou trop lourde ? | Elle existe déjà ; brouillard manuel en v1.4 et vision désactivable dès la v1.3. |
| Déclencheurs : demande forte, automatisation clivante ? | Déclencheurs simples et facultatifs en v1.9 ; pas de moteur de règles. |
| Musique : 395 votes sur [Fantasy Grounds](http://fgapp.idea.informer.com/?page=6) †, ambiances sonores : 72 voix sur 1 724 chez [Foundry](https://www.patreon.com/foundryvtt/posts/version-12-vote-84671200) † | Essentiel avancé en v1.11 à la demande du propriétaire ; listes de lecture et fondus après v2.0. |
| Dés 3D : module n° 3 de Foundry, mais plus lourds | Dés cliquables en v1.3 ; 3D facultative en v2.2. |
| Interface anglaise en v1.7 ? | Après v2.0 : peu de preuves d'une demande pour ce projet ; identifiants et textes préparés avant. |

## Six décisions vous appartiennent

| Décision | Recommandation | Échéance |
|---|---|---|
| **Nom du projet** | **Réglé : « Bleu Donjon »**, après la v1.8. L'ancien nom, « Foundry Lite », pouvait faire croire à une édition officielle de Foundry VTT. Une recherche sur le web, GitHub, npm et PyPI n'a trouvé aucun autre usage du nouveau nom. Reste à consulter les registres de marques (INPI, EUIPO) avant une diffusion large. | Fait |
| **Licence** | Ajouter un fichier LICENSE. ISC reste cohérent avec le README et `package.json` ; l'AGPL obligerait les services dérivés à publier leur code. Sous ISC, ne copiez pas de code AGPL (MapTool, CozyVTT, AboveVTT, ogres). | Avant la v1.2 |
| **v2.0 générique ou spécialisée** | Générique d'abord, avec un modèle 5E minimal. Une 5E complète exigerait règles, sorts, niveaux et contenu, soit un chantier XL permanent. | Avant la v1.9 |
| **Public visé** | Choisir : petite table privée (recommandé) ou serveur ouvert à des inconnus. Le second cas exige quotas, authentification et revue de sécurité. | Avant la v1.7 |
| **Stockage** | Fichiers par campagne (simples à copier) ou SQLite (écritures plus sûres). Trancher par un essai de deux jours. | Début de la v1.5 |
| **Temps et soutien** | Fixer des heures par semaine et décider si des contributions sont acceptées. Les projets solo comparables dépendent presque tous d'une personne. | Avant la v1.2 |

Le contrat de Foundry consulté ([copie de la version 11](https://github.com/amumm/foundry-server/blob/main/license.html), version actuelle non lue) interdit de publier des paquets qui contiennent son code et fonctionnent sans lui. La compatibilité avec les modules Foundry est donc exclue.

## Index complet : chaque fonction a une place

**Demande** : Forte, Moyenne, Faible, ou n. m. (non mesurée dans les sources). C'est une appréciation des notes, pas un sondage. **Effort** : reste à faire. **Destination** : version, « Présent », « Après » (au-delà de la v2.0) ou « Exclu ».

### Accès, réseau et exploitation
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Auto-hébergement, propriété des fichiers | Moyenne, clivante | Présent | - | Présent |
| Identité sans compte, reconnexion | Moyenne | Présent (`app.js:1911-1939`) | - | Présent |
| Invitation par lien direct | Moyenne | Partiel : code de 24 h (`src/services/roomService.js:23-38`) | S | v1.2 |
| Accès réseau local | Moyenne à forte | Défaut (`server.js:7`) | S | v1.2 |
| Fonctionnement hors ligne | Moyenne | Défaut (`public/index.html:8`) | S | v1.2 |
| Démarrage normal par les scripts | n. m. | Défaut : mode développement (`start.sh`) | S | v1.2 |
| Correction des dépendances et contrôle automatique | n. m. | 4 vulnérabilités | S | v1.2 |
| Guide de tunnel | Moyenne à forte | Absent | S | v1.2 |
| Test de connexion et assistant | Moyenne à forte | Absent | S-M | v1.7 |
| Plus de 4 joueurs | n. m. | Bloqué (`roomService.js:32`) | M | v1.7 |
| Co-MJ, observateur | n. m. | Absent (`roomService.js:14`, `33`) | M | v1.7 |
| Docker | Faible | Absent | S-M | v1.7 |
| Politique CSP | n. m. | Absente (`src/createServer.js:28-29`) | S-M | v1.7 |
| Révoquer un joueur, gérer les campagnes | n. m. | Partiel : serveur seulement (`src/sockets/roomHandler.js:43`) | S-M | v1.5 |
| Mises à jour sans casse, retour arrière | Forte | Partiel : schéma versionné, sans migration (`src/persistence/CampaignRepository.js:38-40`) | M-L | v1.5 |
| Avis de version sans installation forcée | Forte | Absent | S | v1.5 |
| Latence des joueurs visible | Moyenne | Absent | S | v1.4 |
| Exécutable autonome, Flatpak | Faible | Absent | M | Après |
| SSO, OIDC, authentification par proxy | Moyenne (24 votes GitHub) | Absent | M-L | Après, si serveur ouvert |
| Quotas par utilisateur | Faible | Quota par campagne seulement | M | Après, si serveur ouvert |
| Masquer aux joueurs le plan des murs et l'image non révélée | n. m. | Limite connue (`projections.js:28`) | L | Après ; avertissement dès v1.2 |
| Certificat HTTPS intégré | Faible | Absent | M | Exclu : tunnel ou proxy s'en charge |
| Hébergement gratuit centralisé | n. m. | Absent | XL | Exclu : coût permanent |

### Cartes et pions
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Import d'image, pions | Moyenne | Présent | - | Présent |
| Dessin à main levée | Moyenne | Présent | - | Présent |
| Règle partagée | Moyenne | Présent (`app.js:5270-5365`) | - | Présent |
| Gabarits de sort | Moyenne à forte | Présent, temporaires (`app.js:5370-5650`) | - | Présent |
| Gabarits persistants ou avancés | Moyenne à forte | Absent | S-M | Après |
| Terrain difficile | Moyenne à forte | Présent | - | Présent |
| Couvert calculé | Moyenne à forte | Absent | M | Après : dépend du jeu |
| Portes, verrous, leviers liés | n. m. | Présent (`RM:949-1089`) | - | Présent |
| Coffres, autels, décors et documents révélables | Moyenne | Présent (`RM:2151-2540`) | - | Présent |
| Ping, pointeur | Moyenne | Présent, muet (`app.js:4742-4768`) | - | Présent ; son en v1.3 (S) |
| Plusieurs scènes, duplication, préchargement | Moyenne | Présent (`RM:1575-1701`) | - | Présent |
| Téléporteurs entre scènes | Forte | Défaut (`projections.js:53`) | S | v1.2 |
| Taille et image des pions | Forte | Partiel (`app.js:9300`, `5842-5847`) | S-M | v1.2 |
| Gomme pour les joueurs | n. m. | Défaut (`src/security/authorization.js:3-10`) | S | v1.2 |
| Verrouiller un pion | Forte | Absent | S | v1.3 |
| Dupliquer un pion | Moyenne | Absent hors bibliothèque | S | v1.3 |
| Notes et texte de carte réservés au MJ | Moyenne | Partiel : notes d'objets | S-M | v1.3 |
| Glissement des pions visible en direct | n. m. | Absent (`map.handler.js:159`) | S | v1.4 |
| Grille carrée et aimantation | Moyenne | Absent, réglages inutilisés (`RM:56-57`) | M-L | v1.6 |
| Calibration et échelle par scène | Moyenne | Absent (`app.js:5274-5276`) | avec grille | v1.6 |
| Méthodes de mesure | Faible | Distance directe seulement | S | v1.6 |
| Import UVTT / dd2vtt | Moyenne | Absent | M | v1.6 |
| Format « UVTT v2 » | Faible | Absent, spécification en préversion | S-M | Après, si adopté |
| Murs plus rapides, aimantés | Moyenne | Partiel : jonction des sommets | S | v1.6 |
| Fenêtres | Faible | Absent | S | v1.6 |
| Position et zoom de départ | Faible | Absent | S | v1.6 |
| Annulation des actions courantes | Moyenne | Partiel : journal avant/après (`src/security/commandJournal.js`) | M | v1.6 |
| Création de jeton depuis une image | Moyenne | Absent | S | v1.9 |
| Pion visible par certains joueurs | Forte | Absent | S-M | v1.9 |
| Masquer ou révéler un pion | Moyenne | Présent, par l'état « Invisible » (`projections.js:24`) | - | Présent |
| Ranger les scènes en dossiers | Moyenne | Absent | avec bibliothèque | v1.9 |
| Déclencheurs simples | Forte | Partiel : pièges, leviers, téléporteurs | M | v1.9 |
| Annuler/rétablir complet | Faible | Absent | L | Après |
| Sélection multiple, copier-coller groupé | Moyenne | Présent | - | v2.4 |
| Rotation des pions ou de la carte | Faible | Absent | S-M | Après |
| Formes, courbes, texte joueur | Moyenne | Absent | S-M | Après |
| Calques complets | Faible | Absent | M | Après |
| Grille hexagonale | n. m. | Absent | M | Après |
| Alignement automatique de la grille | Moyenne | Absent | L | Après |
| Modifier un mur tracé, murs à sens unique | Moyenne | Absent | S-M | Après |
| Étages, élévation, hauteur des murs, toits | Moyenne | Contournement : scènes liées | L | Après |
| Groupes sur des scènes séparées | n. m. | Absent (`RM:1636`) | L | Après |
| Anneaux de pion dynamiques, auras | Faible à moyenne | Absent | S-M | Après |
| Import JSON de générateurs (Watabou) | Faible | Absent | S-M | Après |
| Cartes et pions animés, cartes à phases | Faible à moyenne | Absent | M-L | Après, facultatif |
| Décors préfabriqués (assemblages d'objets) | Moyenne | Partiel : bibliothèque de campagne | M | Après |
| Génération de donjon | Faible | Absent | L | Exclu : outils externes, puis UVTT |
| Images distantes par URL | Faible | Absent | S | Exclu : casse le hors ligne et expose les joueurs |
| Import direct de contenu Patreon | Faible | Absent | M | Exclu : dépend d'un tiers ; import de fichiers à la place |

### Vision et brouillard
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Murs, vision par pion, ombres | Moyenne, clivante | Présent (`app.js:3608`) | - | Présent |
| Lumières, jour/nuit, torche en un clic | Moyenne | Présent (`RM:1096-1190`) | - | Présent |
| Zones explorées qui restent visibles | Moyenne | Présent, communes à la table | - | Présent |
| Vision désactivable par campagne | Moyenne | Partiel : réglage serveur (`RM:1804`) | S | v1.3 |
| Masquer à nouveau, brouillard en polygone | Moyenne | Absent (`app.js:10962`) | S-M | v1.4 |
| Portée réglable des lumières | Moyenne | Partiel : rayon stocké, non réglable | S | v1.6 |
| Lumière faible/vive, modes de vision | Moyenne | Absent | M | Après |
| Exploration séparée par joueur | n. m. | Absent (`map.handler.js:296`) | M | Après |
| Détection automatique des murs ou du brouillard | Faible | Absent | XL | Exclu : UVTT couvre l'essentiel |

### Dés, combat et chat
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Dés publics lancés par les joueurs | Moyenne | Bloqué (`chat.handler.js:145-150`) | S | v1.2 |
| PV des monstres modifiables | n. m. | Absent | avec pions | v1.2 |
| Monstres en initiative, ordre manuel ou narratif, retour | Moyenne | Partiel (`RM:1927-1948`) | M | v1.2 |
| Déplacement libre hors combat et pour le MJ | n. m. | Défaut (`app.js:7131`, `map.handler.js:158`) | S-M | v1.2 |
| Fin de tour, chronologie de combat | Moyenne | Présent | - | Présent |
| États et marqueurs avec durée | Moyenne | Présent, 11 états (`RM:22-34`) | - | Présent |
| État du groupe | Moyenne | Présent, tableau d'équipe | - | Présent |
| Plateau de dés cliquable | Forte | Partiel : MJ seulement (`app.js:2710`) | S | v1.3 |
| Avantage, garder/retirer, formules composées | n. m. | Absent (`chat.handler.js:20`) | M | v1.3 |
| Jets secrets, même au lanceur | Forte | Absent | S-M | v1.3 |
| Jets enregistrés | n. m. | Absent | S | v1.3 |
| Tirage plus sûr | n. m. | `Math.random` (`chat.handler.js:47`) | S | v1.3 |
| Bandeau d'initiative et marqueur de tour | Moyenne | Partiel | S | v1.3 |
| Barres de PV sur les pions | Moyenne | Partiel : au survol (`app.js:7160-7171`) | S | v1.3 |
| États personnalisés | n. m. | Absent | S | v1.3 |
| Automatisations désactivables | Moyenne | Absent | S-M | v1.3 |
| Pause des déplacements joueurs | Faible | Absent | S | v1.3 |
| Pièges et dangers réglables | Moyenne | Partiel : valeurs figées (`app.js:10969-10985`) | S | v1.3 |
| Chuchotements | Moyenne | Absent | avec jets secrets | v1.3 |
| Chat conservé, messages limités à l'écran | Moyenne | Absent (`chat.handler.js:115-126`) | S-M | v1.5 |
| Couleur du joueur dans le chat | Faible | Présent | - | Présent |
| Avatar, saisie en cours, fusion des messages | Faible | Absent | S-M | Après |
| Dés 3D facultatifs | Forte | Absent, animation 2D | M | v2.2 |
| Barre d'actions du pion | Moyenne | Absent | M | Après, sur les fiches v2.0 |
| Demandes de jets, jets opposés | Moyenne | Absent | S-M | Après |
| Dégâts et effets appliqués en un clic | Moyenne, clivante | Partiel : pièges et zones | M-L | Après |
| Macros programmables | Faible | Absent | L | Après, avec l'API |
| Cartes à jouer | Faible | Absent | M | Après, si demandé |
| Combat et effets actifs entièrement automatiques | Clivante | Absent | XL | Exclu : entretien élevé, règles maison bloquées |

### Fiches, contenu et campagne
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Assistant de création de personnage | Faible à moyenne | Présent, races et classes figées | - | Présent |
| Inventaire illustré | n. m. | Présent | - | Présent |
| Enquête partagée | n. m. | Présent (`RM:2151-2540`) | - | Présent |
| Points de sauvegarde et restauration | Moyenne | Présent | - | Présent |
| Sauvegardes automatiques utiles | Moyenne | Partiel : 5 dernières écritures (`CampaignRepository.js:52`) | S | v1.5 |
| Export et import complets avec images | Moyenne | Partiel : JSON sans images (`src/services/campaignTools.js:26-29`) | M | v1.5 |
| Plusieurs personnages par joueur | n. m. | Bloqué (`authorization.js:31-33`) | avec rôles | v1.7 |
| Contenu maison commun aux campagnes | Forte | Partiel : une seule campagne (`campaignTools.js:154-190`) | M | v1.9 |
| Dossiers, étiquettes, copie, recherche rapide | Forte | Partiel : recherche locale | avec bibliothèque | v1.9 |
| Gestion et suppression des images | Moyenne | Absent | avec bibliothèque | v1.9 |
| Journal et documents par joueur, droits par dossier | Moyenne | Partiel : enquête et objets | M | v1.9 |
| Montrer une image ou une scène illustrée à tous | Moyenne | Partiel : une scène peut servir | avec journal | v1.9 |
| Lien entre une note et un pion | Moyenne | Absent | avec journal | v1.9 |
| Identifiants indépendants du français | n. m. | Absent (`tactical.js:33-55`) | S-M | v1.9 |
| Fiche à champs personnalisés | Moyenne à forte | Absent, 4 caractéristiques fixes (`RM:274-352`) | L | v2.0 |
| Jets depuis la fiche | Moyenne | Absent | S-M | v2.0 |
| Plusieurs types de fiches par campagne | Forte | Absent | avec fiches | v2.0 |
| CA, compétences, portrait | Moyenne | Absent | avec fiches | v2.0 |
| Montrer sa fiche aux autres | Forte | Partiel : tableau d'équipe | S | v2.0 |
| Fiche modifiable par son joueur | Faible à moyenne | Partiel : édition complète réservée au MJ (`RM:493-534`) | avec fiches | v2.0 |
| Impression ou PDF de la fiche | Forte | Absent | S | v2.0 |
| Recueil de PNJ maison | Forte | Partiel : pions en bibliothèque | M | v2.0 |
| Modèle 5E minimal | Moyenne | Partiel, règles approximatives | avec fiches | v2.0 |
| Contenu SRD 5.2.1 avec attribution | Moyenne | Présent | - | v2.6 |
| Systèmes de jeu déclaratifs complets | Moyenne | Absent | XL | Après |
| Sorts et objets partagés, historique de fiche | Faible | Absent | M | Après |
| Tables aléatoires | Forte | Présent | - | v2.4 |
| Butin partagé, marchands | Moyenne | Partiel : coffres narratifs | M | Après |
| Calendrier de campagne | Moyenne | Absent | M | Après |
| Résumés, liens internes avancés, aventures partageables | Moyenne | Absent ; ZIP en v1.5 | M | Après |
| Lecteur PDF | Faible | Absent | M | Après |
| Import JSON de ses propres données Foundry | Faible | Absent | M-L | Après, droits à vérifier |
| Pack d'icônes libres crédité | Faible | Absent | S | Après |
| Planification des séances | Faible | Absent | M | Exclu : agendas et Discord suffisent |
| Import depuis D&D Beyond | Moyenne | Absent | L | Exclu : service fermé, contenu sous droits |

### Confort, appareils, ambiance et extensions
| Fonction | Demande | État dans le code | Effort | Destination |
|---|---|---|---|---|
| Mode sombre | Forte | Présent, seul thème | - | Présent |
| Interface française complète | Moyenne | Présent | - | Présent |
| Raccourcis réglables et liste visible | Moyenne | Présent (`app.js:10920-11208`) | - | Présent |
| Réduction des animations | Faible | Présent (`rpg-theme.css:716`) | - | Présent |
| Images allégées à l'import | Faible | Présent, WebP (`src/services/assetService.js:42-56`) | - | Présent |
| Fluidité sur machine modeste | Moyenne | Partiel, se dégrade (`app.js:4421-4435`) | L | v1.4 |
| Cache des images | Moyenne | Absent (`src/routes/uploadRoutes.js:11`) | S | v1.4 |
| Modifications simultanées sans conflit | Moyenne | Partiel : commandes traitées une par une (`authorization.js:12-14`) | avec synchronisation | v1.4 |
| Espace de stockage réglable | Moyenne | Partiel : 200 Mo par campagne (`assetService.js:9-10`) | S | v1.5 |
| Écran TV, second écran | Moyenne à forte | Absent | M | v1.7 |
| Second écran du MJ : téléphone en télécommande | n. m. (demande du projet) | Partiel : téléphone invité comme co-MJ (v1.8) | L | v1.10 |
| Appairage d'un second appareil par QR code | n. m. (demande du projet) | Absent | S-M | v1.9 |
| Téléphone : fiche, dés, chat, tour | Forte | Très partiel (`public/css/rpg-theme.css:706`) | L | v1.8 |
| Carte tactile, iPad | Moyenne | Absent (`app.js:7654`, `7734`) | avec téléphone | v1.8 |
| Clavier, lecteur d'écran, contraste, police | Faible en votes, réelle | Partiel, aucun `aria-*` | M | v1.8 |
| Taille de l'interface réglable | Faible | Absent | avec accessibilité | v1.8 |
| Carte de sécurité (X-Card) | Faible | Absent | S | v1.8 |
| Fenêtres détachables générales | Moyenne | Absent | M | Après |
| Thème clair, personnalisation | Faible | Absent | S-M | Après |
| Interface anglaise | Moyenne | Présent | - | v2.5 |
| Traduction du contenu | Moyenne | Absent | M | Après |
| Musique, ambiances et effets sonores | Forte à faible selon la source | Absent, carillon de tour présent | M | v1.11 ; listes de lecture et fondus : v2.1 |
| Pont Kenku FM | Faible | Absent | S | Après, facultatif |
| Météo, transitions et effets visuels | Moyenne | Absent | M | v2.1 |
| Animations de sorts | Moyenne | Absent | M-L | v2.3 |
| Alertes de tour, jeu asynchrone | Faible | Carillon seulement | S-M | Après |
| API, webhooks, extensions | Moyenne | Absent | XL | Après : cœur stable d'abord |
| Découpage des très grandes images | Faible | Limite de 40 Mpx | L | Après, si mesuré utile |
| Indice de performance des scènes, HTTP/2 | Faible | Absent | S-M | Après |
| Compatibilité des modules Foundry | n. m. | Absent | XL | Exclu : contrat et dépendance |
| Découpage d'`app.js`, tests client, lint | n. m. | Absent (12 304 lignes) | L étalé | v1.2 à v2.0 |
| Voix et vidéo intégrées | Faible | Absent | XL | Exclu : Discord courant, WebRTC fragile |
| 3D immersive, VR | Faible, clivante | Absent | XL | Exclu : contraire à la légèreté |
| IA ou MCP dans le cœur | Clivante | Absent | L | Exclu : 8 votes contre, 1 pour ([ticket](https://github.com/foundryvtt/foundryvtt/issues/13941)) |
| Application mobile native | Faible | Absent | XL | Exclu : navigateur adapté en v1.8 |
| Réécriture sous un nouveau framework | Aucune | Script unique | XL | Exclu : extraction progressive |

## Après la v2.0, laissez l'usage choisir

Tables aléatoires et sélection multiple sont arrivées en v2.4 ; l'interface anglaise en v2.5 ; les dés 3D sont passés devant en v2.2, à la demande du propriétaire. Le contenu 5E est arrivé en v2.6, avec l'attribution exacte demandée par la licence († [SRD 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)). Les systèmes déclaratifs et l'API demandent chacun un cycle propre.

## Conclusion

Le principal risque n'est pas une fonction manquante, mais l'usure d'un mainteneur seul face à une liste sans fin. Les critères « terminé quand » servent donc aussi à refuser : une idée nouvelle remplace une entrée de même taille, elle ne s'ajoute pas.

La v1.2 est aussi le meilleur moyen de vérifier la demande réelle. Faites-la jouer à trois à cinq groupes, notez leur premier blocage et réordonnez les versions v1.6 à v1.9 en conséquence. Ces retours vaudront plus que les votes recueillis chez les concurrents.
