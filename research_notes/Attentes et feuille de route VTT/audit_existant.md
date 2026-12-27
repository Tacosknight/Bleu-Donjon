# Audit de l'existant : FoundryLite v1.1.0 (commit 8dd1c26)

Conventions. **[V]** = vérifié dans le code. **[T]** = vérifié en plus par exécution, dans une copie isolée du dépôt. **[I]** = inférence. Les références `fichier:ligne` valent au commit 8dd1c26 ; URL : `https://github.com/Tacosknight/FoundryLite/blob/8dd1c26/<fichier>#L<ligne>`. `app.js` = `public/js/app.js`, `map.handler` = `src/sockets/map.handler.js`, `RM` = `src/state/RoomManager.js`. Audit du 2026-12-27, Node 22.24 (la CI utilise Node 24).

## 1. Fonctionnalités : présent / partiel / absent

### Takeaway
Le socle « carte tactique » (murs, portes, vision, brouillard, scènes, gabarits, conditions, sauvegardes) est réel et étendu. Les manques sont dans les bases attendues de tout VTT : pas de grille, joueurs interdits de lancer les dés, monstres hors initiative et PV de monstre non modifiables à la main, fiche figée, canvas sans gestes tactiles, 4 joueurs maximum. Plusieurs promesses du README sont inexactes.

### Cited Findings

#### Carte et pions
| Fonction | État | Preuve |
|---|---|---|
| Grille carrée / hexagonale | **Absent** | Les champs `gridSize`/`snapToGrid` existent (RM:56-57) et le serveur accepte `map:update_settings` (map.handler:353), mais aucun code client ne dessine la grille, n'aimante ni n'émet cet événement (seules occurrences : app.js:2138-2139). [V] |
| Calibration, échelle réglable | **Absent** | 50 px = 1 case = 1,5 m en dur (app.js:5274-5276, 5028-5031, 5473) ; dimensions de la carte = pixels de l'image (app.js:3458-3469). Une image à 140 px/case est donc fausse d'office. [V] |
| Taille des pions | **Partiel** | Le serveur accepte `size` (RM:758) [T], mais le formulaire envoie toujours 40 (app.js:9300). [V] |
| Illustration des pions | **Partiel** | Rendu de `imageUrl` présent (app.js:5842-5847), aucun champ image dans le formulaire monstre (app.js:9273-9301) ; pas de portrait dans la forge. [V] |
| PV des monstres | **Partiel** | PV fixés à la création ; aucun événement serveur de modification de pion (ni PV, ni nom, ni taille) : seuls existent add/remove/move/conditions/torche. Seuls pièges et zones les modifient (RM:1425-1426, 1522-1523). [V] |
| Barre de PV | Partiel | Au survol seulement : infobulle au survol (app.js:7160-7171). [V] |
| Multi-sélection, copier-coller, rotation, élévation, calques | **Absent** | Aucun état de sélection multiple dans app.js. [V] |
| Règle | Présent | Mesure m / pieds / cases, diffusée en direct (app.js:5270-5365 ; map.handler:738). Distance euclidienne seule. [V] |
| Gabarits de sort | Présent | Cercle, cône (~53°), ligne, avec surlignage des cibles (app.js:5370-5650). Temporaires, non persistés. [V] |
| Murs / gouffres / portes (verrou) | Présent | RM:949-1089. Segments droits posés un à un ; ni sens unique, ni fenêtre. Pas de crochetage : une porte verrouillée renvoie seulement un message (RM:1032-1038), alors que README:103 évoque « sans crochetage ou clé ». [V] |
| Lumières | Présent | Braseros, torches 12 m, jour/nuit (RM:1096-1190). Pas de lumière faible/vive ni de vision réglable dans l'interface. [V] |
| Vision et brouillard | Présent | Lancer de rayons client (app.js:3608) et exploration calculée par le serveur (`src/rules/tactical.js:78-102`). Exploration commune à toute la table (map.handler:296). [V] |
| Masquer à nouveau une zone | **Absent** | README:96 annonce « masquage au cercle (`H`) » ; le raccourci réel est « Révéler (cercle) » (app.js:10962). Seule la réinitialisation totale existe. [V] |
| Scènes, duplication | Présent | RM:1575-1701 ; `campaignTools.js:58-82`. Une seule scène active pour toute la table (RM:1636) : pas de groupe séparé. [V] |
| Téléporteurs | **Partiel, défaut** | La projection joueur renvoie `teleporters=[]` (`src/security/projections.js:53`) alors que le déclenchement est côté client (app.js:8564-8569). Un joueur marchant dessus ne change **pas** de scène [T] ; cela ne peut marcher que si le MJ dépose lui-même le pion [V]. Contredit README:137. |
| Zones, pièges | Présent | Dégâts et DD figés (app.js:10969-10985). « Brûlé : dégâts réguliers » (README:127) est faux : le tick ne fait que réduire la durée (RM:878-900). [V] |
| Dessin, pings | Présent | Crayon à main levée seulement, 800 tracés max (RM:2374). La gomme est réservée au MJ côté serveur (absente de `MEMBER_EVENTS`, `authorization.js:3-10`) [T], mais présentée comme « Tous » dans le README. Ping sans son (app.js:4742-4768), contrairement à README:159. |
| Import UVTT / dd2vtt | **Absent** | Aucune occurrence. [V] |

#### Combat et dés
- **Seul le MJ peut lancer les dés** : bloqué au serveur (`chat.handler.js:145-150`, `authorization.js:30`) et au client (app.js:2710, 2727). Un joueur reçoit « Action réservée au MJ » [T]. Le README ne le signale pas.
- Formule acceptée : `NdX±M` uniquement (`chat.handler.js:20`). `2d20kh1`, `1d20+1d4+2`, `4d6!` refusés [T]. Pas d'avantage, de garder/retirer, de jet privé, de macro ni de dé 3D ; animation 2D (app.js:1717). [V]
- Initiative : d20 brut, **personnages joueurs seulement**, sans modificateur ni saisie manuelle, **relancée à chaque manche** (RM:1927-1948, 2099-2107). Un monstre ajouté n'apparaît pas dans l'ordre [T].
- Déplacement : dans l'interface, un joueur ne peut bouger que s'il existe un tour actif et que c'est le sien (app.js:7131-7134) ; le serveur, lui, l'autorise sans initiative [T]. L'exploration libre impose donc de lancer l'initiative.
- **Le MJ est lui aussi limité en vitesse** : `validateMove` s'applique à tous (map.handler:158 ; tactical.js:67-68). Déplacer un monstre de 350 px (7 cases) d'un coup échoue : « Vitesse de déplacement dépassée » [T]. Contredit « contrôle absolu » (README:81). Aucun contournement (Alt, mode libre) n'a été trouvé.
- Les aperçus de glissement (~33/s) sont validés mais **non relayés** aux autres (map.handler:159) [T] ; le commentaire client (app.js:8174) dit l'inverse. Les autres voient un saut final.
- Conditions : 11 fixes avec durée en tours (RM:22-34) ; pas de condition personnalisée dans l'interface. [V]

#### Personnages, PNJ, contenu
- Fiche : 4 caractéristiques (FOR/DEX/INT/CHA), PV, « énergie », 10 races, 6 classes (`src/data/rpgRules.js:6-206` ; RM:274-352). Pas de champ personnalisé, CA, compétence, sort, niveau, jet lié à la fiche, ni autre système. L'édition complète (nom, classe, PV, énergie) est réservée au MJ (RM:493-534 ; `char.handler.js:287`). Un personnage par joueur (`authorization.js:31-33`). [V]
- Ce n'est pas de la vraie 5e malgré « Règles 5e intégrées » (README:122) : pas de SAG ni CON, et la perception passive prend le maximum d'INT/DEX (tactical.js:29-40). [V]
- « 3d6 certifié » (README:68) est faux : le serveur répartit 20 points au hasard (`char.handler.js:185-222`). [V]
- Bestiaire : **absent** ; substitut partiel : bibliothèque de campagne carte/pion/rencontre, avec recherche (campaign-ui.js:151-215 ; campaignTools.js:154-190). Limitée à une salle, sans fiche de monstre. [V]
- Journal/documents : **partiel**. Mur d'enquête (indices, liens, déductions, lettres scellées) et objets avec document révélable (RM:2151-2540). Pas de journal hiérarchique, de partage à un joueur précis ni de PDF. Le bouton « Journal » est un journal d'actions MJ. [V]
- Chat : **partiel**. Aucun chuchotement ; messages **non conservés** (diffusion seule, `chat.handler.js:115-126`), donc perdus au rechargement. [V]
- Audio : **absent**, hors carillon de tour synthétisé (app.js:9429-9462). [V]

#### Sauvegarde et multijoueur
- Export/import : **partiel**, JSON sans fichiers médias (campaign-ui.js:266 ; OPERATIONS.md:7), plafond 5 Mo (campaignTools.js:4). La bibliothèque, les points de sauvegarde et l'historique ne sont pas exportés (`gameOf`, campaignTools.js:26-29). [V]
- Points de sauvegarde nommés avec restauration : présents et testés [T]. Annuler/rétablir : **absent**, mais un journal avant/après existe pour quelques actions (`commandJournal.js`), base possible. [V]
- Sauvegardes automatiques : 5 dernières versions (CampaignRepository.js:52, 135-151), avec rotation à **chaque** écriture ; or toute action journalisée (déplacement, dé) écrit aussitôt (campaignTools.js:140-145). Les 5 copies ne couvrent donc que quelques actions. [V]
- Plafond : 1 MJ + **4 joueurs**, [T] (5e refusé). En dur à trois endroits (roomService.js:32 ; RM:327, 376).
- Plusieurs MJ, observateurs : **absents**. Seul le créateur reçoit `mj` ; tout invité est `player` (roomService.js:14, 33). [V]
- Invitations : code à usage unique valable 24 h (roomService.js:23-38), pas de lien cliquable. Révocation : événement serveur sans interface (roomHandler.js:43). Pas de liste ni de suppression de campagnes dans l'interface. [V]
- Reconnexion : présente (app.js:1911-1939) ; identité par cookie de 30 jours et code de récupération [T].

#### Interface et exploitation
- Mobile/tactile : **très partiel**. Le canvas n'écoute que `mousedown/mousemove/mouseup/wheel` (app.js:7654, 7734, 8079, 8623) ; aucun `touch*` ni pincement. Les événements pointeur ne servent qu'au mur d'enquête. Quelques règles CSS ≤ 640 px (rpg-theme.css:706). À 390 px, les menus occupent tout l'écran avant la carte (capture) [T].
- Clavier : bon ; raccourcis reconfigurables et mémorisés (app.js:10920-11208). Accessibilité : **faible** : 0 attribut `aria-*` pour 196 boutons dans index.html, 20 `label for` sur 61, carte sans équivalent clavier. `prefers-reduced-motion` est géré (rpg-theme.css:716). [V]
- Langue : **français seulement**, textes en dur dans app.js, index.html et les erreurs serveur ; aucun mécanisme i18n. Le README est bilingue, pas l'application. [V]
- Thème : unique ; aucune option. Extensions, API, webhooks : **absents**. Écran TV/joueurs : **absent**. [V]
- Docker, binaire, service : **absents** ; `start.sh`/`start.bat` lancent `npm run dev` (nodemon) et non `npm start` (start.sh:26). Pas de fichier LICENSE (package.json indique ISC). README annonce Node 18+, mais `sharp` 0.35 exige ≥ 20.9. [V]
- **Hors ligne : non fonctionnel** visuellement. Tailwind (script CDN de développement), canvas-confetti et Google Fonts sont distants (index.html:8, 12, 16 ; rpg-theme.css:7). CDN Tailwind bloqué : la classe `hidden` n'a plus d'effet et toutes les vues s'empilent [T]. Un CSS généré localement par `tailwindcss@3` pèse 59 Ko et restaure l'usage [T] : correctif à faible effort.
- **Accès réseau local bloqué par défaut** : `ALLOWED_ORIGINS` vaut `http://localhost:3000` (.env.example, server.js:7). Une requête POST d'origine `http://192.168.1.10:3000` reçoit 403 [T]. Décrit dans OPERATIONS.md:17, absent des étapes d'installation du README.

### Inferences
- Les irritants les plus visibles pour un nouvel utilisateur (dés joueurs, monstres hors initiative, PV de monstres, vitesse imposée au MJ, réseau local, CDN) sont peu coûteux à corriger et devraient passer avant toute nouveauté.
- L'automatisation est imposée (vitesse, pièges, dégâts) plutôt qu'optionnelle : un mode « règles libres » par campagne débloquerait les autres systèmes.

### Gaps
- Pas de recette manuelle complète avec plusieurs humains, ni sur appareil tactile réel, ni avec lecteur d'écran.

## 2. Architecture et limites structurelles

### Takeaway
Le serveur a été bien assaini en v1.1 (autorisations, projections par joueur, écriture atomique). Deux verrous dominent : un client monolithique non testable par unités, et une synchronisation/persistance « état complet à chaque commande » dont le coût explose avec le brouillard exploré.

### Cited Findings
- **Client** : app.js = 12 304 lignes, 459 Ko, script global sans module ni build ; `initTacticalMapUI` fait 1 155 lignes ; 70 écouteurs socket ; 60 usages d'`innerHTML`. index.html : 3 872 lignes. Un seul module extrait, campaign-ui.js (299 lignes), qui dépend des globales. [V]
- **Serveur** : RM 2 617 lignes et map.handler 2 579 lignes (69 événements), API par `slot` 0-3 indexant un tableau. Le singleton RM (2614) subsiste à côté de l'injection de `createServer`. [V]
- **Règles** dupliquées client/serveur : vitesse, vision, perception, collisions (app.js:3524, 4773, 4988, 6066 et tactical.js) ; catalogue de conditions en double (app.js:3474 et RM:22). Races/classes testées par expressions régulières sur les noms français (tactical.js:33-55) : traduire ou ajouter un système casse les règles. [V]
- **Synchronisation** : après chaque commande modifiante, l'état projeté complet (personnages, carte, enquête) est renvoyé à chaque membre (`src/sockets/index.js:35-52`), sans delta. Toutes les commandes du serveur, **toutes salles confondues**, passent par une file unique (authorization.js:12-14, 84-87). [V]
- **Persistance** : un seul `rooms.json` (toutes les campagnes, historique, points de sauvegarde), réécrit en entier, indenté, avec copie de l'ancien fichier et fsync (CampaignRepository.js:108-165). Schéma versionné v1, sans mécanisme de migration vers v2 (38-40). Une seule instance (OPERATIONS.md:9). [V]
- **Brouillard non borné** : chaque exploration ajoute un polygone (≥ 64 points + 6 par mur), jamais fusionné (RM:925 ; tactical.js:78-100). Le client en émet un tous les 35 px parcourus au moins (app.js:3811). [V]
- **Mesures** [T] (MJ + 4 joueurs, 60 murs, deux scripts synthétiques lancés en parallèle sur la même machine ; ordre de grandeur) :

| Polygones explorés | Aller-retour d'un déplacement | Octets par joueur et par commande | rooms.json |
|---|---|---|---|
| 0 | ~23 ms | 14 Ko | 58 Ko |
| 25 | ~230 ms | 210 Ko | 1,05 Mo |
| 50 | ~434 ms | 406 Ko | 2,05 Mo |
| 100 | ~903 ms | 797 Ko | 4,0 Mo |

  Avec 150 murs et 50 polygones : ~1,0 s, 910 Ko par joueur, 4,6 Mo. L'export (plafond 5 Mo) et les points de sauvegarde échoueraient à terme.
- **Rendu** : canvas 2D sur un seul plan, redessiné en entier ; le brouillard et tous les polygones de vision sont **recalculés à chaque image** (app.js:4421-4435), sans cache, dans un canvas de la taille de l'image de fond. Mesure [T], Chromium sans GPU, MJ : 30 ms/image sans mur, 45 ms avec 150 murs, 338 ms avec 150 murs et 50 polygones. Un GPU réel fera mieux ; la tendance compte, pas la valeur.
- **Médias** : PNG/JPEG/WebP fixes, 10 Mo par fichier, 40 Mpx, 200 Mo par campagne, réencodés WebP (assetService.js:9-10, 42-56). Ni animation, ni audio, ni SVG (README:188 est périmé). Réponses `no-store` (uploadRoutes.js:11) : cartes retéléchargées à chaque chargement. Pas de suppression de média. [V]
- **Tests** : `npm test` : **49/49 réussis** [T]. Couverture de lignes : map.handler 21,6 %, chat.handler 17,4 %, inv.handler 21,0 %, char.handler 44,9 %, RM 50,5 % ; règles, sécurité et persistance 92-100 %. **0 % mesuré pour app.js** (aucun test unitaire client ; seulement 3 parcours Chromium). [T]
- **E2E** : dans cet environnement, 2/3 réussis tels quels (navigateur préinstallé 1243 au lieu de 1254, CDN bloqués). Le 3e échoue pour deux causes reproduites : CDN Tailwind inaccessible, et **course réelle** : un `setTimeout` de 500 ms après connexion remplit le nom puis force la vue (app.js:2999-3009), ce qui éjecte l'utilisateur de la carte s'il clique vite. Avec CSS local et attente ajoutée : 3/3. [T]
- **CI** : tests unitaires et E2E à chaque push/PR (.github/workflows/ci.yml) ; ni lint, ni format, ni audit. [V] Résultat des exécutions distantes non consulté.
- **Sécurité, points forts** : jetons et codes hachés SHA-256, cookie HttpOnly SameSite=Strict (sessionService.js), rôles vérifiés au serveur, projection par joueur (projections.js, outbound.js), notes secrètes filtrées, contrôle d'origine, 100 commandes/s par socket, médias filtrés par visibilité. [V]
- **Sécurité, limites** : tous les murs et portes sont envoyés aux joueurs (projections.js:28), donc le plan est lisible ; le brouillard ne protège pas l'image (OPERATIONS.md:11) ; dés via `Math.random` (chat.handler.js:47) ; pas de CSP (createServer.js:28-29) ; aucun quota de création d'identités hors 20/min/IP. `npm audit --omit=dev` au 2026-12-27 : 4 vulnérabilités (3 élevées, 1 modérée ; ws/engine.io, semver), 7 avec les dépendances de développement [T]. OPERATIONS.md:10 déconseille la production sans recette.

### Inferences
- Priorité technique : (1) fusionner le brouillard (masque raster ou union de polygones) et cesser de le renvoyer à chaque commande ; (2) deltas ; (3) un fichier par campagne, ou SQLite, et écriture différée du journal. Sans cela, plus de joueurs = coût multiplié.
- Le découpage du client doit être progressif : couche réseau/état, rendu, outils, vues. Une réécriture sous un framework bloquerait les livraisons.

### Gaps
- Aucune mesure avec GPU, réseau réel ou campagne de longue durée.

## 3. Rythme de livraison réaliste

### Takeaway
Un seul contributeur humain, par rafales. Le rythme historique ne permet pas d'extrapoler une vitesse ; prévoir de petites versions mineures.

### Cited Findings
- 17 commits, aucune étiquette git. v0.1 le 2026-10-16, v1.0 le 2026-10-17 (+13 815 / −1 178 lignes), v1.1.0 le 2026-11-11 (50 fichiers, +4 239 / −1 226). Aucun commit ensuite jusqu'au 2026-12-27 (46 jours). [V, `git log --shortstat`]
- Les 16 commits humains viennent du même compte sous deux signatures ; le commit initial est attribué à l'outil « Antigravity ». Le commit v1.1.0 est cosigné Claude Code. [V]

### Inferences
- v1.0 en deux jours puis 25 jours pour v1.1 : le volume vient d'une production assistée par IA ; le goulot est la recette et la dette, pas l'écriture.
- Hypothèse de planification : une version mineure ciblée toutes les 4 à 8 semaines, un seul chantier L par version. v2.0 à 9-15 mois. À confirmer avec le temps réellement disponible du mainteneur.

### Gaps
- Heures disponibles, nombre d'utilisateurs et retours : inconnus.

## 4. Effort relatif et dépendances

### Takeaway
Une v1.2 « corriger les bases » est presque entièrement en S/M et sans refonte. Grille, tactile, systèmes multiples et extensions dépendent de fondations à poser d'abord.

### Cited Findings
Les constats d'appui figurent en sections 1 et 2. Les estimations ci-dessous sont des inférences.

### Inferences
Échelle : S ≤ 2 jours, M ≈ 1-2 semaines, L ≈ 3-6 semaines, XL ≥ 2 mois (une personne à temps partiel, tests compris).

| Chantier | Effort | Dépend de / à refactorer avant |
|---|---|---|
| CSS, polices, confettis servis localement (hors ligne) | S | Rien |
| Réseau local : origines LAN, lien d'invitation, `npm start` dans les scripts | S | Rien |
| Dés pour les joueurs | S | Politique de droits par événement |
| Vitesse non imposée au MJ ; téléporteur déclenché au serveur ; retrait du `setTimeout` 500 ms ; gomme joueur ; `npm audit fix` | S | Rien |
| Édition des pions (PV, nom, taille, image) | S-M | Nouvel événement `map:update_token` |
| Monstres dans l'initiative, modificateur, ordre manuel, initiative conservée | M | Remplacer `slot` par un identifiant de pion/acteur dans le tour |
| Mouvement libre hors combat, automatisations désactivables | S-M | Réglages de campagne |
| Dés avancés, avantage, jets privés, macros | M | Analyseur dédié et testé ; visibilité par destinataire |
| Chuchotements et chat persistant | M | Stockage par campagne |
| Brouillard fusionné, deltas, cache de vision | L | **Fondation n° 1** |
| Un fichier par campagne/SQLite, migrations de schéma | M-L | **Fondation n° 2** ; avant l'acteur générique |
| Découpage d'app.js en modules ES, tests client | L (étalé) | **Fondation n° 3** |
| Grille carrée, aimantation, calibration, échelle par scène | M-L | Remplacer les constantes 50 px client et serveur |
| Grille hexagonale | M | Grille carrée abstraite |
| Import UVTT (murs, portes, lumières) | M | Échelle par scène |
| Export/import ZIP avec médias | M | Persistance par campagne |
| Plus de 4 joueurs, co-MJ, observateur | M | Fin des `slot`, rôles, deltas |
| Vue TV/joueurs | M | Rôle observateur |
| Annuler/rétablir | L | Commandes réversibles, extension du journal |
| Multi-sélection, copier-coller | M | Module d'outils |
| Tactile : panoramique, pincement, glisser, interface mobile | L | Événements pointeur, module d'outils |
| i18n FR/EN | M-L | Extraction des textes ; identifiants stables à la place des noms français dans tactical.js |
| Fiches à champs personnalisés | L | Modèle d'acteur générique, migrations |
| Systèmes de jeu déclaratifs (JSON) | XL | Fiches, dés avancés, i18n, règles isolées |
| Bestiaire (avec fiches SRD) | M-L | Acteur générique ; licence du contenu à vérifier |
| Journal/documents partagés | M | Droits par joueur |
| Ambiance sonore synchronisée | M | Extension de l'assetService à l'audio |
| Docker, versions empaquetées | S-M | Ressources locales |
| Extensions/API | XL | Modules client, API stable et versionnée, modèle de sécurité ; plutôt fin de cycle |
| Dés 3D | M | Dépendance WebGL locale ; contraire à la légèreté si non optionnel |
| Accessibilité (étiquettes, focus, contraste) | M | Continu ; carte plus difficile |

Ordre conseillé : v1.2 corrections S → v1.3 combat et dés → v1.4 fondations 1 et 2 → v1.5 grille, échelle, UVTT, ZIP → v1.6 rôles, >4 joueurs, TV, tactile → v1.7 i18n et journal → v2.0 acteur générique et systèmes déclaratifs. Le découpage d'app.js accompagne chaque version. Extensions ouvertes : après v2.0, ou aperçu limité.

### Gaps
- Les efforts ne sont calibrés sur aucun historique d'heures.
