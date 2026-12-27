# VTT gratuits, libres et légers : comparaison, facteurs de succès/échec, interopérabilité et droit

*Consulté le 27/12/2026. Légende des preuves :*
- **[G]** = vérifié directement : dépôt cloné (historique, tags, README) ou page GitHub ouverte.
- **[R]** = lu via un résumé de moteur de recherche. La page n'a **pas** été ouverte (hôte bloqué par le réseau de la session). À ne pas citer mot pour mot.
- **[T]** = source tierce ou concurrente (blog comparatif, éditeur d'un VTT rival) : opinion ou fait à recouper.

*Hôtes bloqués, donc non ouverts : foundryvtt.com, owlbear.rodeo et son blog, wizards.com, dndbeyond.com, roll20.net, reddit.com. Aucun fil r/VTT ou r/selfhosted n'a pu être lu : les attentes utilisateurs ci-dessous viennent surtout des tickets GitHub.*

## 1. Quelles fonctions sont communes à tous, lesquelles différencient ? (matrice)

### Takeaway
Le socle commun est : carte + grille, jetons, brouillard de guerre, dés, initiative, dessin/mesure, et des joueurs qui rejoignent sans installation. La différence se fait sur l'éclairage dynamique gratuit, les fiches, l'auto-hébergement, l'extensibilité et le mobile. En 2026 l'éclairage dynamique n'est plus un luxe : Owlbear, Quest Portal, MapTool, PlanarAlly et CozyVTT l'offrent gratuitement ; Roll20 le fait encore payer.

### Cited Findings

**Prix, hébergement, équipe**

| Outil | Prix | Hébergement / licence | Équipe et rythme |
|---|---|---|---|
| Owlbear Rodeo 2.x | Gratuit : 200 Mo, 2 salles, tous les outils. Fledgling 3,99 $/mois (5 Go, 10 salles). Bestling 7,99 $/mois (10 Go, 25 salles) [R][T] — [TTRPG Stack](https://www.ttrpgstack.com/tools/owlbear-rodeo/) ; quotas 200 Mo/5 Go/10 Go repris dans la [doc officielle de migration](https://docs.owlbear.rodeo/docs/migration/migrate-from-1-to-2/) [R] | Service hébergé, propriétaire | Fondé par deux personnes, Nicola et Mitch [G] — [README Legacy](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy). 2.4 en mai 2026, « Forecast » en oct. 2026 [R] — [blog](https://blog.owlbear.rodeo/owlbear-rodeo-2-4-release-notes/), [blog](https://blog.owlbear.rodeo/forecast-released/) |
| Owlbear Rodeo Legacy (1.0) | Gratuit | Auto-hébergeable (Docker) ; **usage personnel non commercial, donc pas « open source »** [G] — [dépôt](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy) | Abandonné volontairement ; dernier commit 06/12/2023 [G] |
| MapTool | Gratuit | Application Java, serveur intégré, AGPL-3.0 [G] — [dépôt](https://github.com/RPTools/maptool) | 947 étoiles ; 18 auteurs sur 12 mois [G] |
| PlanarAlly | Gratuit | Web auto-hébergé, fonctionne hors ligne, MIT [G] — [dépôt](https://github.com/Kruptein/PlanarAlly) | 568 étoiles ; un mainteneur principal (~70 % des commits) [G] |
| AboveVTT | Gratuit | Extension greffée sur une campagne D&D Beyond, AGPL-3.0 [G] — [dépôt](https://github.com/cyruzzo/AboveVTT) | 175 étoiles ; 9 auteurs sur 12 mois [G] |
| ogres.app | Gratuit, sans compte ni pub | Hébergé ou Docker, AGPL-3.0 [G] — [dépôt](https://github.com/samcf/ogres) | 199 étoiles ; quasi une seule personne (99 % des commits) [G] |
| Let's Role | « Gratuit, toutes fonctions » ; cosmétiques payants [R] — [site](https://lets-role.com/) ; engagement sans abonnement au [Kickstarter de 2021](https://www.kickstarter.com/projects/lets-role/lets-role-an-immersive-and-easy-to-use-virtual-tabletop) [R] | Hébergé | Non trouvé |
| Roll20 (gratuit) | 100 Mo au total, 20 Mo/fichier [R] — [aide Roll20](https://help.roll20.net/hc/en-us/articles/360037256634-Best-Practices-for-Files-on-Roll20) (chiffres de fév. 2024). Plus 5,99 $/mois, Pro 10,99 $/mois [R][T] — [dbotmaker, déc. 2026](https://dbotmaker.io/review/roll20) | Hébergé | Entreprise |
| D&D Beyond Maps | Héberger une partie est gratuit ; téléverser ses propres cartes exige Master (5,99 $/mois) [R] — [page abonnements](https://www.dndbeyond.com/en/subscribe) | Hébergé, D&D seulement | Wizards |
| Quest Portal | Gratuit : campagnes illimitées, brouillard, éclairage dynamique, notes [R][T] — [thegeeksclub](https://www.thegeeksclub.com/platforms/quest-portal/). Core 2,99 $/mois, Pro (IA) 9,99 $/mois [R] — [Google Play, nov. 2026](https://play.google.com/store/apps/details?id=com.questportal.app&hl=en_US). Autres sources : tarifs différents | Hébergé + mobile | Non trouvé |
| Tableplop | Gratuit avec 100 Mo selon une source ; développement jugé lent [R][T] — [StoryRoll](https://storyroll.app/blog/best-virtual-tabletops-dnd-2026), [itechguides](https://www.itechguides.com/best/virtual-tabletop-software/tableplop/) | Hébergé | Mal documenté |
| Shmeppy | Env. 5 $/mois pour le MJ, joueurs gratuits ; sources divergentes [R][T] — [StoryRoll](https://storyroll.app/blog/best-virtual-tabletops-dnd-2026). Abonnement instauré vers 2020-2021 [R] — [forum officiel](https://forum.shmeppy.com/t/subscriptions-are-coming/785) | Hébergé ; une source le dit open source, non confirmé | Un développeur seul, rythme lent [T] |
| Mythic Table | Gratuit | GitLab public | Voir section 3 : lent, **pas mort** [G] — [GitLab](https://gitlab.com/mythicteam/mythictable) |

**Nouveaux venus 2026 [G]**

| Projet | Création | État au 27/12/2026 |
|---|---|---|
| [Atlas VTT](https://github.com/atlas-vtt/atlas-vtt) (greffon Obsidian, AGPL-3.0) | 20/09/2026 | 812 étoiles en 3 mois, v0.24.0, 25 auteurs mais ~91 % des commits d'un seul. Jeu local gratuit et hors ligne ; jeu en ligne en bêta fermée, abonnement prévu pour les grandes tables, offre gratuite prévue jusqu'à deux joueurs |
| [CozyVTT](https://github.com/CheekyChinchilla/CozyVTT) (auto-hébergé, AGPL-3.0) | 17/05/2026 | 49 étoiles, v1.9.0, ~99 % des commits d'un seul. **Concurrent le plus proche de Foundry Lite** : murs, éclairage, brouillard, fiches SRD 5.1/ORC/d100, mobile, import UVTT, export de campagne |
| [Gravewright](https://github.com/Gravewright/gravewright) (auto-hébergé, GPL-3.0) | 17/06/2026 | 8 étoiles, v0.4.6, se dit « alpha » et déconseille les longues campagnes ; un seul auteur |

- Beaucoup d'autres dépôts VTT créés en 2025-2026 restent à moins de 10 étoiles, d'après une recherche GitHub du 27/12/2026 [G] — [recherche](https://github.com/search?q=vtt+tabletop+created%3A%3E2025-01-01&type=repositories&s=stars).

**Matrice de fonctions** (O = oui, E = par extension, € = payant, N = non, ? = non vérifié ; mélange de [G] et [R])

| Fonction | Owlbear | MapTool | PlanarAlly | AboveVTT | ogres | Roll20 gratuit | DDB Maps gratuit | Quest Portal | CozyVTT | Atlas |
|---|---|---|---|---|---|---|---|---|---|---|
| Cartes, grille, jetons | O | O | O | O | O | O | O (cartes fournies) | O | O | O |
| Import de ses propres cartes | O | O | O | O | O | O (100 Mo) | **€** | ? | O | O |
| Brouillard | O | O | O | O | ? | O manuel | O | O | O | O |
| Éclairage/vision dynamique | O/E | O | O | ? | ? | **€** | ? | O | O | O |
| Dés | E officiel | O | ? | O | ? | O | O | ? | O | O |
| Initiative | E officiel | O | O | O | O | ? | O | ? | O | O |
| Fiches de personnage | E tiers | par scripts | ? | via DDB | ? | O | via DDB | O | O | liens vers notes |
| Import UVTT | O | O | O | O | aucune trace | script tiers | ? | ? | O | O |
| Mobile/tablette | ? | N (Java) | ? | ? | O | ? | ? | O | O | compagnon |
| Auto-hébergement | N (sauf Legacy) | O | O | N | O | N | N | N | O | local seulement |
| Joueur sans compte | ? | installation requise | ? | N (DDB) | O | ? | N | ? | ? | O |

Sources de la matrice :
- READMEs : [PlanarAlly](https://github.com/Kruptein/PlanarAlly), [MapTool](https://github.com/RPTools/maptool), [ogres](https://github.com/samcf/ogres), [CozyVTT](https://github.com/CheekyChinchilla/CozyVTT), [Atlas](https://github.com/atlas-vtt/atlas-vtt) [G].
- AboveVTT : déduit des noms de fichiers du [dépôt](https://github.com/cyruzzo/AboveVTT) (brouillard, météo, dés, combat, vidéo) [G].
- Extensions officielles Owlbear (initiative, dés, anneaux de couleur marqués « verified ») [G] — [dépôt extensions](https://github.com/owlbear-rodeo/extensions) ; absence de fiches natives [R][T] — [dmscribe](https://dmscribe.com/guides/owlbear-rodeo-notes).
- Roll20 : brouillard gratuit, éclairage payant [R][T, concurrent] — [RollQuest](https://www.rollquest.io/blog/best-free-virtual-tabletops), [Realm VTT](https://www.realmvtt.com/roll20-alternative).
- DDB Maps gratuit : neuf cartes de base, monstres des règles de base, brouillard, initiative, dés partagés [R][T] — [dbotmaker](https://dbotmaker.io/review/d-d-beyond-maps).
- MapTool, vision, lumière et macros [R][T] — [gitnux](https://gitnux.org/best/virtual-tabletop-software/) ; installation et Java requis, prise en main raide — [pistack, juin 2026](https://www.pistack.xyz/posts/2026-06-06-self-hosted-virtual-tabletop-rpg-maptool-foundryvtt-planarally/).

### Inferences
- Créneau disponible : auto-hébergé + joueur sans installation + éclairage gratuit + interface simple. CozyVTT y est déjà et avance vite ; « gratuit et auto-hébergé » ne suffit donc plus à se distinguer.
- Les limites des offres gratuites hébergées portent surtout sur le stockage (100-200 Mo), le nombre de salles et l'import de cartes. Un outil auto-hébergé supprime ces limites : argument simple à mettre en avant.

### Gaps
- Les cases « ? » n'ont pas été vérifiées. Prix à reconfirmer sur les sites officiels.
- Tarif et statut 2026 de Tableplop et Shmeppy : seulement des sources tierces contradictoires.

## 2. Pourquoi Owlbear et ses semblables sont-ils jugés « légers », et que demandent encore leurs utilisateurs ?

### Takeaway
« Léger » veut dire : lien partagé, carte et jetons en quelques minutes, rapide sur une machine faible, règles non imposées. Les demandes ouvertes portent sur le confort (import, gestion des ressources, raccourcis, règle, réglage de grille) plus que sur l'automatisation.

### Cited Findings
**Éloges (opinions)**
- Un blogueur ne veut d'un VTT qu'une carte et des jetons, ce qu'Owlbear lui donne ; il prévient qu'un habitué de Roll20 y trouvera des manques [R] — [blog via Goodreads](https://www.goodreads.com/author_blog_posts/20634178-owlbear-rodeo-a-simple-d-d-virtual-tabletop) (ancien, ère 1.0).
- Un avis le trouve rapide même sur un portable peu puissant [R] — [AlternativeTo](https://alternativeto.net/software/owlbear-rodeo/about/). **Attention :** les avis « sans inscription » et « pas d'éclairage dynamique » datent de la 1.0.
- ogres se définit comme une alternative « very lightweight » limitée à l'essentiel [G] — [README](https://github.com/samcf/ogres).

**Le cœur est minimal, le reste passe par des extensions**
- L'annuaire officiel d'Owlbear compte 100 extensions au 27/12/2026, dont suivi de PV, fiches, règles de mesure, auras, météo, journaux, musique, butin, brouillard dynamique, lecteur PDF, écran de MJ [G] — [extensions.json](https://github.com/owlbear-rodeo/extensions).
- Investissements officiels de 2026 : alignement automatique de la grille, détection automatique du brouillard (version finale réservée aux abonnés), brouillard dynamique refait [R] — [2.4](https://blog.owlbear.rodeo/owlbear-rodeo-2-4-release-notes/), [Forecast](https://blog.owlbear.rodeo/forecast-released/), [alignement](https://blog.owlbear.rodeo/effortless-map-alignment/), [Bluesky](https://bsky.app/profile/owlbear.rodeo).

**Demandes ouvertes, dans l'ordre du tri par « pouce levé » (nombres de votes non visibles) [G]**
- [Atlas](https://github.com/atlas-vtt/atlas-vtt/issues?q=is%3Aissue%20is%3Aopen%20sort%3Areactions-%2B1-desc) (236 ouverts) : **1. serveur auto-hébergé pour le jeu en ligne** ; 2. images distantes ; 3. lier une note à un jeton ; 5. ajout de jetons plus intuitif ; 8. iPad ; 11. **estimation automatique de la grille « Owlbear Rodeo-style »** ; 19. aimanter les murs à la grille ; 21. modifier plusieurs jetons à la fois ; 24. initiative narrative/« popcorn ».
- [PlanarAlly](https://github.com/Kruptein/PlanarAlly/issues?q=is%3Aissue%20is%3Aopen%20sort%3Areactions-%2B1-desc) (96 ouverts) : brouillard « RTS » (zones déjà explorées), marqueur d'invisibilité, méthodes de mesure, OIDC, paquets de cartes à jouer, gestion visuelle des ressources, écran des raccourcis.
- [MapTool](https://github.com/RPTools/maptool/issues?q=is%3Aissue%20is%3Aopen%20sort%3Areactions-%2B1-desc) (902 ouverts) : Flatpak, chat HTML5, aimantation aux lignes, position et zoom de départ, cartes animées, cartes groupées en arborescence.
- [AboveVTT](https://github.com/cyruzzo/AboveVTT/issues?q=is%3Aissue%20is%3Aopen%20sort%3Areactions-%2B1-desc) (53 ouverts) : **1. meilleur import/export** ; cartes à phases ; import depuis les créateurs Patreon ; liste des jetons de la scène ; audio avec fondu ; raccourcis personnalisables ; élévation.
- CozyVTT, arriéré public : cartes et jetons animés, effets sonores, notifications de tour, historique des fiches, listes partagées d'objets et de sorts, traduction (ticket n° 30), PDF dans tous les navigateurs, quota par utilisateur [G] — [FUTURE_FEATURES.md](https://github.com/CheekyChinchilla/CozyVTT/blob/main/docs/FUTURE_FEATURES.md).
- Friction de l'auto-hébergement : redirection de ports, CG-NAT ; contournement par tunnels [R] — [prérequis Foundry](https://foundryvtt.com/article/requirements/), [guide Pinggy](https://pinggy.io/blog/foundry_vtt/). CozyVTT recommande Cloudflare Tunnel, Tailscale ou ZeroTier [G] — [README](https://github.com/CheekyChinchilla/CozyVTT).

### Inferences
- Demandes récurrentes dans au moins deux projets : import/export, grille facile, ressources bien rangées, raccourcis, mesure configurable, cartes animées, audio, usage sur tablette. Ce sont de bons candidats avant toute automatisation de règles.
- Une aide « inviter mes joueurs » (tunnel guidé, test de connexion, lien) aurait plus d'effet qu'une fonction de jeu supplémentaire.
- L'annuaire d'Owlbear suggère un modèle : cœur petit, API d'extension, options désactivées par défaut.

### Gaps
- Pas de classement officiel des demandes Owlbear trouvé ; pas de lecture de Reddit ou Discord. Les tickets GitHub surreprésentent les utilisateurs techniques.

## 3. Quels projets ont calé ou disparu, pourquoi, et quel rythme est réaliste ?

### Takeaway
Les échecs documentés tiennent au coût d'hébergement d'un service gratuit, à l'épuisement des bénévoles et à la réécriture complète. Une personne seule à temps partiel tient environ 2 à 4 versions majeures par an ; les rythmes de 2026 (dizaines de versions en trois mois) sont exceptionnels et non éprouvés dans la durée.

### Cited Findings
**Arrêts et ralentissements**
- **Owlbear 1.0 → 2.0** (post-mortem par les auteurs) [G] — [README](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy) : projet passion de début 2020, nuits et week-ends ; fin 2021 ils y passaient plus de temps qu'à leur emploi, ont tout jeté et recommencé ; 2.0 sortie mi-2023. Leçons techniques, citées :
  - État React par contextes : « This is a bad idea ».
  - Aucune gestion des collisions d'édition : « it can be pretty easy to brick a map » ; la 2.0 utilise un CRDT.
  - Images stockées dans le navigateur : « it bit us hard having to tell users every week that there was no way to recover their data ».
  - WebRTC : « great on paper but it will never be reliable ».
- **One More Multiverse** : fermeture annoncée en mai 2024, service non viable financièrement ; 90 jours pour récupérer ses données [R] — [TechRaptor](https://techraptor.net/tabletop/news/one-more-multiverse-vtt-platform-announces-closure), [GameSpot](https://www.gamespot.com/articles/one-of-the-best-ways-to-remotely-play-ttrpgs-is-shutting-down/1100-6523410/).
- **Sigil** (VTT 3D de Wizards) : développement arrêté puis fermeture fin octobre 2026 [R] — [EN World](https://www.enworld.org/posts/9619736/), [D&D Beyond](https://www.dndbeyond.com/posts/2086-closing-the-chapter-on-sigil-and-thanking-the?page=12).
- **Astral** : serveurs fermés le 30/08/2022 selon un message de forum du VTT Wiki (page exacte non identifiée, à recouper) [R][T] — [VTT Wiki](http://rpgvirtualtabletop.wikidot.com/discontinued-vtts).
- **Mythic Table** : afflux de bénévoles en 2019, puis retombée rapide [R] — [rapport sept. 2019](https://www.mythictable.com/reports/2019/09/) ; ~215 h de bénévolat contre 335 h le mois d'avant [R] — [juil. 2020](https://www.mythictable.com/reports/2020/07/). Commits par an : 747 (2020), 304, 54, 20, 40, 20 (2025), puis **176 en 2026**, surtout du fondateur ; dernier commit 21/11/2026 [G] — [GitLab](https://gitlab.com/mythicteam/mythictable). Il est donc faux de le dire mort.
- **Tarrasque App** (successeur libre de Tarrasque.io) : resté « pre-alpha », dernier commit 18/04/2024, ~99 % des commits d'une personne [G] — [dépôt](https://github.com/tarrasqueapp/tarrasqueapp). Cause non publiée.
- **Open-VTT** (Godot) : dernier commit de la branche principale 06/09/2024, un seul auteur [G] — [dépôt](https://github.com/Khazlor/Open-VTT).
- **AboveVTT**, aveu du fondateur : « things got out of hand », « I took every possible bad shortcut » [G] — [README](https://github.com/cyruzzo/AboveVTT). Le projet reste pourtant très actif.

**Rythmes mesurés (tags et commits, 27/12/2026) [G]**

| Projet | Commits 2024 / 2025 / 2026 | Versions stables | Part du 1er contributeur |
|---|---|---|---|
| [PlanarAlly](https://github.com/Kruptein/PlanarAlly/releases) (depuis 2018) | 212 / 247 / 201 | 3 versions principales par an en 2023, 2024, 2025 ; 2 en 2026 (fév., sept.) | ~70 % |
| [MapTool](https://github.com/RPTools/maptool/releases) (dépôt depuis 2014) | 1541 / 1840 / 1001 | 1.14 en nov. 2023 → 1.16 en mars 2025 (16 mois ; 1.15 restée en RC) ; 3 versions mineures en 2025 ; 1.19 en RC en déc. 2026 | ~31 % |
| [AboveVTT](https://github.com/cyruzzo/AboveVTT/releases) | 1921 / 2138 / 2724 | 1.49 → 1.62 entre fév. et déc. 2026, soit plus d'une par mois | ~74 % |
| [ogres](https://github.com/samcf/ogres) | 141 / 70 / 17 | aucun tag | ~99 % |
| [CozyVTT](https://github.com/CheekyChinchilla/CozyVTT/releases) | – / – / 3838 | v1.9.0 sept mois après la création | ~99 % |
| [Atlas](https://github.com/atlas-vtt/atlas-vtt/releases) | – / – / 5338 | 0.24.0 trois mois après la création | ~91 % |

(Les parts sont approximatives : un même auteur peut avoir plusieurs identités git.)

### Inferences
- Tous ces projets sauf MapTool dépendent d'une seule personne. Le premier risque pour Foundry Lite est l'abandon, pas l'absence de fonctions.
- Cadence prudente : une version mineure thématique tous les 2 à 4 mois, correctifs entre les deux ; v2.0 vers 12 à 24 mois. Au-delà, aligner la promesse sur le temps réellement disponible.
- À éviter vu ces cas : 3D, voix/vidéo WebRTC maison, hébergement gratuit centralisé, réécriture totale, images stockées seulement dans le navigateur.
- À faire tôt : sauvegarde et export complets, format de données versionné, gestion des éditions simultanées et annulation.

### Gaps
- Pas de post-mortem public pour Tarrasque App, Open-VTT ou Astral : ne pas leur attribuer de cause.
- Le lien entre « dérive de périmètre » et arrêt est plausible, mais aucune source ne le prouve pour un projet précis.

## 4. Quels formats et API ouverts offrent des gains peu coûteux ?

### Takeaway
Priorité nette : import Universal VTT (.uvtt/.dd2vtt), qui apporte d'un coup carte, murs, portes et lumières depuis de nombreux éditeurs. Ensuite, compendium SRD 5.2.1 (et 5.1) embarqué avec attribution. L'import UVTT est absent du code actuel de Foundry Lite.

### Cited Findings
**Universal VTT**
- Aucune mention d'« uvtt » ou « dd2vtt » dans `/home/user/FoundryLite/src` et `/public` (recherche du 27/12/2026) [G, dépôt local].
- Format : un JSON avec image, `resolution` (taille, origine, pixels par case), `line_of_sight` (murs), `objects_line_of_sight`, `portals` (portes : position, bornes, rotation, fermé, isolé), `lights` (position, portée, intensité, couleur, ombres) [R] — [structures Go](https://pkg.go.dev/github.com/DaanV2/mechanus/server/infrastructure/vttrpg/uvtt), [Little Dungeons](https://littledungeons.itch.io/inky-dungeons/devlog/1896535/the-dd2vtt-file-format-explained-with-a-python-example).
- `.dd2vtt`, `.df2vtt` et `.uvtt` sont la même chose ; pas d'animation ni de jetons séparés [R] — [Arkenforge](https://arkenforge.com/universal-vtt-files/).
- Pièges relevés : couleurs sur huit chiffres hexadécimaux, `closed: false` interprété comme fenêtre par un importeur Foundry [R] — [DEV, comparaison des importeurs](https://dev.to/bananafestdestiny/exporting-universal-vtt-dd2vtt-files-that-owlbear-rodeo-and-foundry-actually-import-checked-n32). Murs hors de l'image : CozyVTT a dû ajouter un avertissement en sept. 2026 [G] — [dépôt](https://github.com/CheekyChinchilla/CozyVTT).
- Déjà pris en charge par PlanarAlly (fév. 2021), MapTool (v0.3 en juin 2021), AboveVTT (mars 2023), Atlas (oct. 2026) et CozyVTT [G, historiques git] — ex. [PlanarAlly](https://github.com/Kruptein/PlanarAlly). Atlas l'a ajouté douze jours après sa création.
- « UVTT v2 » existe en 2.0.0-rc2, avec 0 étoile : à surveiller, pas à implémenter [G] — [dépôt](https://github.com/TheGeolama/uvtt-v2-specification).

**Règles et compendiums**
- SRD 5.1 et 5.2 sont sous CC-BY-4.0 [R] — [FAQ officielle SRD](https://www.dndbeyond.com/srd).
- Open5e : API REST, `/v2/creatures/`, auto-hébergeable (Django, SQLite) [R] — [dépôt](https://github.com/open5e/open5e-api). Un développeur y compte 331 créatures SRD 2024, sans illustrations [R] — [ticket tiers](https://github.com/GilbertJsin/codex/issues/69). Open5e sert aussi des contenus tiers : filtrer par document et par licence.
- dnd5eapi ne couvrirait que le SRD 2014 [R] — [freepublicapis](https://www.freepublicapis.com/dungeons-and-dragons-api).
- ORC (Pathfinder Remaster, etc.) : voir section 5.

**Cartes et audio**
- Watabou One Page Dungeon : export JSON (rectangles + portes) ; images réutilisables, même commercialement, attribution appréciée mais non exigée ; générateur non open source [R] — [page itch.io](https://watabou.itch.io/one-page-dungeon/comments?after=228).
- Dungeon Scrawl : export UVTT, réservé à l'offre Pro (~5 $/mois) [R] — [blog officiel](https://blog.dungeonscrawl.com/uvtt-export), tarif [T] — [anvilnink](https://anvilnink.com/best-dnd-map-makers/).
- Kenku FM : GPL-3.0, serveur HTTP optionnel pour piloter la lecture, v1.5.5 de mars 2026 [G] — [dépôt](https://github.com/owlbear-rodeo/kenku-fm). Port 3333 par défaut, **sans authentification** [R] — [fork dahjin](https://github.com/dahjin/kenku-fm/releases/tag/v1.9.0).

**Ressources graphiques**

| Source | Licence | Intégrable au dépôt ? |
|---|---|---|
| [game-icons.net](https://game-icons.net/about.html) | CC BY 3.0 en majorité [R] | Oui, avec crédit par auteur |
| Images CC0 d'OpenGameArt utilisées par [Owlbear Legacy](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy) (Dungeon Crawl 32x32, 496 icônes, portraits) [G] | CC0 selon ce README | Oui ; revérifier chaque page |
| [2-Minute Tabletop](https://2minutetabletop.com/product/hero-tokens-2/) | CC BY-NC 4.0 pour les jetons vus [R] | À éviter : la clause NC est incompatible avec un dépôt réutilisable librement |
| [Forgotten Adventures](https://www.patreon.com/forgottenadventures/posts/commercial-use-21728541) | Même la licence commerciale exclut l'intégration dans un logiciel [R] | Non ; les utilisateurs peuvent importer leurs fichiers |

### Inferences
Ordre valeur/effort proposé :
1. Import UVTT (petit effort, car murs, portes et lumières existent déjà dans Foundry Lite selon son README).
2. SRD embarqué en JSON local plutôt qu'un appel à Open5e : hors ligne et stable.
3. Pack d'icônes et de jetons CC0/CC-BY avec fichier de crédits.
4. Import JSON Watabou.
5. Pont Kenku FM, optionnel et limité à la machine du MJ.

### Gaps
- Pas de spécification officielle unique du format UVTT 0.2/0.3 trouvée : tester avec de vrais fichiers exportés de plusieurs éditeurs.
- Licence de Dungeon Scrawl gratuit et de Tom Cartos non vérifiée.

## 5. Quelles limites légales pour un projet nommé « Foundry Lite » ?

### Takeaway
Le contrat de Foundry interdit clairement de reprendre son code hors de Foundry ; il ne dit rien des marques dans la version lue. Le nom « Foundry Lite » reste le risque principal, car il évoque une version officielle allégée du même type de produit : le changer avant de gagner en visibilité est le choix prudent. *(Recherche, pas un avis juridique.)*

### Cited Findings
**Contrat Foundry VTT.** Texte lu : version 11.293 du 2 mars 2023, copie dans un dépôt tiers [G] — [license.html](https://github.com/amumm/foundry-server/blob/main/license.html) ; page officielle : [foundryvtt.com/article/license](https://foundryvtt.com/article/license/), non ouverte, mais dont un résumé de recherche reprend les mêmes clauses de paquets [R]. Citations exactes de la copie :
- « Foundry Gaming LLC retains all intellectual property rights in the software. »
- « You may not separately publish any portions of the software except under the provisions outlined in the following section regarding authorized module development. »
- « Publication of packages which reference or include software code and function in the absence of the base software is not permitted. »
- « You may distribute these packages provided they are designed to be used only in conjunction with a licensed copy of the software. »
- « This license is not to be construed as prohibiting or limiting any fair use sanctioned by copyright law. »
- **Le mot « trademark » n'apparaît pas dans ce texte.** Aucune règle officielle d'usage du nom n'a été trouvée.
- Les conditions du site interdiraient aussi rétro-ingénierie et distribution sans accord écrit [R] — [Terms of Service](https://foundryvtt.com/article/terms-of-service/).

**Nom**
- Un hébergeur tiers écrit que « Foundry VTT » et « Foundry Virtual Tabletop » sont des marques de Foundry Gaming, LLC, et n'emploie ces noms que pour désigner le logiciel hébergé (usage nominatif) [R] — [VTT Online](https://vtt-online.com/terms). C'est l'affirmation d'un tiers.
- Aucun enregistrement USPTO/EUIPO confirmé ni infirmé ; aucun cas de projet renommé de force trouvé.

**Wizards / D&D**
- Le SRD 5.2.1 exige la phrase d'attribution fournie par Wizards et aucune autre mention de Wizards ; il autorise « compatible with fifth edition » ou « 5E compatible » [R] — [PDF officiel](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf).
- Tout D&D n'y est pas : Artificier, Aasimar et Beholder en sont exclus [R] — [FAQ SRD](https://www.dndbeyond.com/srd).
- Politique VTT : le projet de janv. 2023 (OGL 1.2) a été abandonné après 86 % d'avis défavorables ; Wizards a dit que le passage en Creative Commons rend une politique VTT inutile et irrévocable la mise à disposition [R] — [D&D Beyond, 27/01/2023](https://www.dndbeyond.com/posts/1439-ogl-1-0a-creative-commons).

**ORC**
- L'ORC couvre les mécaniques de jeu, pas les marques, l'univers, l'art ni les cartes ; elle ne concède aucune licence sur du code ; vos propres mécaniques publiées passent sous les mêmes termes ; pas de restriction de plateforme [R] — [page ORC de Paizo](https://paizo.com/orclicense), [FAQ AxE](https://downloads.paizo.com/ORC_AxE_FINAL.pdf).

**Réutilisation de code (Foundry Lite affiche ISC dans son README) [G]**

| Source | Licence | Conséquence |
|---|---|---|
| [PlanarAlly](https://github.com/Kruptein/PlanarAlly) | MIT | Reprise possible avec la notice |
| [Système dnd5e pour Foundry](https://github.com/foundryvtt/dnd5e) | MIT pour le code | Dépend de l'API Foundry ; vérifier séparément la licence des données et images |
| [MapTool](https://github.com/RPTools/maptool), [AboveVTT](https://github.com/cyruzzo/AboveVTT), [CozyVTT](https://github.com/CheekyChinchilla/CozyVTT), [ogres](https://github.com/samcf/ogres) | AGPL-3.0 | Copier du code imposerait l'AGPL à l'ensemble ; s'inspirer des fonctions reste possible |
| [Owlbear Legacy](https://github.com/owlbear-rodeo/owlbear-rodeo-legacy) | Usage personnel | Ne pas copier |

### Inferences
- **Nom.** « Foundry » seul est un mot courant, mais associé à un VTT il crée un risque de confusion. « Lite » suggère une édition officielle. Pistes : nouveau nom sans « Foundry », et une phrase descriptive du type « alternative libre et légère, non affiliée à Foundry Gaming LLC ». Un avertissement seul réduit le risque sans le supprimer.
- **Modules Foundry.** Une compatibilité avec les modules existants est à exclure : coûteuse, et le contrat interdit de publier des paquets contenant du code Foundry qui marchent sans Foundry. Lire un export JSON fait par l'utilisateur de *ses propres* données semble bien moins risqué (l'utilisateur garde la propriété des données créées, selon le même contrat), mais les données payantes ou sous licence restent protégées.
- **SRD.** Prévoir un écran « Mentions légales » avec les attributions exactes 5.1 et 5.2.1, et ne pas livrer les monstres et noms hors SRD.

### Gaps
- Version actuelle (v13/v14) du contrat Foundry non lue : à vérifier dans un navigateur.
- Statut des marques à vérifier sur tmsearch.uspto.gov et EUIPO/INPI.
- Fan Content Policy de Wizards non ouverte. Texte exact de l'attribution SRD à copier depuis le PDF officiel, pas depuis ces notes.
