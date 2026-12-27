# Attentes des utilisateurs de Foundry VTT (et d'une version gratuite plus légère)

> Relevé du 27 décembre 2026. **Niveau de preuve par mode d'accès :**
> - **[GH]** : page GitHub ouverte et lue (via un résumeur automatique). Les nombres de 👍 viennent de la page de chaque ticket. Attention : le nombre affiché dans la *liste* des tickets est celui des commentaires, pas des votes.
> - **[IDX]** : page non ouverte (foundryvtt.com, enworld.org, reddit.com, etc. bloqués par le réseau de la session). Contenu lu uniquement dans les extraits et résumés d'un moteur de recherche : chiffres à revérifier avant publication.
> - **OFF** = fait officiel de l'éditeur ; **OPI** = opinion individuelle ; **COM** = site commercial ou tiers intéressé.

## 1. Quelles sont les demandes les plus votées (tracker GitHub officiel et votes Patreon) ?

### Takeaway
Sur GitHub, les votes sont faibles (maximum relevé : 24 👍) et portent surtout sur la maîtrise des mises à jour, les sauvegardes, la traduction du contenu et l'authentification. Les votes Patreon, plus massifs (1 724 voix en 2023), privilégient les déclencheurs, le terrain et le couvert, les gabarits, le brouillard manuel et les fenêtres détachables.

### Cited Findings
**Tickets GitHub, votes 👍 sur le message initial [GH]**

| 👍 | Demande | Dates / statut | Source |
|---|---|---|---|
| 24 | Authentification HTTP / SSO / proxy pour instances auto-hébergées | ouvert depuis le 10/09/2020 ; encore commenté en juillet 2026 | [#3568](https://github.com/foundryvtt/foundryvtt/issues/3568) |
| 23 | Intégrer Babele (traduction des compendiums) au cœur | 19/10/2023, fermé comme doublon de #7283 | [#10115](https://github.com/foundryvtt/foundryvtt/issues/10115) |
| 23 | Échelle globale des tokens (anneaux dynamiques) | ouvert le 01/08/2024, livré le 18/08/2024 | [#11525](https://github.com/foundryvtt/foundryvtt/issues/11525) |
| 22 | Vérifier les mises à jour de modules **sans** les installer, avec notes de version | ouvert le 14/01/2023, reporté de V12 à V13 puis V14, retiré de V14 le 14/05/2026, toujours ouvert | [#8732](https://github.com/foundryvtt/foundryvtt/issues/8732) |
| 21 | Contrôle de compatibilité des systèmes et modules avant mise à jour | 02/09/2022, livré le 01/11/2023 (V11) | [#8064](https://github.com/foundryvtt/foundryvtt/issues/8064) |
| 14 | Afficher la latence des joueurs | 04/06/2024, livré en V13 ; critique du 08/05/2025 (6 👍) : chacun ne voit que sa propre latence, le MJ ne voit pas celle des autres | [#11132](https://github.com/foundryvtt/foundryvtt/issues/11132) |
| 13 | Sauvegarde intégrée (zip du monde) | 22/05/2020, livré en V11 (2023) | [#2912](https://github.com/foundryvtt/foundryvtt/issues/2912) |
| 13 | Cadre de traduction du contenu en base | ouvert le 13/06/2022, priorité « High », assigné le 22/10/2026 | [#7283](https://github.com/foundryvtt/foundryvtt/issues/7283) |
| 7 | Chat : couleur du joueur, avatar, indicateur de saisie, fusion des messages, autocomplétion des chuchotements, archivage, chargement différé | ouvert le 24/08/2023 | [#9954](https://github.com/foundryvtt/foundryvtt/issues/9954) |
| 7 | Fenêtres détachables (multi-écrans) | 03/12/2018, livré en V14 (02/09/2025) | [#230](https://github.com/foundryvtt/foundryvtt/issues/230) |
| 5 | Permissions de dossier appliquées récursivement | ouvert le 13/10/2020 ; signalé dès 02/2021 comme fréquemment demandé sur Discord | [#3807](https://github.com/foundryvtt/foundryvtt/issues/3807) |
| 2 | Découper les grandes textures pour le matériel modeste | ouvert le 09/08/2022 | [#7797](https://github.com/foundryvtt/foundryvtt/issues/7797) |
| 1 | Optimisation automatique des images et sons à l'import (WebP, bitrate) | ouvert le 09/03/2024 ; l'éditeur doute de l'implémenter et juge que c'est la responsabilité de l'utilisateur | [#10491](https://github.com/foundryvtt/foundryvtt/issues/10491) |
| 1 (et 8 👎) | Support MCP / IA | 12/03/2026 : seul **rejet** net relevé ; l'éditeur note l'hostilité de la communauté | [#13941](https://github.com/foundryvtt/foundryvtt/issues/13941) |

- Exemple concret de la douleur liée aux mises à jour : un commentaire du 24/09/2026 rapporte un module passé de 5.3.3 à 6.0 sans consentement, cassant les extensions dépendantes — [#8732](https://github.com/foundryvtt/foundryvtt/issues/8732) [GH]
- Le tracker compte 59 Epics ouverts. Parmi eux : objets interactifs (2018), jets opposés multi-joueurs (2019), météo avancée (2019, prévue V15 Prototype 1), macros V2 (2020), ambiances sonores multicouches (2021), menu d'accessibilité (2021), recherche et étiquetage des fichiers (2021), passe d'optimisation profonde (2022), chantier « UX Streamlining » (22/10/2026) — [Epics ouverts](https://github.com/foundryvtt/foundryvtt/issues?q=is%3Aissue+is%3Aopen+type%3AEpic+sort%3Aupdated-desc) [GH]
- Accessibilité : 75 tickets étiquetés `a11y`. Encore ouverts : navigation clavier des onglets (2021), textes alternatifs des images de journal (11/2025), taille des boutons avec grande police (11/2025). Livrés : échelle d'interface (31/10/2024), fond de chat pour photosensibles (13/08/2026) — [liste a11y](https://github.com/foundryvtt/foundryvtt/issues?q=is%3Aissue+label%3Aa11y+sort%3Areactions-desc) [GH]

**Votes Patreon (soutiens payants, choix multiple)**
- V12 (clos le 15/07/2023), **1 724 voix** : déclencheurs d'événements 320 ; terrain et couvert 319 ; gabarits avancés 279 ; objets plaçables 242 ; brouillard de guerre amélioré 200 ; types de scènes et transitions 165 ; effets d'environnement animés 127 ; ambiances sonores dynamiques 72 — [Patreon V12](https://www.patreon.com/foundryvtt/posts/version-12-vote-84671200) [IDX, OFF]
- V10 (janvier 2022), score **provisoire** après 426 votes : journaux v2 25 %, gabarits avancés 23 %, créateur d'aventures 18 %. Client joueur, modes de vision, brouillard simple et outils de canevas : 8 % ou moins — [miroir r/FoundryVTT](https://libredd.it/r/FoundryVTT/comments/rzqxah/foundryvtt_v10_feature_prioritisation_poll/) [IDX]
- Gagnants antérieurs : Active Effects (V7), tuiles en surplomb (V8), cartes à jouer (V9), journaux améliorés (V10) — [vote V12](https://foundryvtt.com/article/v12-patreon-vote/) [IDX, OFF]
- V14 (22/05 au 05/06/2025) : gagnant = applications détachables. Autres options : outils de dessin, gabarits, étiquettes et recherche, vision, brouillard manuel, objets plaçables, effets de région — [vote V14](https://foundryvtt.com/article/v14-patreon-vote/), [14.349](https://foundryvtt.com/releases/14.349) [IDX, OFF]
- V15 (06/11 au 30/11/2026) : étiquetage et recherche d'assets, outils de dessin, vision et détection, objets interactifs, sous-types de scènes, effets de région, sons de déplacement (7 des 8 options identifiées) — [vote V15](https://foundryvtt.com/article/v15-patreon-vote/) [IDX, OFF]

### Inferences
- Les demandes de « confiance » (sauvegarde, mise à jour maîtrisée, compatibilité, latence visible) sont aussi votées que les fonctions visuelles, et peu coûteuses pour un VTT léger.
- L'optimisation des assets à l'import est peu votée, mais l'éditeur la décline : opportunité de différenciation, car elle traite la cause matérielle des lenteurs.
- GitHub reflète les développeurs et utilisateurs avancés ; Patreon, les fans payants. Aucun des deux ne représente les gens qui ont évité Foundry.

### Gaps
- Résultat du vote V15 et décompte du vote V14 non trouvés.
- Le tri GitHub « réactions » mélange toutes les réactions. Seuls les tickets du tableau ont été vérifiés un à un : ce n'est pas un top exhaustif.

## 2. Quels modules sont les plus installés et quels manques révèlent-ils ?

### Takeaway
L'utilisateur médian a 19 modules installés (2026) et aucun contenu premium. Les plus présents couvrent les dés 3D ou cliquables, les animations et la météo, les niveaux et la hauteur, la fabrication de tokens, l'accès rapide aux actions, le suivi de combat et l'import de cartes.

### Cited Findings
- Médiane 2026 : 1 système, 19 modules, aucun contenu premium — [Year in Review 2026, repris par EN World](https://www.enworld.org/threads/foundry-vtt-year-in-review-2026-most-popular-game-systems.719217/) [IDX, OFF]. En 2025 : médiane 21, moyenne 37,44, maximum 2 416 — [Year in Review 2025](https://foundryvtt.com/article/year-in-review-2025/) [IDX, OFF]
- 5 338 modules approuvés en 2026 — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]

**Top 30 officiel, mai 2026 (% d'utilisateurs l'ayant installé)** — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]. *La colonne « besoin révélé » est mon interprétation.*

| Rang | Module | % | Besoin révélé |
|---|---|---|---|
| 1 | libWrapper | 68,92 | bibliothèque technique : les modules se marchent dessus |
| 2 | socketlib | 58,79 | bibliothèque technique |
| 3 | Dice So Nice! | 55,16 | dés 3D partagés |
| 4 | Dice Tray | 42,05 | lancer des dés par clic, sans taper de formule |
| 5 | Sequencer | 33,09 | effets visuels enchaînés |
| 6 | Monk's Active Tile Triggers | 31,83 | pièges, téléporteurs, déclencheurs sans code |
| 7 | Gambit's FXMaster | 29,08 | météo et ambiance |
| 8 | Tokenizer | 28,25 | fabriquer un token depuis une image |
| 9 | TheRipper93's Module Hub | 26,94 | dépendance d'une suite de modules |
| 10 | Wall Height | 26,92 | murs avec hauteur |
| 11 | Dynamic Active Effects | 25,57 | automatisation des effets |
| 12 | Token Action HUD Core | 24,65 | agir sans ouvrir la fiche |
| 13 | Automated Animations | 24,46 | animations de sorts et d'armes |
| 14 | Levels | 23,64 | bâtiments à étages |
| 15 | lib - ColorSettings | 23,38 | bibliothèque |
| 16 | DDB-Importer | 22,91 | import depuis D&D Beyond |
| 17 | JB2A | 22,25 | bibliothèque d'animations |
| 18 | PopOut! | 21,23 | multi-écrans |
| 19 | Token Magic FX | 21,20 | effets sur tokens |
| 20 | Midi QOL | 20,82 | automatisation du combat 5e |
| 21 | Carousel Combat Tracker | 20,42 | ordre d'initiative visible en bandeau |
| 22 | Universal Battlemap Importer | 19,07 | import de cartes avec murs et lumières (UVTT) |
| 23 | Simple Calendar | 18,92 | calendrier et temps de campagne |
| 24 | Monk's TokenBar | 18,12 | état du groupe, demandes de jets |
| 25 | Better Roofs | 17,23 | toits |
| 26 | Quick Insert | 16,89 | recherche instantanée |
| 27 | Token Attacher | 16,55 | décors préfabriqués |
| 28 | Settings Extender | 16,03 | bibliothèque |
| 29 | Item Piles | 16,03 | butin, coffres, marchands |
| 30 | Torch | 15,56 | allumer une torche en un clic |

- Évolution : Dice So Nice 56,01 % (2024), 55,18 % (2025), 55,16 % (2026) ; Dice Tray 43,99, 42,65, 42,05 — [2024](https://foundryvtt.com/article/year-in-review-2024/), [2025](https://foundryvtt.com/article/year-in-review-2025/), [2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]
- Simple Calendar passe de 26,49 % (2025) à 18,92 % (2026) — [2025](https://foundryvtt.com/article/year-in-review-2025/), [2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]. Drag Ruler (règle au glisser) avait 26,63 % en 2025 et n'est plus dans le top 30 de 2026 — mêmes sources.
- Un suivi tiers donne des chiffres plus élevés (libWrapper 80,9 %, Dice So Nice 70,4 %, Dice Tray 56,2 %) : population différente, préférer les chiffres officiels — [FoundryMods, v14](https://foundrymods.com/best-modules/v14-compatible), [dnd5e](https://foundrymods.com/best-modules/dnd5e) [IDX, COM]
- Mobile : aucun module mobile dans le top 30, mais l'offre existe : [Swipe – Mobile VTT](https://foundryvtt.com/packages/swipe-vtt) (en partie réservé aux abonnés Patreon), [Player Pilot](https://foundryvtt.com/packages/player-pilot), [PocketScroll](https://pocketscroll.app/) (abonnement MJ, gratuit pour les joueurs) [IDX, COM]

### Inferences
- Cœur « sans module » le plus rentable pour un VTT léger : plateau de dés cliquable, dés 3D (désactivables), bandeau d'initiative, création de token, barre d'actions, import UVTT, déclencheurs simples, recherche rapide, torche en un clic.
- Le recul de Drag Ruler et de Simple Calendar coïncide avec l'arrivée en V13 d'une règle de déplacement et d'API de calendrier natives. Causalité plausible, non confirmée.
- « Installé » ne veut pas dire « activé » ni « utilisé ».

### Gaps
- Aucun PDF pager dans le top 30, donc pas de pourcentage. Pas de pourcentage pour les modules mobiles.
- Les tableaux 2025 et 2026 n'ont pas la même méthode (bibliothèques séparées en 2025) : comparer les pourcentages, pas les rangs.

## 3. Qu'ont apporté V12, V13, V14 (et V15), et quelles réactions ?

### Takeaway
Foundry absorbe progressivement ses modules les plus populaires (régions, règle, niveaux, fenêtres détachables), au prix de ruptures. En mai 2026, 12,92 % des utilisateurs étaient en V14 contre 62,97 % en V13. Point stratégique : le mobile, longtemps absent, est désormais officiellement engagé pour V15.

### Cited Findings
- **V12** (stable le 22/05/2024) : régions de scène avec comportements (macro, pause, téléportation), anneaux de token dynamiques, tuiles à élévation graduée, sources d'obscurité, configuration des dés — [12.324](https://foundryvtt.com/releases/12.324) [IDX, OFF]
- **V13** (2025) : refonte de l'interface avec thèmes clair et sombre, échelle et opacité réglables, glisser-mesurer unifié, coût de déplacement par région, portes animées, marqueurs de tour, version Windows portable et version Node dédiée — [13.341](https://foundryvtt.com/releases/13.341), [Year in Review 2025](https://foundryvtt.com/article/year-in-review-2025/) [IDX, OFF]
- **V14** (stable 14.359 le 01/04/2026) : niveaux de scène, fenêtres détachables, palette et onglet des objets plaçables, Active Effects V2, gabarits remplacés par des régions, brouillard partagé, transitions, particules — [14.359](https://foundryvtt.com/releases/14.359) [IDX, OFF]
- Passer de V13 à V14 impose de désinstaller puis réinstaller l'application ; 14.371 (26/11/2026) l'exige à nouveau à cause d'Electron — [14.359](https://foundryvtt.com/releases/14.359), [14.371](https://foundryvtt.com/releases/14.371) [IDX, OFF]
- 14.369 ajoute la génération d'un certificat SSL dans l'application — [14.369](https://foundryvtt.com/releases/14.369) [IDX, OFF]
- 14.371 est centrée sur la sécurité (connexions anonymes et taille des messages limitées, origine WebSocket validée, partage de documents non possédés corrigé). Le début de V15 a été retardé pour traiter un rapport de sécurité — [14.371](https://foundryvtt.com/releases/14.371) [IDX, OFF]
- Adoption en mai 2026 : V13 62,97 %, V14 12,92 % (environ 7 semaines après la sortie) — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/). En 2025, 61 % étaient encore en V12 un mois environ après V13 — [Year in Review 2025](https://foundryvtt.com/article/year-in-review-2025/) [IDX, OFF]
- 144 des 475 systèmes approuvés étaient annoncés compatibles V14 en mai 2026 — [EN World](https://www.enworld.org/threads/foundry-vtt-year-in-review-2026-most-popular-game-systems.719217/) [IDX]. Au 11/10/2026, 238 des 500 modules les plus installés étaient vérifiés V14, 262 ne l'étaient pas — [FoundryMods](https://foundrymods.com/best-modules/v14-compatible) [IDX, COM]
- **V15, engagements officiels quel que soit le vote** : cadre mobile (journaux, compendiums, croix directionnelle éventuelle, fiches mobiles D&D 5e et Crucible), améliorations UX, brouillard manuel, migrations côté client, traduction des compendiums, profilage et optimisation — [vote V15](https://foundryvtt.com/article/v15-patreon-vote/) [IDX, OFF]
- Le ticket mobile (22/10/2026) vise le **jeu en présentiel avec écran partagé** : mode « joystick » à la place du canevas et fiche textuelle à onglets. 14 sous-tâches, aucune terminée — [#14891](https://github.com/foundryvtt/foundryvtt/issues/14891) [GH, OFF]
- Réactions : un utilisateur d'EN World dit que beaucoup de ses modules dnd5e sont restés en V12, un autre incrimine le rythme des versions — [EN World](https://www.enworld.org/threads/foundry-vtt-year-in-review-2026-most-popular-game-systems.719217/) [IDX, OPI]

### Inferences
- Trois douleurs historiques (mobile, traduction, brouillard manuel) sont visées par V15 : ne pas en faire le seul argument différenciant. La fenêtre d'avance existe (V15 non commencée fin novembre 2026), mais elle est temporaire.
- L'adoption lente suggère que les gens attendent leurs modules : un VTT « tout inclus » qui ne casse rien à la mise à jour répond à un besoin réel.

### Gaps
- Pas de fil Reddit représentatif sur V13 ou V14 trouvé (reddit.com inaccessible) : l'accueil réel, notamment de l'interface V13, n'est pas documenté ici.
- Pas de date officielle de sortie de V15.

## 4. Pourquoi quitte-t-on ou évite-t-on Foundry ? Que demandent ceux qui veulent « plus léger, plus simple, gratuit » ?

### Takeaway
Motifs récurrents : entretien des modules après mise à jour, apprentissage, hébergement réseau, temps de préparation, puis matériel et mobile. Le prix est secondaire. La demande type d'un « Foundry simple » : carte, tokens, brouillard ou lumière, dés, connexion par lien, sans automatisation obligatoire.

### Cited Findings
**Prix et licence**
- 50 USD, achat unique, joueurs gratuits — [FAQ](https://foundryvtt.com/article/faq/) [IDX, OFF]
- Une seule instance accessible à d'autres que le titulaire à la fois ; plusieurs instances simultanées = autant de licences. Partager une clé est admis si un seul serveur est joignable à la fois — [licence](https://foundryvtt.com/article/license/), [FAQ](https://foundryvtt.com/article/faq/) [IDX, OFF]
- En France, un blog juge l'achat unique (environ 50 €) avantageux face à l'abonnement Roll20, mais l'outil difficile à aborder et la visibilité des éléments moins intuitive que sur Roll20 (date non relevée) — [Un rôliste flemmard](https://un-roliste-flemmard.com/jdr/foundryvtt-le-meilleur-outil-pour-du-jeu-de-role-en-ligne/) [IDX, OPI]

**Hébergement**
- Répartition 2026 : application Windows/Electron locale 73,47 %, hébergeur partenaire 15,77 %, serveur Node dédié 10,76 % — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/). En 2025, hébergeur 17,10 %, Node 9,66 % — [2025](https://foundryvtt.com/article/year-in-review-2025/) [IDX, OFF]
- Derrière un CGNAT (pas d'IPv4 publique), le wiki communautaire renvoie vers un hébergeur payant ou une autre installation — [wiki communautaire](https://foundryvtt.wiki/en/setup/hosting/freebsd) [IDX]. Des guides entiers traitent de « mes joueurs ne peuvent pas se connecter » — [myvtt.games](https://myvtt.games/blog/foundry-vtt-players-cant-connect) [IDX, COM]
- Témoignages : passer à The Forge pour éviter la redirection de ports ; tunnel Cloudflare gratuit jugé satisfaisant — fils EN World [état des VTT](https://www.enworld.org/threads/current-state-of-vtts.676954/), [sondage hébergement](https://www.enworld.org/threads/poll-vtt-users-do-you-prefer-self-hosted-or-cloud-based-vtts.715442/) [IDX, OPI]
- Contrepoint : dans un sondage EN World, 27 votes (45 %) n'iraient vers un nouveau VTT que s'il est auto-hébergeable, contre 17 (28,3 %) préférant le cloud. Petit échantillon, chiffres variables selon l'instantané — [sondage](https://www.enworld.org/threads/poll-vtt-users-do-you-prefer-self-hosted-or-cloud-based-vtts.715442/) [IDX]

**Modules cassés et mises à jour**
- Fils r/FoundryVTT : [16/09/2022, « Will we ever reach a point where updates do not… »](https://reddit.rtrace.io/r/FoundryVTT/comments/xfxyk9/will_we_ever_reach_a_point_where_updates_do_not), [06/06/2023, « Every major Foundry update be like »](https://reddit.rtrace.io/r/FoundryVTT/comments/142kbvb/every_major_foundry_update_be_like), [août 2021, « Foundry is a mess and it's getting worse »](https://libredd.it/r/FoundryVTT/comments/p46hdu/foundry_is_a_mess_and_its_getting_worse/) (modules dispersés, incompatibles ; lenteurs des fiches et du brouillard). Des MJ y disent ne plus recommander Foundry à des proches peu techniques [IDX, OPI, scores inconnus]
- Des auteurs bénévoles arrêtent (mai 2023, « Death Save », charge de support) — [r/FoundryVTT](https://reddit.rtrace.io/r/FoundryVTT/comments/13skl1h/thank_you_end_of_support_for_death_save/jlsygkv/?context=3) [IDX, OPI]
- Même plainte sur EN World, où Fantasy Grounds est cité comme plus stable — [VTT les moins aimés](https://www.enworld.org/threads/what-vtt-s-do-you-most-dislike-and-why-defenders-welcome-to-defend.711396/page-4) [IDX, OPI]
- Contrepoint : Foundry sans module est jugé stable et rapide — [même fil de 06/2023](https://reddit.rtrace.io/r/FoundryVTT/comments/142kbvb/every_major_foundry_update_be_like) [IDX, OPI]

**Matériel, navigateur, lenteur**
- Minimum : GPU intégré, 8 Go de RAM. Recommandé : GPU dédié WebGL 2.0, 16 Go, écran 1920×1080. Safari non pris en charge ; conçu pour souris et clavier. Serveur : 2 Go de RAM (4 recommandés) — [prérequis](https://foundryvtt.com/article/requirements/) [IDX, OFF]
- Les exigences sont à peu près les mêmes pour les joueurs que pour l'hôte — [FAQ](https://foundryvtt.com/article/faq/) [IDX, OFF]
- Une option « Disable Game Canvas » existe pour les machines faibles — [réglages](https://foundryvtt.com/article/settings/) [IDX, OFF]
- Le nombre de modules pèse surtout sur le chargement : un utilisateur dit avoir retrouvé de la fluidité en passant de 120 à 50 modules, un autre tourne avec 70 sans souci (vers 2020-2021) — [r/FoundryVTT](https://libredd.it/r/FoundryVTT/comments/p46hdu/foundry_is_a_mess_and_its_getting_worse/) et [fils voisins](https://libredd.it/r/FoundryVTT/comments/p8o4qr/technical_issues_caused_a_bad_session_and_im/) [IDX, OPI]
- Tickets ouverts sur ces causes : limiter les messages de chat affichés (09/2025), image fixe à la place des fonds vidéo (2024), HTTP/2 (2019), indice de performance des scènes (2022) — [liste](https://github.com/foundryvtt/foundryvtt/issues?q=is%3Aissue+performance+is%3Aopen+sort%3Areactions-desc) [GH]

**Mobile et tablette**
- La FAQ (datée d'environ mars 2026) dit que le mobile n'est pas encore pris en charge et que l'iPad ne fonctionne pas — [FAQ](https://foundryvtt.com/article/faq/) [IDX, OFF]. Le ticket tactile est ouvert depuis le 13/12/2022, avec 1 seul 👍 — [#8637](https://github.com/foundryvtt/foundryvtt/issues/8637) [GH]

**Apprentissage, préparation, expérience joueur**
- EN World (surtout 2024-2025) : courbe plus raide que Roll20, « bricolage », maintenance ; d'autres contestent et situent la difficulté dans le réseau, le système et l'excès de modules — [Recommandations VTT](https://www.enworld.org/threads/vtt-recommendations.713608/page-2), [VTT de choix](https://www.enworld.org/threads/whats-your-vtt-of-choice.709369/page-11) [IDX, OPI]
- Préparation : des MJ évoquent des heures pour équiper la carte d'une seule rencontre, d'autres reviennent au théâtre de l'esprit — [EN World](https://www.enworld.org/threads/two-roads-diverged-in-a-yellow-wood.720876/), [RPG Pub](https://www.rpgpub.com/threads/im-not-a-fan-of-vtts-and-i-feel-behind-the-times.10425/) [IDX, OPI]
- Joueurs : créer une fiche et la lier au token demande plus de travail que sur Roll20 ; l'absence d'assistant de création de personnage est un frein ; l'interface joueur devrait être la plus soignée (2020-2021) — [r/FoundryVTT, « What does Roll20 have… »](https://libredd.it/r/FoundryVTT/comments/pr4xyp/what_does_roll20_have_that_foundry_doesnt_serious/?sort=old) et [fils voisins](https://libredd.it/r/FoundryVTT/comments/p46hdu/foundry_is_a_mess_and_its_getting_worse/) [IDX, OPI]

**Ce que demandent les partisans du léger**
- Un détenteur de licence Foundry inutilisée dit qu'Owlbear Rodeo couvre 97 % de ses besoins : il ne veut ni règles automatisées ni dés intégrés — [EN World, VTT Mapping](https://www.enworld.org/threads/vtt-mapping.716151/) [IDX, OPI]
- Sur D&D Beyond, Owlbear est conseillé à qui veut simplement cartes, tokens et lumières — [fil](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/58292-arkenforge-vs-dungeonfog-vs-foundryvtt-vs-others?page=2) [IDX, OPI]
- Hacker News (10/2023) : regret qu'il n'existe pas de VTT libre auto-hébergeable sérieux — [commentaire](https://news.ycombinator.com/item?id=37859109). Réponse : sans extensibilité, ces projets s'éteignent — [réponse](https://news.ycombinator.com/item?id=37859221) [IDX, OPI]
- Comparatifs 2026 : Owlbear pour jouer en cinq minutes (gratuit limité à 200 Mo et 2 salles, joueurs sans compte), Foundry pour les campagnes longues avec automatisation — [cuboldgaming](https://cuboldgaming.com/blogs/gaming/roll20-vs-foundry-vtt-vs-owlbear-rodeo-which-virtual-tabletop-is-right-for-your-campaign), [makemythic](https://makemythic.com/blog/best-vtt-for-dnd-2026/) [IDX, COM]

### Inferences
- Cible crédible : le MJ qui veut les murs, la lumière et le brouillard de Foundry avec la mise en route d'Owlbear, sans modules à entretenir.
- Un tunnel intégré ou guidé (lien à partager) répond à une douleur plus fréquente que le prix.
- Priorité à l'expérience joueur : lien sans compte, chargement rapide, fiche lisible sur téléphone.
- Prévoir un point d'extension minimal et stable, plutôt qu'aucun ou qu'un accès total aux entrailles du logiciel.

### Gaps
- Aucune source francophone communautaire exploitable trouvée (Casus NO, La Fondation) : deux recherches n'ont rien donné. RPG.net non trouvé non plus.
- Pas de statistique d'abandon de Foundry : les « départs » sont uniquement anecdotiques.

## 5. Fonctions jugées indispensables, et fonctions jugées superflues ou peu utilisées

### Takeaway
Indispensables : cartes avec murs, lumière et brouillard, dés, accès joueur par simple navigateur, propriété locale des données, et automatisation pour les amateurs de jeux complexes. Aucune étude ne mesure les fonctions « superflues » ; les indices pointent vers l'automatisation poussée, les effets tape-à-l'œil et l'IA.

### Cited Findings
- Attraits cités : automatisation une fois configurée, surtout pour les jeux « crunchy », et préparation de cartes agréable — [EN World, Recommandations](https://www.enworld.org/threads/vtt-recommendations.713608/page-3), [VTT de choix](https://www.enworld.org/threads/whats-your-vtt-of-choice.709369/page-3) [IDX, OPI]
- Attraits cités : achat unique, auto-hébergement, extensibilité — [Hacker News, 03/2023](https://news.ycombinator.com/item?id=35181699) [IDX, OPI] ; contrôle de son contenu, indépendance vis-à-vis d'une entreprise — [sondage EN World](https://www.enworld.org/threads/poll-vtt-users-do-you-prefer-self-hosted-or-cloud-based-vtts.715442/) [IDX, OPI]
- Trop d'automatisation rend les joueurs spectateurs, selon certains ; d'autres y voient de l'énergie libérée pour le jeu de rôle — [D&D Beyond](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/82194-foundry-vtt-is-wowing-me?page=3), [EN World](https://www.enworld.org/threads/two-roads-diverged-in-a-yellow-wood.720876/) [IDX, OPI, attribution au fil exact incertaine]
- Plus le VTT est sophistiqué, plus il ressemble à un jeu vidéo, regrette un utilisateur — [EN World](https://www.enworld.org/threads/whats-your-vtt-of-choice.709369/page-11) [IDX, OPI, attribution au fil exact incertaine]
- Faible appétit mesuré : ambiances sonores dynamiques (72 voix sur 1 724) et effets d'environnement animés (127) en 2023 — [Patreon V12](https://www.patreon.com/foundryvtt/posts/version-12-vote-84671200) [IDX, OFF]. À nuancer : FXMaster est installé chez 29,08 % — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]
- IA / MCP : 8 👎 contre 1 👍 — [#13941](https://github.com/foundryvtt/foundryvtt/issues/13941) [GH]
- Automatisation lourde minoritaire : Midi QOL 20,82 %, DAE 25,57 % — [Year in Review 2026](https://foundryvtt.com/article/year-in-review-2026/) [IDX, OFF]

### Synthèse : force des preuves par attente (évaluation de l'auteur des notes)

| Attente | Force | Fondement |
|---|---|---|
| Mises à jour sans casse, vérification préalable, retour arrière | Forte | #8732 (22), #8064 (21), fils 2021-2023, adoption lente de V14 |
| Dés cliquables / dés 3D | Forte | 42 % / 55 % d'installations, stables sur 3 ans |
| Déclencheurs, pièges, téléporteurs simples | Forte | 1er vote V12 (320), MATT 31,8 % |
| Connexion des joueurs sans configuration réseau | Moyenne à forte | 15,8 % paient un hébergeur, nombreux témoignages et guides |
| Gabarits, terrain et couvert | Moyenne à forte | votes V10 et V12 |
| Brouillard simple ou manuel | Moyenne | 200 voix V12, engagement V15 |
| Jeu mobile / tablette | Moyenne | engagement V15, plusieurs produits tiers, mais peu de votes GitHub |
| Traduction du contenu | Moyenne | 23 + 13 👍 (votants non dédoublonnés), engagement V15 |
| Sauvegarde / export en un clic | Moyenne | 13 👍, depuis livrée |
| Barre d'actions, bandeau d'initiative, recherche rapide | Moyenne | 24,7 %, 20,4 %, 16,9 % |
| Étages / hauteur des murs | Moyenne | 23,6 % / 26,9 %, natif en V14 |
| Import UVTT, import D&D Beyond | Moyenne | 19,1 % / 22,9 % |
| Légèreté pour machines modestes | Moyenne | prérequis officiels, témoignages anciens, peu de votes |
| Fenêtres détachables | Moyenne | vote V14 gagné, PopOut! 21,2 % |
| Fiche joueur simple, assistant de personnage | Faible à moyenne | témoignages 2020-2021 |
| Gratuité / open source | Faible à moyenne | Hacker News, comparatifs ; prix rarement cité comme motif principal |
| Accessibilité | Faible en votes, réelle | 75 tickets a11y |

### Inferences
- Ne pas viser l'automatisation complète avant une version tardive : elle concerne 20 à 26 % des installations et porte l'essentiel du coût d'entretien.
- Effets visuels et météo : optionnels et désactivables.

### Gaps
- Aucune mesure publique d'usage réel par fonction (activation, temps d'utilisation).
- Aucune source ne désigne explicitement une fonction native comme « jamais utilisée » (cartes à jouer, visioconférence, etc.) : ne pas l'affirmer.
