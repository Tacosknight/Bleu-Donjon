# Changelog - Bleu Donjon

Toutes les modifications notables apportées à Bleu Donjon sont consignées dans ce document. Le projet s'appelait Foundry Lite jusqu'à la v1.8.

---

## [v2.37.0] - 2027-01-01

### Ajouté
- « Donjon au hasard », dans « Assembler un lieu » : un thème parmi sept, une taille (5, 8 ou 12 salles) et une difficulté, puis « Tirer un donjon ». Le plan arrive sur le plateau, où tout se change avant de créer la scène.
- Le donjon a une entrée, un trajet, des détours et parfois une boucle. Sa salle finale contient une rencontre élevée pour votre groupe et le meilleur coffre du lieu.
- Des portes fermées s'ouvrent par un levier, toujours placé dans une salle que l'on atteint avant. Cette option se décoche, comme les pièges.
- « Ajouter un coffre » et « Ajouter un levier » complètent toute salle du catalogue sans énigme.
- « Pièges cachés », dans les réglages d'une salle posée : une fosse, des mâchoires ou des fléchettes dans un passage. Vous seul les voyez, jusqu'à ce qu'un héros les repère ou marche dessus.

### Corrigé
- « Déplacer » ne marchait pas dans un plan qui contient une de vos salles dessinées. Les salles s'y déplacent maintenant comme ailleurs.
- L'alerte « accessible que par une porte verrouillée » ne s'affiche plus quand un levier ou une énigme à portée ouvre cette porte.

### Compatibilité
- Les dégâts des pièges ne suivent pas le niveau du groupe ; ils se changent sur la carte.
- Vos salles dessinées, les salles à énigme et les extérieurs n'entrent pas dans le tirage. Vous pouvez les poser ensuite.
- Les lieux déjà créés ne changent pas.

---

## [v2.36.0] - 2026-12-31

### Ajouté
- Marchands : « Marchands », dans le menu des pions et dans « Diriger ». Vous choisissez un nom et un type (bazar, armes et armures, alchimiste, temple, outils et métiers, objets magiques) ; un stock d'objets 5E est tiré avec ses prix, et tout se change avant de poser le pion. Vos propres objets s'y ajoutent.
- « Boutique », dans l'éditeur du pion et la fiche de « Diriger », transforme un PNJ déjà posé en marchand.
- Une boutique s'ouvre aux héros proches du pion, marqué d'une pièce, ou à toute la table par le panneau « Boutiques ouvertes », sans distance.
- Un achat est immédiat : les pièces quittent le sac du héros et l'objet y entre. Le reste est rendu en or, argent et cuivre.
- Une vente passe par « Demandes » : vous acceptez, changez le prix ou refusez. L'objet vendu est remis en vente.
- « Donner des pièces », dans l'inventaire d'un héros, en passe à un autre. Achats, ventes et dons s'annulent avec Ctrl + Z.

### Compatibilité
- Chaque héros a son or : ce sont les « Pièces d'or », « d'argent » et « de cuivre » de son sac. Il n'y a pas de bourse commune.
- Un marchand paie la moitié du prix au départ ; ce taux se change. Il ne connaît pas le prix de vos propres objets : vous l'écrivez en acceptant.
- Les prix des objets magiques sont proposés d'après leur rareté. Ceux des autres objets viennent du SRD.
- En combat, les boutiques attendent.

---

## [v2.35.0] - 2026-12-30

### Ajouté
- Fin du combat : le panneau « Expérience à valider » additionne les PX des monstres vaincus, aussi sur le téléphone du MJ. « Partager » les donne à parts égales, « Changer » corrige le total, les vaincus et les héros, « Refuser » ne donne rien. Les joueurs n'en savent rien avant votre accord.
- Un héros qui a assez de PX apparaît dans ce panneau. Votre accord monte son niveau, ses PV maximum (moyenne de son dé de vie, modifiable), ses dés de vie et ses emplacements de sorts. La table voit son nouveau niveau.
- « Repos », à côté de « Lancer l'initiative » et dans « Diriger » : au repos court, vous choisissez combien de dés de vie chaque héros dépense. Au repos long, PV, énergie, dés de vie et emplacements reviennent au maximum pour les héros cochés, et sur demande les attaques à usage limité des monstres.
- La même fenêtre donne des PX sans combat, pour une quête, ou un niveau sans PX.
- La fiche « 5E minimal » a un champ « Expérience (PX) ». Un partage, un niveau ou un repos s'annule avec Ctrl + Z.

### Corrigé
- « Peupler tout le lieu » pouvait ne rien ajouter dans un lieu de trois ou quatre salles, une fois sur neuf environ. Il peuple maintenant toujours une salle vide au moins, et laisse l'entrée vide quand le reste est déjà réglé.

### Compatibilité
- Le compte se coupe dans les réglages de la campagne : « Compter les PX des monstres vaincus ». Il est actif au départ, et ne s'affiche que si un héros a une fiche avec niveau et PX.
- Un héros déjà avancé part du seuil de son niveau : un niveau 5 sans PX en compte 6 500.
- Vos copies de la fiche « 5E minimal » n'ont pas encore ce champ : ajoutez un nombre nommé « PX ».
- Vos PNJ et vos boss comptent 0 PX, sauf si leur fiche a un facteur de puissance avec ses PX. Écrivez alors le total.
- Les capacités de classe s'écrivent toujours à la main. Les compteurs que vous avez créés ne changent pas au repos.

---

## [v2.34.0] - 2026-12-30

### Ajouté
- Un monstre vaincu peut laisser un butin. Dès qu'il tombe, le panneau « Butin à valider » vous le propose, aussi sur le téléphone du MJ : « Laisser », « Changer » ou « Refuser », ou « Tout laisser » d'un coup. Les joueurs n'en savent rien avant votre accord.
- Le tirage suit la nature de la créature 5E. Un être équipé (bandit, gobelin, ogre) laisse des pièces, une partie de son matériel, parfois un autre objet. Un mort-vivant laisse parfois quelques pièces. Une bête, une vase ou une plante ne laisse rien.
- Un joueur fouille le pion marqué d'un sac : clic, doigt, ou « Fouiller » dans la liste des pions au clavier. Son héros doit être assez proche, et chaque objet part une seule fois.
- « Butin », dans l'éditeur du pion et la fiche de « Diriger », prépare d'avance ce que laissera un monstre, vos PNJ et vos boss compris, ou décide qu'il ne laisse rien.
- Un pion retiré de la carte laisse un sac à sa place, avec ce qui reste à prendre, sauf s'il était caché aux joueurs.

### Compatibilité
- Le tirage se coupe dans les réglages de la campagne : « Proposer un butin quand un monstre est vaincu ». Il est actif au départ, aussi dans vos campagnes existantes.
- Les monstres déjà à terre avant la mise à jour ne proposent rien ; « Butin » leur en ajoute un.
- Les proportions sont celles de Bleu Donjon, car le SRD n'a pas de table de trésor.

---

## [v2.33.0] - 2026-12-29

### Ajouté
- « Assembler un lieu » peuple ses salles. Choisissez Faible, Modérée ou Élevée : des créatures 5E adaptées au décor et au niveau du groupe sont tirées. Vous changez leur nombre, en ajoutez par leur nom, ou en tirez d'autres.
- « Peupler tout le lieu » remplit d'un coup les salles vides et les coffres vides. Environ une salle sur trois reste sans monstre, l'entrée aussi. Ce que vous avez réglé ne change pas.
- Une salle est visible dès qu'un héros voit ses monstres, ou en « Embuscade » : cachée jusqu'à votre geste. Clic droit ou appui long sur un monstre : « Révéler la salle » et « Combat avec la salle », aussi sur le téléphone du MJ.
- Les coffres contiennent des pièces d'or et des objets, tirés au hasard ou choisis par vous. À l'ouverture, un joueur prend une ligne ou tout ; chaque objet part une seule fois, dans le sac du héros proche.

### Modifié
- « Lancer l'initiative » ne prend, parmi les monstres d'un lieu peuplé, que les salles vues par un héros. Les autres entrent au combat quand on les découvre, au plus tard à la manche suivante. Les créatures posées à la main entrent comme avant.

### Compatibilité
- Les lieux déjà créés ne changent pas. Un coffre qui n'a qu'un texte marche comme avant.
- Un joueur ne reçoit ni une embuscade, ni le contenu d'un coffre fermé.
- Créatures et objets viennent du SRD 5.2.1. La difficulté suit ses budgets ; les proportions du butin sont celles de Bleu Donjon, car le SRD n'a pas de table de trésor.

---

## [v2.32.0] - 2026-12-29

### Ajouté
- Quatre salles de « Assembler un lieu » ont une énigme prête à jouer : dalles à toucher dans l'ordre, balance à équilibrer, statues à tourner, rayon de lumière à mener d'un miroir à l'autre jusqu'au cristal.
- Une fois résolue, l'énigme ouvre la porte choisie au plateau. Sur la carte, elle peut aussi envoyer un message ou révéler un pion, un piège, une zone ou une page du journal.
- La solution est tirée au hasard et toujours réalisable. Vous seul la voyez. Clic droit ou appui long sur une pièce : changer la solution, en tirer une autre, résoudre, remettre au départ.
- Les socles gravés portent les indices. Un héros les lit de près. Vous pouvez les réécrire ou les retirer.
- Un joueur demande votre accord une fois par énigme, puis y touche librement. Vous pouvez la laisser libre, ou la garder pour vous.
- Quatre meubles de plus dans « Dessiner une salle », soit 72 : dalle gravée, miroir pivotant, source de lumière, cristal récepteur. Vos salles forment aussi des énigmes.

### Compatibilité
- Le Labyrinthe de miroirs a un nouveau dessin. Les 65 autres salles gardent la même image et les mêmes murs. Les lieux déjà créés ne changent pas.
- Un joueur ne reçoit jamais la solution, ni un indice qu'aucun de ses héros ne lit de près.
- Statues et socles des autres salles du catalogue, engrenages et contrepoids restent du décor.

---

## [v2.31.0] - 2026-12-29

### Ajouté
- Dans « Assembler un lieu », les coffres, vannes, trappes et le portail fonctionnent dès la création du lieu. La salle choisie liste ses mécanismes, numérotés sur le plateau.
- Coffre : montre son contenu à l'ouverture, avec une serrure à crocheter si vous voulez. Vanne et levier : ouvrent ou ferment une porte. Trappe : emmène le héros. Portail : emmène le héros, ou toute la table vers une autre scène.
- Chaque mécanisme a son réglage : un joueur avec votre accord (au départ), un joueur librement, ou vous seul. La demande arrive dans « Demandes ».
- « Mécanisme », dans la fiche d'un objet : tout objet posé sur la carte peut en devenir un, même sur une carte importée. Il peut aussi envoyer un message, ou révéler un pion, un piège, une zone ou une page du journal.
- Un meuble de plus dans « Dessiner une salle », soit 68 : le levier.

### Compatibilité
- Les 66 salles gardent la même image et les mêmes murs. Les lieux déjà créés ne changent pas.
- Un mécanisme sans cible reste un décor pour les joueurs ; vous voyez « à relier » ou « à remplir ».
- Un joueur ne reçoit jamais la cible, le contenu ou le réglage d'un mécanisme avant l'effet.
- Statues, balances, miroirs et engrenages restent du décor.

---

## [v2.30.1] - 2026-12-29

### Corrigé
- « Jouer par Internet » : Cloudflare publie parfois l'adresse avec plusieurs minutes de retard. La fenêtre annonçait une table ouverte, avec un lien qui ne menait nulle part. Elle dit maintenant que l'adresse n'est pas encore publiée, attend jusqu'à 20 minutes, et ne montre le lien qu'une fois l'adresse publiée.
- Un joueur n'ouvre plus un lien trop tôt, ce qui pouvait empêcher sa box de le trouver ensuite.

### Limite
- Le retard vient de Cloudflare et ne peut pas être supprimé ici.

---

## [v2.30.0] - 2026-12-29

### Ajouté
- Les 26 dernières salles du catalogue dans « Assembler un lieu », soit 66 : observatoire, salle du portail, géode, labyrinthe de miroirs, tribunal, cimetière, quai, jardin d'hiver…
- 18 meubles de plus dans « Dessiner une salle », soit 67 : tente, miroir, cristal, puits, mannequin, cible, tas d'os, télescope, nid, balance, engrenage, stèle, barque, fauteuil, lit à baldaquin, fosse de fouille, dalle de portail et ponton.

### Modifié
- Dans l'éditeur, une barque ou tout autre meuble se pose sur l'eau.

### Compatibilité
- Les 40 premières salles gardent la même image et les mêmes murs. Vos salles et les lieux déjà créés ne changent pas.
- Portail, balance, miroirs et mécanismes sont du décor : le MJ décide de leur effet.

---

## [v2.29.0] - 2026-12-29

### Ajouté
- 28 nouvelles salles dans « Assembler un lieu », soit 40 : armurerie, forge, mausolée, chapelle, mine, auberge, prison, salle du trône… Trois catégories nouvelles : lieux sociaux, prisons et trésors, palais et intérieurs.
- « Dessiner une salle » : murs et sol case par case ou en rectangle, 49 meubles prêts, feux avec leur portée. Partez d'une salle vide ou d'une salle du catalogue.
- L'éditeur prévient sur le dessin : passage coupé, coin inaccessible, passage trop étroit pour un grand pion. Il n'empêche jamais d'enregistrer.
- « Mes salles », en tête du catalogue et dans la bibliothèque : modifier, copier, supprimer, enregistrer dans un fichier, importer.
- Tout se fait à la souris, au doigt ou au clavier, avec « Annuler le geste » et « Rétablir ».

### Compatibilité
- Les 12 premières salles gardent la même image et les mêmes murs. Les lieux déjà créés ne changent pas.
- Un lieu garde une copie de vos salles : modifier ou supprimer une salle ensuite ne l'abîme pas.
- Un joueur ne reçoit que l'image et les murs, jamais le nom de la salle, la note ou le plan.

---

## [v2.28.0] - 2026-12-29

### Ajouté
- Des sorts posés qui agissent : « Effet sur la zone » donne des dégâts, un jet, un état ou un terrain difficile à un sort qui reste sur la carte. Il touche tout le monde, ou les adversaires seulement.
- Il agit en apparaissant, quand on y entre ou le traverse, quand il arrive sur quelqu'un et en fin de tour, une fois par tour. Le dé se lance seul et le MJ règle les PV.
- Six nouveaux modèles, comme Mur de feu, Barrière de lames ou Graisse. Neuf modèles ont déjà leur effet officiel.
- Attaques multiples d'un clic, pour 178 créatures : tout part sur le même héros, puis se règle en une fois. Si le héros tombe, le reste attend une autre cible.
- « Changer la suite » : le MJ choisit les attaques et leur nombre, pour tout monstre.
- Attaques limitées par jour : « Reste 1 sur 2 », comptées et rendues d'un clic. « Nouveau jour » les rend à tous les monstres. Vos propres attaques peuvent aussi avoir une limite.

### Compatibilité
- Les sorts déjà créés ou posés restent des images tant qu'on ne leur donne pas d'effet.
- L'effet ajouté par un joueur passe par les demandes au MJ. Un joueur ne reçoit ni la difficulté ni les dégâts du sort d'un monstre.
- Les boss gardent leur propre panneau : ni attaques multiples, ni limite par jour.

---

## [v2.27.0] - 2026-12-28

### Ajouté
- Demandes au MJ : un objet, un pouvoir, un soin ou une caractéristique qu'un joueur s'ajoute attend l'accord du MJ. Il voit la valeur avant et après, puis accepte ou refuse, une par une ou toutes celles d'un héros.
- Les demandes s'affichent aussi dans « Diriger », sur le téléphone. Le joueur suit les siennes et peut les annuler.
- Fiche neuve : le joueur la remplit librement, puis « Envoyer au MJ ». Acceptée, elle se verrouille. « Rouvrir la fiche » sert aux passages de niveau.
- En combat, un compteur : une action et une action bonus à son tour, une réaction par manche en dehors. Le surplus et les réactions se demandent. Le MJ rend une action d'un clic.
- « Attaques par action », de 1 à 4, réglé par le MJ sur chaque fiche.
- Modèles de fiche : chaque champ se change « Librement », « Avec l'accord du MJ » ou « Jamais, seul le MJ ».
- Deux réglages de campagne pour couper les demandes ou le compteur.

### Corrigé
- Un jet fait à la main ne peut plus passer pour une attaque de la fiche : le panneau des PV indique « Jet libre ».
- Un signal ou un trait de craie temporaire porte toujours le nom de son auteur.
- Un sac contient 200 objets au plus, et 9 999 exemplaires de chacun.

### Compatibilité
- Les deux réglages sont activés, y compris dans les parties existantes. Coupés, tout redevient comme avant.
- Les héros déjà créés et ceux du modèle classique sont verrouillés d'office.
- Dépenser reste libre : perdre des PV, cocher un emplacement, jeter un objet, écrire ses notes.

---

## [v2.26.0] - 2026-12-28

### Ajouté
- Brise-Fer, le minotaure de l'arène : attirez sa charge sur un poteau. Le poteau se brise, le boss est déstabilisé, et le prochain coup lui fait moitié plus de dégâts.
- L'Hydre des Eaux mortes : trois têtes de 12 PV, à part du corps. En couper une retire son attaque. Elle repousse une fois, sauf si un héros voisin neutralise le moignon.
- Un joueur choisit la partie qu'il vise, puis lance ses dés. Le MJ peut la changer dans le panneau des PV.
- L'aperçu de la charge montre où elle s'arrête, contre un mur ou un poteau. Le MJ déplace ensuite le pion.
- Deux arènes prêtes à jouer : « La cour de duel » et « Le bassin en ruine ».
- Onze animations d'attaque, deux changements de phase, le poteau brisé et les têtes coupées, neutralisées ou repoussées, avec leurs sons.
- Le MJ crée un héros, avec le même formulaire que les joueurs, puis le confie à un joueur ou le garde pour plus tard.
- « Mes boss » : 55 animations au choix, au lieu de 44.

### Modifié
- En visant une zone, passer la souris sur un bouton ne change plus la visée.

### Compatibilité
- Rien à migrer. Un combat de boss en cours continue.
- Une copie de Brise-Fer ou de l'Hydre garde les attaques, sans les poteaux ni les têtes.

---

## [v2.25.0] - 2026-12-28

### Ajouté
- Roncevieille, la sorcière du verger noir : elle sème des bourgeons qui éclatent au tour suivant. Un héros voisin en coupe un avec son action, sans jet.
- La Liche du Sablier : ses grandes attaques laissent un écho au sol, qui frappe les mêmes cases au tour suivant. Un héros voisin brise le petit sablier pour l'effacer.
- Un joueur touche l'objet sur la carte, puis « Couper le bourgeon » ou « Briser le sablier ». Le MJ choisit entre faire éclore, différer d'un tour et enlever.
- Deux arènes prêtes à jouer : « Le verger noir » et « La bibliothèque funéraire ».
- Douze animations d'attaque, deux changements de phase et la destruction d'un bourgeon ou d'un sablier, avec leurs sons.
- Bandeau animé : le nom de chaque attaque s'affiche quand elle part, pour un héros, un allié, un monstre ou un boss. Il est plus grand pour une attaque de boss ou une attaque chargée.
- « Mes boss » : zone « Bourgeons à couper », case « Laisse un écho », action légendaire après une destruction. 44 animations au choix, au lieu de 34.

### Modifié
- Le nom d'une attaque chargée reste caché aux joueurs pendant la charge, puis s'affiche quand elle part.

### Compatibilité
- Rien à migrer. Un combat de boss en cours continue.
- Un boss à bourgeons ou à écho, exporté dans un fichier, demande la v2.25 ou une version plus récente.

---

## [v2.24.0] - 2026-12-28

### Ajouté
- Vos propres attaques, pour le MJ : « Créer une attaque » sur la fiche d'attaque d'un monstre, ou « Copier » sur une attaque existante. Nom, animation, zone, dé du héros, dégâts, état, charge et recharge. Huit au plus par monstre, avec l'étiquette « à vous ».
- L'animation se joue dans la fenêtre pendant que vous réglez, sur votre écran seulement. Les dégâts sont proposés selon la force du monstre, avec leur moyenne.
- Vos propres boss : « Combat de boss », « Mes boss ». Une à trois phases, douze attaques au plus, garde, illustration. Partez de zéro ou d'une copie de Brasecime ou du Gardien de Basalte.
- Un boss à vous se pose sur la carte en cours, ou dans une copie d'une des deux arènes. Le modifier ensuite ne change pas un combat en cours.
- 34 animations au choix : les 24 gestes des monstres et les 10 grandes attaques de boss, à la couleur des dégâts.
- Attaques et boss se rangent dans la bibliothèque, commune à vos campagnes, et se partagent dans un fichier.
- Les joueurs ne reçoivent ni la composition d'un boss, ni ses chiffres, ni ses attaques à venir.

### Modifié
- Combat de boss : le dé de chaque héros se lance seul, au-dessus de son pion. Le MJ règle ensuite les PV perdus dans le même panneau que pour les monstres. Les réponses « Raté », « Réussi » et « Épargné » disparaissent.
- README en français et en anglais : nouvelle présentation, avec les 9 500 sorts possibles.

### Compatibilité
- Rien à migrer. Une attaque de boss qui attendait ses réponses au moment de la mise à jour est oubliée ; le combat continue.
- L'équilibre d'un boss à vous n'est pas calculé : seule la moyenne des dégâts s'affiche.

---

## [v2.23.0] - 2026-12-28

### Ajouté
- Attaques des monstres, pour le MJ : au moins trois pour chacune des 330 créatures 5E. Les attaques officielles restent telles quelles ; celles écrites pour Bleu Donjon portent la mention « ajoutée ».
- Pendant un combat, un clic sur le monstre ouvre sa fiche d'attaque : portée, défense, dégâts, effet. Un clic sur l'attaque, un clic sur le héros, et elle part. Le héros le plus proche est proposé d'avance.
- Le dé du héros (Esquive, Perception, Résistance…) se lance seul et se voit au-dessus de son pion. Raté : la partie continue. Touché : le MJ règle les PV perdus dans un petit panneau.
- Vingt-quatre animations, du coup de griffes au souffle, avec leurs sons et la couleur des dégâts.
- Attaques chargées : un « ! » au-dessus du monstre, la zone au sol, puis l'attaque part seule au début de son prochain tour. Hors combat, le MJ la lâche quand il veut.
- Quand un joueur attaque ou lance un sort sur un ennemi, le même panneau s'ouvre chez le MJ : ennemi, CA, dégâts lancés. Un clic sur un autre ennemi corrige la cible.
- Un monstre fait à la main reçoit des attaques selon son corps et sa force, réglables sur sa fiche d'attaque.
- États « Effrayé » et « Paralysé ».
- Les joueurs voient l'animation et le « ! », jamais la fiche, les chiffres du monstre ni le nom d'une attaque en charge.

### Corrigé
- Combat de boss : la CA des héros est de nouveau lue. Le panneau propose d'avance « touché » ou « évité ».

### Compatibilité
- Rien à migrer : une partie d'avant se lit telle quelle.
- L'équilibre des attaques ajoutées n'a pas encore été éprouvé en partie.

---

## [v2.22.0] - 2026-12-28

### Ajouté
- « Assembler un lieu », pour le MJ : douze salles toutes faites à poser sur un plateau, jusqu'à seize à la fois. Vestibule, corps de garde, crypte, bibliothèque, rivière souterraine, marché…
- Deux salles voisines se relient d'elles-mêmes. Chaque côté se règle : fermé, passage libre, porte ou porte verrouillée. Une salle se tourne, se déplace, se retire.
- « Créer la scène » : image, murs, portes et lumières d'un coup, sans déplacer la table. « Ajouter à la scène ouverte » pose les salles sur la carte en cours, et `Ctrl + Z` les retire.
- « Repartir de ce plan » rouvre l'assemblage d'une scène créée ainsi pour en faire une autre.
- Une note du MJ par salle propose une idée de jeu. Les joueurs ne reçoivent ni les notes, ni le plan, ni le nom des salles.
- Obstacles bas : tables, tombes et rivières arrêtent les pions, pas la vue.
- Tout se fait aussi au clavier et au téléphone. [Fiche des salles](docs/SALLES.md) : raccords, règles, ajout d'une salle.

### Corrigé
- Combat de boss : poser vite plusieurs refuges n'en oublie plus aucun.

### Compatibilité
- Rien à migrer : une partie d'avant se lit telle quelle.

---

## [v2.21.0] - 2026-12-28

### Ajouté
- « Combat de boss », pour le MJ : Brasecime, le dragon des remparts, et le Gardien de Basalte. Dix attaques, deux phases, trois difficultés, chiffres modifiables.
- Les grandes attaques s'annoncent un tour avant : les cases dangereuses se hachurent chez les joueurs, les abris restent nets. Au tour suivant, l'outil lance les dés et liste les héros touchés ; le MJ valide.
- Les murs arrêtent le souffle du dragon, des refuges protègent de sa fournaise. La garde du Gardien réduit les coups de face : il faut viser ses flancs.
- « Créer son arène » : une scène prête à jouer par boss, avec murs, refuges et boss posés.
- Une barre de boss pour toute la table, sans chiffres pour les joueurs, sauf si la campagne montre les PV des créatures.
- Une animation et un son par attaque et par changement de phase. Animations coupées : contour, symbole et nom.
- Tout se fait aussi au clavier et depuis « Diriger » au téléphone. `Ctrl + Z` annule une annonce, une attaque ou un changement de phase.
- [Fiche du système](docs/BOSS.md) : règles, attaques et ce que voit chacun.

### Compatibilité
- Rien à migrer : une partie d'avant se lit telle quelle.
- Les chiffres des boss n'ont pas encore été éprouvés en partie.

---

## [v2.20.0] - 2026-12-28

### Ajouté
- Concentration : « Demande de la concentration », dans le compositeur, pour un sort qui reste sur la carte. Cinq sorts connus la demandent déjà, dont Toile d'araignée et Rayon de lune.
- Un lanceur ne tient qu'un sort à la fois : le nouveau remplace l'ancien, et la visée l'annonce.
- Un lanceur blessé doit un jet. Le MJ et lui voient le DD (la moitié des dégâts, de 10 à 30), la table lance le dé, puis l'un des deux répond « Maintenir » ou « Rompre ».
- À 0 PV, endormi, ou si son pion quitte la carte, son sort s'efface. `Ctrl + Z` rend les PV et le sort ensemble.
- Une marque sur le pion montre qui se concentre. Un PNJ à la fiche réservée ou une créature déguisée ne se trahissent pas.

### Corrigé
- Une porte qui s'ouvre ne se montre plus un instant ouverte avant son animation.

### Compatibilité
- Rien à migrer : les sorts déjà composés ne demandent pas de concentration. Cochez la case pour l'ajouter.

---

## [v2.19.0] - 2026-12-28

### Ajouté
- « Déplacer », pour le MJ, dans la fenêtre d'un sort posé : on choisit sa nouvelle place à la souris, au doigt ou au clavier. La distance s'affiche. Ses manches restantes ne changent pas.
- Un mur ou un carré pivote aussi, par pas de 15°, avec « Orientation » ou les touches Q et E.
- Le sort glisse vers sa place sur chaque écran qui la voit. Animations coupées, il change de place aussitôt. `Ctrl + Z` le ramène.

### Compatibilité
- Rien à migrer : une partie d'avant se lit telle quelle.

---

## [v2.18.0] - 2026-12-28

### Ajouté
- Métamorphose : le MJ donne à un pion le nom, l'image, la taille et les PV d'une créature 5E, d'un PNJ du recueil ou d'une forme écrite à la main. « Reprendre sa forme » remet tout en place.
- Les dégâts touchent d'abord les PV de la forme ; à 0, elle prend fin et le surplus passe aux vrais PV. Pièges, zones et actions de groupe compris.
- Formes permises : le MJ les range sur la fiche d'un héros, et son joueur les prend et les quitte seul.
- « Cacher sa vraie identité » déguise une créature : les joueurs ne reçoivent que la forme.
- La transformation se voit et s'entend. Animations coupées, elle est immédiate.

### Compatibilité
- Rien à migrer : une partie d'avant se lit telle quelle.

---

## [v2.17.0] - 2026-12-28

### Ajouté
- Accueil : « Essayer les sorts » ouvre un bac à sable, sans table ni inscription. On compose ses sorts, on déplace son pion et on les lance sur un ennemi immobile, à la souris, au doigt ou au clavier.
- Trois sorts y attendent. Les vôtres restent dans ce navigateur et s'exportent vers la fiche d'un héros.
- « Manche suivante » et « Effacer les sorts » montrent la fin des sorts qui durent.

### Corrigé
- En anglais, le bouton d'un sort disait « Roll » ; il dit « Cast ».

### Compatibilité
- Rien à migrer : aucun changement du serveur ni des parties enregistrées.

---

## [v2.16.0] - 2026-12-28

### Ajouté
- Coups : des PV perdus montrent un balayage, un contact et un léger recul du pion, avec un son bref. Un coup d'au moins 40 % des PV est plus lourd, si les barres de PV sont montrées.
- Soin, état gagné ou perdu, chute à 0 PV : un signe différent pour chacun.
- Déplacement : le pion glisse vers sa place confirmée. Porte : le battant tourne, avec un bruit de bois si elle est en vue.
- Accents brefs : pion choisi, tour, manche, début et fin de combat, total des dés, 20 et 1 naturels, objet reçu, message, piège déclenché, pion ou objet qui apparaît.
- Réglages de chaque appareil : « Intensité des effets », « Secousse de la carte » (à 0 au départ), « Sans éclats de lumière » et, pour le son, « Sorts, coups et portes ».

### Modifié
- Sorts : préparation, départ, accélération et contact sont mieux marqués. Trois intensités selon l'effet final. Chaque sort garde sa durée.
- Les bruits des sorts suivent le départ, le contact et la fin ; plusieurs sons rapprochés baissent d'eux-mêmes.
- Deux éclats de lumière par seconde au plus, tous effets confondus.
- Un signal sur la carte : une onde brève, puis un repère fixe.
- Dés 3D : ils se posent en 3,5 secondes au plus. Un lancer de nombreux dés pouvait en prendre six, et le résultat attendait.

### Compatibilité
- Rien à migrer : aucun changement du serveur ni des parties enregistrées. Les sorts posés et les images fixes sont identiques à la v2.15.0.

---

## [v2.15.0] - 2026-12-28

### Ajouté
- Cinq formes de sort : Pluie, Vortex, Croissant, Lien, Nuage.
- Sept matières : Tentacules, Insectes, Cristal, Sable, Brume, Musique, Métal. Six effets finaux : Congélation, Pétrification, Sommeil, Éblouissement, Corruption, Tranchage. Soit 9 500 combinaisons.
- Sorts qui durent : le réglage « Reste sur la carte » laisse un sort en place de 1 à 20 manches. Douze formes le permettent ; Aura, Gardiens et Sur soi suivent le pion.
- « Sorts sur la carte » : le MJ et le joueur qui a lancé le sort peuvent le retirer. Le MJ peut aussi diminuer les manches restantes et la taille.
- La fin d'une manche en retire une ; la fin du combat efface tous les sorts posés.
- Annuler (MJ) rend un sort posé, retiré ou diminué.

### Modifié
- Compositeur : deux familles de plus, « Minéral » et « Altération ».
- Six modèles restent sur la carte : Bouclier, Rayon de lune, Arme spirituelle, Globe d'invulnérabilité, Esprits gardiens et Toile d'araignée.

### Compatibilité
- Rien à migrer : les sorts déjà composés restent brefs, avec la même image.

---

## [v2.14.0] - 2026-12-28

### Ajouté
- Sept formes de sort : Volée, Dôme, Colonne du ciel, Arme spectrale, Carré, Gardiens, Chaîne.
- Cinq matières : Force, Tonnerre, Esprit, Spectre, Toile. Cinq effets finaux : Bénédiction, Rupture, Cible marquée, Aspiration, Cendres.
- « Partir d'un sort connu » : vingt modèles tirés du SRD 5.2.1 remplissent les réglages, tous modifiables.
- Chaîne : jusqu'à quatre cibles, au doigt, à la souris ou au clavier. Gardiens : ils suivent le pion.

### Modifié
- Compositeur de sorts : choix rangés par famille, repliés sur téléphone.

### Corrigé
- Une aura lancée par un pion caché ne s'affiche plus chez les joueurs : elle montrait sa place.

### Compatibilité
- Rien à migrer : les sorts déjà composés ou exportés gardent leur image.

---

## [v2.13.0] - 2026-12-28

### Ajouté
- Cinq matières de dés : Os gravé, Verre étoilé, Métal de forge, Bois et mousse, Nacre. Chacune a son effet et son bruit.
- Cinq plateaux de lancer : Feutre de taverne, Dalle de runes, Carte ancienne, Pont de bateau, Autel nocturne. « Aucun » garde le cercle de runes.
- « Mes dés » : dé et plateau se choisissent séparément, avec un aperçu animé. Toute la table voit les choix de la personne qui lance.

### Modifié
- Un jet privé ou caché est neutre pour ceux qui le voient : dés de pierre, sans plateau, sans effet, sans son ni vibration. Le serveur l'impose.
- Dé « Glace » : le fond des chiffres est plus sombre, pour mieux les lire.
- Appareil lent : après la finesse, le nombre de poussières baisse aussi.

### Compatibilité
- Rien à migrer : les réglages « Mes dés » sont conservés. Images et sons sont calculés, sans fichier ajouté.

---

## [v2.12.1] - 2026-12-28

Corrections après un essai complet sur un ordinateur et un vrai téléphone.

### Corrigé
- Téléphone couché : le champ de message n'est plus coupé, et reste visible quand le clavier est ouvert.
- Un piège déclenché ou révélé affiche son nom chez les joueurs, au lieu de « undefined ». Sa difficulté reste au MJ.
- Le code personnel de l'accueil reste affiché après un changement de langue ou un rechargement, jusqu'à « C'est noté ».
- Téléphone du MJ retiré : l'ordinateur signale que plus aucun appareil ne montre les secrets. Ils restent masqués tant que le MJ ne les réaffiche pas.
- Le navigateur d'un joueur ne reçoit plus de message vide quand le MJ pose un piège, une zone ou un pion caché.
- Des créatures posées l'une après l'autre au même endroit se rangent côte à côte.
- Une porte s'ouvre d'un clic en son centre, même avec un pion collé à elle.
- Accord fautif à la pose d'une zone de danger.

### Modifié
- La nuit, la carte du MJ s'assombrit un peu là où rien n'éclaire. Tout y reste lisible.

### Ajouté
- `docs/PLAN-DE-TEST.md` : un plan d'essai à confier à une IA, avec un contre-essai court pour cette version.

### Compatibilité
- Rien à migrer.

---

## [v2.12.0] - 2026-12-28

Deux nouvelles parties d'exemple, prêtes à jouer.

### Ajouté
- « La Cloche du gué » : une enquête dans une auberge. Quatre indices à trouver, trois suspects, un tableau d'enquête déjà commencé et presque pas de combat.
- « Le Phare des brumes » : une île puis l'intérieur du phare, en deux scènes. Embuscades, escaliers, passage d'une scène à l'autre et une harpie.
- Chaque partie a son scénario, ses tables aléatoires et son guide en quatre étapes, en français ou en anglais.
- Sur l'accueil, elles sont sous « Autres parties d'exemple ». « Essayer une partie d'exemple » lance toujours « Le Donjon bleu ».

### Interne
- `scripts/draw-example-maps.js` dessine les cartes et calcule leurs murs depuis le même plan.

### Compatibilité
- Rien à migrer. Les parties d'exemple déjà créées gardent leur guide.

---

## [v2.11.0] - 2026-12-28

La fiche 5E calcule la classe d'armure, tient les emplacements de sorts et lance les sorts à un niveau supérieur.

### Ajouté
- « Armures et protections » : une armure ou un bouclier du contenu 5E arrive sur la fiche, déjà porté si la place est libre. La classe d'armure suit ce qui est porté et la Dextérité.
- Les objets magiques au bonus précis (anneau de protection, bracelets de défense, bouclier animé…) arrivent aussi. On les coche une fois liés.
- « Emplacements de sorts » : choisissez le type de lanceur, les emplacements suivent le niveau. Un bouton les récupère tous.
- Sous chaque sort, « Lancer au niveau » : les dés de dégâts ou de soins augmentent comme le dit le texte. « Dépenser l'emplacement » décompte celui choisi.
- Les sorts mineurs gagnent leurs dés aux niveaux 5, 11 et 17.

### Compatibilité
- Rien à migrer : les fiches 5E existantes reçoivent ces champs. Leur classe d'armure écrite à la main reste tant qu'aucune protection n'est portée.
- Un sort déjà sur une fiche se met à jour en l'ajoutant de nouveau. Un sort mineur est à retirer d'abord.
- Un modèle copié du « 5E minimal » avant cette version n'a pas ces champs : copiez-le de nouveau pour en profiter.

### Limites
- Une valeur de classe d'armure écrite à la main est remplacée au prochain changement de protection ou de Dextérité, si une protection est portée.
- Les capacités de classe (défense sans armure) et l'incantation de plusieurs classes se règlent à la main.
- Les sorts qui gagnent un projectile, un rayon ou une cible (projectile magique, rayon ardent) gardent leur jet : lancez-le une fois de plus. Pour le couteau de glace, ajoutez vous-même les dés de froid.
- Armure +1, +2 ou +3 : la ligne arrive avec le bonus de +1 (soit 3 pour un bouclier). Corrigez la valeur pour un +2 ou un +3. Les bonus des armes magiques restent à ajouter au jet.

---

## [v2.10.0] - 2026-12-28

Jouer par Internet en un clic : les joueurs ouvrent un lien, sans rien installer ni régler.

### Ajouté
- « Jouer par Internet », dans le menu Campagne et dans la fenêtre d'invitation. Bleu Donjon ouvre une adresse publique temporaire par le relais gratuit de Cloudflare, sans compte.
- La première fois, le programme officiel du relais (`cloudflared`) est téléchargé, puis comparé à l'empreinte publiée avec lui. S'il diffère, rien n'est installé ni lancé.
- Les invitations proposent d'abord l'adresse Internet quand elle est ouverte.
- « Copier son lien » : un joueur retrouve sa place et son héros à la nouvelle adresse. Le lien sert une fois, 24 heures au plus.
- Par Internet, la page part en une dizaine de fichiers au lieu de plus de 80 : un groupe entier peut l'ouvrir en même temps sans dépasser la limite du relais. `GROUP_FILES=true` fait de même derrière votre propre relais.
- L'accès se coupe d'un clic, et s'arrête avec Bleu Donjon.
- Tutoriel « Créer et rejoindre une partie » : même Wi-Fi, à distance sans relais public, ou en un clic.

### Sécurité
- Seul un MJ, depuis l'ordinateur où tourne Bleu Donjon, ouvre ou coupe l'accès.
- Par Internet, il faut une invitation pour entrer, et seul un MJ de ce serveur peut créer une campagne.
- Les essais de connexion sont comptés par visiteur, et le cookie ne circule qu'en HTTPS.
- Un lien personnel est refusé pour un MJ, et pour une personne qui joue aussi chez un autre MJ du même serveur.

### Compatibilité
- Rien à migrer. `INTERNET_PLAY=false` retire la fonction.

### Limites
- Cloudflare destine ce service gratuit aux essais et n'en garantit pas la disponibilité.
- L'adresse change à chaque ouverture : il faut renvoyer un lien à chacun.
- Toute la partie passe par Cloudflare, qui déchiffre le trafic pour le relayer.
- Un réseau qui bloque le port 7844 en sortie empêche l'ouverture.

## [v2.9.0] - 2026-12-27

Préparation de rencontre : choisir des créatures, estimer la difficulté, tout poser d'un coup. Et des sorts et des tables aléatoires à partager.

### Ajouté
- « Préparer une rencontre », dans le menu Campagne et dans « Diriger » sur téléphone. On compose un groupe parmi les 330 créatures du SRD.
- Difficulté estimée en direct avec le budget de PX du SRD 5.2.1 : faible, modérée, élevée, ou au-delà. Le niveau de chaque héros vient de sa fiche quand elle en a un, et se corrige.
- Conseils quand une créature dépasse le niveau du groupe, quand elles sont trop nombreuses ou trop variées.
- « Poser sur la carte » : les pions arrivent serrés autour du centre de la vue, sans se chevaucher ni passer derrière un mur, cachés aux joueurs si on le souhaite. Une seule annulation retire tout.
- Une rencontre se garde dans la bibliothèque et ressert dans toutes les campagnes.
- « Ajouter à une rencontre » depuis la page d'une créature, dans « Contenu 5E ».
- Partager un sort : « Exporter » l'enregistre dans un petit fichier, avec son image. « Importer un sort » l'ajoute à une fiche, sur ordinateur ou téléphone.
- Partager une table aléatoire : le fichier emporte aussi les tables qu'elle cite. À l'import, rien n'est remplacé : une table identique ressert, un nom déjà pris devient « Butin (2) ».

### Corrigé
- Interface anglaise : les erreurs d'une table en cours d'écriture s'affichaient en français.

### Compatibilité
- Rien à migrer. Une version plus ancienne ne sait pas importer une bibliothèque qui contient une rencontre préparée.

### Limites
- Créatures du SRD seulement : un PNJ écrit à la main se pose toujours depuis les PNJ de la campagne.
- Le bruitage d'un sort ne part pas dans le fichier : il appartient à la campagne.
- La difficulté est une estimation : elle ignore le terrain, l'équipement et l'état des héros.

---

## [v2.8.0] - 2026-12-27

Fiches 5E reliées au SRD : un sort ou une arme arrive sur la fiche avec ses jets prêts à lancer.

### Ajouté
- Volet « Sorts et objets 5E » dans la fiche d'un héros. On glisse une ligne sur la fiche à la souris ; au doigt et au clavier, le bouton + fait la même chose.
- Une arme ajoute ses lignes « toucher » et « dégâts », avec une ligne à deux mains si elle est polyvalente. Elle va aussi dans le sac.
- Un sort qui demande une attaque ajoute sa ligne « toucher » ; ses dégâts ou ses soins comptent le modificateur d'incantation quand le texte le dit.
- Potions de guérison, acide et objets semblables ajoutent leur jet.
- Ces jets citent les champs de la fiche : ils suivent le niveau et les caractéristiques du héros.
- Si le DD des sorts est encore à 0, la fiche propose de le remplir à partir de la caractéristique d'incantation.

### Modifié
- `app.js` (5 955 lignes) est découpé en quinze fichiers, un par sujet. Rien ne change à l'écran.
- Le navigateur ne se connecte au serveur qu'une fois tous ses scripts chargés.

### Corrigé
- La règle et les gabarits de sort s'affichent enfin en direct chez les autres participants et sur l'écran de table. Chacun ne les voit que s'il en voit les deux bouts : une mesure du MJ ne révèle pas une zone cachée.
- Un onglet actif reste lisible sous la souris.

### Compatibilité
- Rien à migrer. Les sorts déjà sur une fiche gardent leur ligne : retirez-la et ajoutez-la de nouveau pour avoir ses nouveaux jets.

### Limites
- Réservé aux fiches « 5E minimal » et aux modèles qui en sont copiés. Avec un autre modèle, tout va dans le sac, sans jet.
- Finesse : la Force ou la Dextérité est choisie à l'ajout, selon la meilleure des deux.
- La classe d'armure, les emplacements de sorts, les dégâts aux niveaux supérieurs et le bonus des armes magiques « +1, +2 ou +3 » restent à saisir.

---

## [v2.7.0] - 2026-12-27

Démarrage facile : un double-clic, puis un donjon déjà prêt.

### Ajouté
- Lanceur sans installation préalable. Si Node.js manque ou est trop ancien, `start.bat`, `start.command` (macOS) et `start.sh` en téléchargent une copie dans le dossier du projet, vérifiée par son empreinte. Le reste de l'ordinateur n'est pas touché.
- « Essayer une partie d'exemple », sur l'accueil : le donjon du plan bleu, avec murs, portes, serrures, piège, sept pions, scénario, rumeur pour les joueurs et deux tables aléatoires. En français ou en anglais.
- Guide du MJ en six étapes, posé sur la carte : déplacer un pion, ouvrir une porte, lancer un dé, lancer un combat, tirer un butin, inviter. Une étape se coche quand le geste est fait. Fermé, il se retrouve dans le menu Campagne.

### Modifié
- Le navigateur s'ouvre quand la table répond, et non avant.
- Un second lancement rouvre la page au lieu d'échouer. Si le port 3000 sert à un autre programme, le lanceur prend le suivant.
- Fermer la fenêtre du serveur enregistre la partie.
- Le lanceur n'installe plus les outils de test.

### Corrigé
- Interface anglaise : la forme de sort « Rayon » s'affiche « Ray », et non « Radius ».

### Compatibilité
- Rien à migrer. `npm start` et Docker fonctionnent comme avant.

### Limites
- Le premier lancement a besoin d'internet.
- Les lanceurs ne sont pas signés : Windows et macOS peuvent afficher un avertissement la première fois.

---

## [v2.6.0] - 2026-12-27

Contenu 5E prêt à jouer, en français et en anglais.

### Ajouté
- Fenêtre « Contenu 5E » (menu Campagne, ou « Diriger » sur téléphone) : 330 créatures, 339 sorts et 414 pièces d'équipement et objets magiques du SRD 5.2.1. Recherche par nom français ou anglais, filtres par puissance, type, niveau, classe, catégorie et rareté.
- « Poser sur la carte » : de 1 à 20 pions à la bonne taille, avec points de vie, initiative et fiche remplie. La créature entre aussi dans les PNJ de la campagne, une seule fois.
- Modèle de fiche « Créature 5E » : attaques, dégâts, sauvegardes et compétences se lancent en un appui. Il sert aussi à créer ses propres créatures.
- Les joueurs consultent sorts et objets depuis l'onglet Équipe et les ajoutent à leur héros. Un sort va dans la liste « Sorts » d'une fiche 5E, sinon dans le sac.
- Pose, ajout et don s'annulent avec `Ctrl + Z`.

### Modifié
- Sur une fiche, un texte long s'agrandit avec son contenu, si le navigateur le permet.

### Compatibilité
- Rien à migrer. Une version plus ancienne affiche une créature 5E avec la fiche « Générique ».

### Limites
- Aucune règle n'est appliquée d'office : la fiche lance les dés, la table décide.
- Pas d'illustrations : les pions portent un pictogramme, à remplacer par vos images.
- Le SRD ne contient qu'une partie des créatures et des sorts publiés.

### Licence
- Le contenu du SRD 5.2.1 est sous CC BY 4.0. Texte d'attribution : `src/data/srd/LICENCE.md`, et bas de la fenêtre « Contenu 5E ».

## [v2.5.0] - 2026-12-27

Interface en anglais, au choix de chaque appareil.

### Ajouté
- Toute l'interface en anglais : accueil, carte, fiches, menus, messages d'erreur et annonces du jeu dans le journal.
- Langue de départ : celle du navigateur (français, sinon anglais). Pour la changer : lien « English » ou « Français » de l'accueil, ou Affichage (« Aa »), « Langue ».
- Une même table peut mélanger les deux langues : chaque appareil traduit pour lui-même.
- `npm test` signale un texte ajouté sans traduction.

### Compatibilité
- Rien à migrer. Un navigateur réglé dans une autre langue que le français s'ouvre maintenant en anglais.
- Les noms de race et de classe s'écrivent aussi en anglais sur une fiche classique (« Rogue » vaut « Voleur »).

### Limites
- Ce que la table écrit (messages, noms, notes, pages) n'est jamais traduit. Un nom créé depuis l'interface anglaise, comme celui d'un piège ou d'un jet, reste en anglais pour tous.
- Un nom identique à un nom fourni par le jeu, comme « Passage Secret », s'affiche traduit en anglais.
- Les distances restent en mètres, sauf unité changée dans la grille de la scène.

## [v2.4.0] - 2026-12-27

Tables aléatoires, machine à sous et sélection de plusieurs pions.

### Ajouté
- Tables aléatoires dans la bibliothèque : une ligne par résultat, chances égales ou plages (« 1-3 : rien »), jusqu'à 300 lignes. Une erreur indique la ligne à corriger.
- Une ligne peut lancer des dés (« 2d6 pièces d'or ») et tirer dans une autre table (« [Butin] »).
- Tirage secret du MJ, sur PC ou téléphone, puis « Montrer à la table » : une machine à sous s'anime chez tous les participants et sur l'écran de table, et imprime le résultat sur un ticket.
- Sélection de plusieurs pions par le MJ : cadre à la souris, appuis au doigt ou liste à cocher. Déplacer, blesser, soigner, ajouter ou retirer un état, cacher, montrer, supprimer.
- Copier et coller un groupe de pions, y compris dans une autre scène. Chaque action de groupe s'annule en une fois.
- Raccourcis du MJ : `Shift + S`, `Shift + glisser`, `Ctrl + C`, `Ctrl + V`, `Suppr`.

### Compatibilité
- Rien à migrer. Une archive qui contient des tables demande la v2.4 ou plus récente.

### Confidentialité
- Un joueur ne reçoit rien d'un tirage tant que le MJ ne le montre pas. La machine à sous n'affiche que des nombres et des symboles, jamais les autres résultats. Le nom de la table peut rester caché.
- Si le MJ garde ses secrets sur son téléphone, l'ordinateur ne reçoit pas le résultat secret.

### Limites
- Les 20 derniers tirages restent en mémoire et s'effacent au redémarrage du serveur ; ceux qui ont été montrés restent dans le journal.
- Le pion d'un héros ne se copie pas.

## [v2.3.0] - 2026-12-27

Sorts composables et crochetage.

### Ajouté
- Sorts en briques sur la fiche d'un héros ou d'un PNJ : 8 formes, 12 matières, 7 effets finaux, couleur, taille, durée, image et son du MJ. Aperçu animé pendant la composition.
- Lancer un sort au doigt, à la souris ou au clavier ; toute la table et l'écran de table voient le même effet.
- Pions vivants : réaction aux coups, aux soins et aux nouveaux états ; pose couchée à 0 PV, penchée à terre.
- Crochetage de portes et de coffres : orientation, tension, tremblement, vibration, sons et casse. Trois essais, cinq difficultés, jet de dé possible.
- Un coffre crocheté peut montrer son document et ouvrir la porte qui lui est liée.
- Réglage de campagne pour couper les sorts des joueurs.

### Modifié
- Logo du projet sur l'écran d'accueil, dans l'onglet du navigateur et comme icône de téléphone.
- Le clic droit du MJ sur une porte ouvre ses réglages (ouvrir, verrouiller, difficulté, essais) au lieu de la verrouiller aussitôt.

### Corrigé
- Au téléphone, l'onglet du héros n'est plus coupé au bord de l'écran, et la liste des sorts laisse toute la largeur au nom.

### Compatibilité
- Rien à migrer. Une porte verrouillée avant cette version ne se crochète pas tant que le MJ n'a pas choisi une difficulté.

### Confidentialité
- Le bon angle ne quitte pas le serveur, même pour le MJ. Il n'est ni dans l'état envoyé, ni dans les archives.
- Un sort lancé par un pion caché n'indique ni sa place ni sa direction. Une cible hors de vue n'est pas transmise. Le nom du sort d'un PNJ reste caché tant que sa fiche n'est pas montrée.

### Limites
- L'iPhone ne propose pas la vibration aux sites web : la tension s'y lit et s'y entend.

## [v2.2.0] - 2026-12-27

Dés runiques en 3D.

### Ajouté
- Dés 3D en pierre gravée (d4 à d20 et d100), avec poids, rebonds, frottement et chocs entre dés. Toute la table voit le même lancer.
- « Mes dés », à côté des dés rapides : cinq matières au choix de chacun (Pierre, Braise, Glace, Foudre, Ronces).
- Charger le lancer, au choix de chaque joueur : secouez le téléphone, arrêtez-vous, les dés partent. On peut aussi frotter les dés du doigt ou à la souris.
- Runes qui s'embrasent sur un 20 naturel ; dé qui se fissure et s'éteint sur un 1.
- Bruit de choc selon la matière et la vitesse, soumis au volume des bruitages.
- L'écran de table montre les jets publics.

### Modifié
- Le journal, le bandeau et la fiche ne donnent plus le résultat avant que les dés 3D soient posés.
- Par défaut, le MJ ne voit en 3D que ses propres jets, pour garder la carte dégagée. Il peut choisir de tous les voir.

### Compatibilité
- Rien à migrer. L'ancienne animation sert encore quand les dés 3D sont coupés, quand l'appareil n'a pas WebGL 2, et pour les jets sans dé réel (d3, d1000) ou de plus de douze dés.

### Confidentialité
- Un jet privé n'est envoyé qu'au lanceur et au MJ, jamais à l'écran de table. Pour un jet caché, le lanceur ne voit pas de dés.

### Limites
- Secouer le téléphone demande une adresse en `https://` : les navigateurs ferment le capteur sur une adresse locale en `http://`. Le doigt fonctionne partout.
- La force et la matière changent le mouvement et l'aspect, jamais le résultat, toujours tiré par le serveur.

---

## [v2.1.0] - 2026-12-27

Immersion et musique.

### Ajouté
- Listes de lecture (Campagne, Sons) : musiques regroupées, dans l'ordre en boucle ou en aléatoire, avec « Morceau suivant ».
- Fondu entre deux musiques, de 0 à 10 secondes.
- Bouton « Scènes » dans l'onglet Diriger du téléphone : changer de scène, régler lumière et météo en direct.
- Ambiance par scène : liste de lecture et lumière lancées à l'arrivée. L'automatisme se coupe dans « Scènes » ou dans les réglages de campagne.
- Transition de scène sur l'écran de table et chez les joueurs : fondu au noir avec le nom du lieu.
- Météo animée par scène : pluie, neige ou brume, en trois intensités.
- Moments forts : effet visuel et sonore sur un 20 naturel public ou quand un héros tombe à 0 PV. Ils se coupent dans les réglages de campagne.
- Images sur la carte : le MJ glisse un fichier sur la scène, ou choisit « Ajouter une image ». Il la déplace, la redimensionne, la pivote, la cache aux joueurs ou la supprime sur place ; l'annulation fonctionne.
- Réglage « Animations » dans Affichage, pour chaque appareil. Le réglage système « réduire les animations » est suivi d'office.

### Modifié
- Arrêter une musique la fait s'effacer selon la durée du fondu ; « Tout couper » reste immédiat.
- L'archive ZIP contient les listes de lecture, l'ambiance des scènes et les images posées.

### Compatibilité
- Les campagnes v2.0 s'ouvrent sans changement : aucune scène n'a d'ambiance ni de météo tant que le MJ n'en choisit pas. La durée des musiques déjà ajoutées est mesurée par le navigateur du MJ quand elles entrent dans une liste.

### Confidentialité
- Une image cachée, l'ambiance d'une scène non montrée et le nom des listes ne quittent pas les appareils du MJ. Un jet privé ou caché ne déclenche aucun effet.

### Limites
- La météo est décorative : elle ne change ni la vue ni les déplacements.
- Aucune musique n'est fournie. Les sons des moments forts sont synthétisés par le navigateur.

---

## [v2.0.0] - 2026-12-27

N'importe quel jeu simple.

### Ajouté
- Modèles de fiche (Campagne, Modèles de fiche) : texte, nombre, compteur, case, choix, lignes à remplir, valeur calculée, jet et portrait. Le MJ en compose sans écrire de code, et plusieurs modèles servent dans la même campagne.
- Trois modèles fournis : « Bleu Donjon » (les héros d'avant), « Générique » et « 5E minimal ». Un modèle fourni se copie pour le modifier.
- Jets depuis la fiche, calculés avec ses valeurs, avec avantage ou désavantage sur le dé de 20.
- Champs reliés au jeu : points de vie du pion, énergie, initiative et perception passive.
- Fiche remplie par son joueur, sur ordinateur ou téléphone. Le MJ peut se réserver un champ, ou le cacher aux joueurs.
- Fiche montrée à la table sur demande, et imprimable.
- Recueil de PNJ (Campagne, PNJ) : dossiers, recherche, portrait, un à vingt pions posés d'un coup, copie vers la bibliothèque commune. Les PNJ montrés apparaissent chez les joueurs dans l'onglet Équipe.
- Modèle exporté et importé en JSON. Le format est décrit dans `docs/MODELES-DE-FICHE.md`.

### Modifié
- Créer un héros avec un autre modèle que « Bleu Donjon » demande seulement un nom et une couleur ; la fiche s'ouvre ensuite.
- L'archive ZIP contient les modèles, les valeurs des fiches et les PNJ.

### Compatibilité
- Les héros des versions 1.x gardent tout et utilisent le modèle « Bleu Donjon ». Rien ne change pour une table qui ne touche pas aux modèles.

### Limites
- « 5E minimal » calcule modificateurs, maîtrise et jets. Il ne contient ni sorts, ni classes, ni monstres, et n'applique pas les dégâts.
- Un pion de PNJ garde ses propres points de vie : modifier la fiche ne change pas les pions déjà posés.

---

## [v1.11.0] - 2026-12-27

Sons et musiques.

### Ajouté
- Sons de la campagne (Campagne, Sons) : le MJ ajoute ses musiques et bruitages en MP3, OGG, WAV ou M4A, les renomme et les écoute avant la partie.
- Bouton « Sons » dans l'onglet Diriger du téléphone : bruitages en un appui, une musique en boucle, volume de chacun, et « Tout couper ».
- Sortie au choix : toute la table, ou seulement l'écran de table quand on joue dans la même pièce.
- Son de cet appareil, dans la barre du haut : chacun règle ou coupe musiques et bruitages chez lui. Le téléphone lié du MJ est muet au départ.
- Musique calée sur l'heure du serveur : qui arrive en cours de partie ou recharge sa page la reprend au même endroit.
- Sons inclus dans l'archive ZIP et comptés dans l'espace de la campagne.

### Modifié
- Le réglage des signaux de tour et de ping passe du plateau de dés à « Son de cet appareil ».

### Limites
- Une seule musique à la fois, sans liste de lecture ni fondu.
- Le navigateur exige un premier appui sur la page avant de jouer un son. Un bouton « Activer le son » le demande, y compris sur l'écran de table.
- La musique s'arrête au redémarrage du serveur ; le MJ la relance.

---

## [v1.10.0] - 2026-12-27

Second écran du MJ.

### Ajouté
- Onglet « Diriger » sur le téléphone du MJ : tour suivant ou précédent, ordre d'initiative, pause, PV et états de chaque combattant, notes de la scène, écran de table et journal, sans passer par la carte.
- Secrets gardés sur le téléphone lié : une case suffit pour que messages privés, jets cachés et notes n'arrivent plus sur l'ordinateur. Le serveur ne les lui envoie plus, y compris après un rechargement.
- Dernier message privé affiché dans « Diriger », avec un bouton « Répondre ».
- Écran de table cadré depuis le téléphone : vue de l'ordinateur, carte entière, combattant actif ou pion choisi. Un pion que la table ne voit pas ne peut pas être suivi.

### Modifié
- Toucher un nom dans l'initiative ouvre sa fiche rapide au lieu de lui donner le tour. Le bouton « Donner le tour » s'y trouve.
- Les PV des créatures changent par pas : deux appuis rapides, ou deux appareils, s'additionnent.
- Le cadrage de l'écran de table n'est plus transmis aux joueurs.

### Corrigé
- Un objet créé par le MJ garde son nom, sa position, son image et ses notes. Ils étaient perdus à la création.

### Limites
- Quand les secrets sont sur le téléphone, l'ordinateur montre encore les pions cachés et les pièges de la carte, dont le MJ a besoin pour jouer. Les pages du journal qui ne sont pas ouvertes à toute la table y disparaissent.

---

## [v1.9.0] - 2026-12-27

Préparer et réutiliser.

### Ajouté
- Bibliothèque commune à toutes les campagnes du MJ : créatures, objets, notes, cartes et images, rangés par dossier et étiquette, avec recherche. Une rencontre préparée dans une campagne se copie dans une autre avec ses images.
- Pion créé depuis une image : on cadre le visage, l'application découpe le rond.
- Images de la campagne : liste, taille, usages, et suppression de celles qui ne servent plus.
- Journal partagé : pages par dossier, droits par participant, notes pour le MJ seul, liens entre pages et vers les pions. Un joueur ouvre la page d'un pion d'un clic droit ou d'un appui long.
- Image montrée à toute la table ou à quelques participants, écran de table compris.
- Pion visible par certains joueurs, ou par le MJ seul.
- Déclencheurs : entrer dans une zone envoie un message, agit sur une porte, téléporte le pion ou révèle un élément. Le tout se règle sans code et reste invisible aux joueurs.
- Second appareil du MJ : un QR code lie son téléphone à la même identité, sans participant de plus. Le code sert une fois et expire après deux minutes ; un appareil perdu se retire dans la liste.

### Modifié
- Foundry Lite s'appelle maintenant Bleu Donjon. Campagnes, sauvegardes, archives, sessions et volume Docker restent valables sans rien faire.
- La bibliothèque de chaque campagne rejoint celle de son propriétaire au premier usage. Une archive de campagne ne contient plus la bibliothèque : elle a son propre export.
- Vision dans le noir, vitesse et perception suivent des identifiants de race et de classe. Renommer « Rôdeur » en « Chasseur » sur une fiche n'enlève plus ses effets.
- L'historique des actions du MJ s'appelle « Historique », pour ne pas le confondre avec le journal.

### Corrigé
- Une zone rectangulaire agit sur toute sa surface. Le serveur ne comptait qu'un cercle autour de son coin, donc marais et flammes étaient souvent sans effet.
- Une zone se voit dès qu'un de ses coins ou son centre est visible.

### Limites
- Un déclencheur téléporte sur la même scène ; pour changer de scène, utilisez un passage.
- Revenir à la v1.8 rend visibles à tous les pions réservés à certains joueurs : supprimez-les avant.

---

## [v1.8.0] - 2026-12-27

Téléphone et tablette.

### Ajouté
- Carte au doigt : glisser son pion, déplacer la vue, pincer pour zoomer, appui long pour signaler un point ou, pour le MJ, modifier ce qui est dessous. Un second doigt annule le geste en cours.
- Vue téléphone : onglets en bas de l'écran et onglet « Jeu » qui réunit son héros, le tour, les dés et le chat. Une pastille signale ce qui arrive pendant qu'on regarde autre chose.
- Carte au clavier : les flèches et le pavé numérique déplacent le pion d'une case, Maj + flèches la vue.
- Bouton « Pions » (Maj + L) : la carte en texte, avec PV, distance, direction et états.
- Lecteurs d'écran : messages, jets, tours et déplacements annoncés. Les fenêtres gardent le clavier et le rendent à la fermeture.
- « Aa » : taille du texte et contraste, propres à chaque appareil. Le contraste renforcé suit par défaut le réglage du système.
- Carte X : prévenir toute la table qu'il faut s'arrêter ou changer de sujet, sans que personne sache qui l'a levée.
- Message au joueur dont le pion n'est pas encore sur la carte.

### Modifié
- Boutons d'au moins 44 pixels sur écran tactile.
- Les gestes de la carte ont leur propre fichier, `public/js/map-input.js`.

### Corrigé
- La carte s'ouvre toujours sur son héros, même si le MJ le place à cet instant.
- Une grande carte tient en entier sur un petit écran.
- Le serveur s'arrête en quelques secondes, même si un navigateur garde une connexion ouverte. La sauvegarde finale n'est plus retardée.
- Un geste interrompu par le système ne laisse plus un indice d'enquête collé au doigt.

### Limites
- Au doigt, rien ne remplace Maj (traverser les murs) ni Alt (ignorer l'aimantation).
- Dessiner la carte (murs, zones, brouillard) demande la souris, le stylet ou le doigt : pas le clavier seul.

## [v1.7.0] - 2026-12-27

Toute la table.

### Ajouté
- Jusqu'à douze joueurs et vingt-quatre héros, au lieu de quatre emplacements fixes. Au-delà de sept héros, deux peuvent porter la même couleur.
- Plusieurs héros par joueur : confiés par le MJ dans Campagne, Participants, ou créés par le joueur si le réglage l'autorise. Chacun voit, bouge et joue à son tour.
- Co-MJ : tous les droits de jeu. Seul le propriétaire nomme un co-MJ, change les rôles et supprime la campagne.
- Observateur : regarde par les yeux du groupe et écrit dans le chat, sans dés ni action.
- Écran de table pour une télévision ou un projecteur : la carte seule, le tour en cours, aucun message ni secret. Le MJ le cadre d'un bouton ou avec Maj + E.
- Assistant de lien : le serveur teste l'adresse à partager et dit pourquoi elle échoue (nom introuvable, port fermé, pare-feu, certificat, relais, adresse non déclarée).
- « Tester ma connexion » sur l'accueil : serveur, adresse, cookie, temps réel et latence.
- Image Docker et `compose.yaml`.
- Suppression d'un héros par le MJ, avec point de sauvegarde automatique.

### Sécurité
- Politique de sécurité du navigateur (CSP) : aucun script, cadre ou envoi vers un autre site.
- L'écran de table n'a que les droits d'un écran, même ouvert dans le navigateur du MJ.

### Corrigé
- La touche E ouvre de nouveau la porte la plus proche.
- La portée d'une porte est la même partout : 120 pixels, soit 2,4 cases.
- Les réseaux internes de Docker ne sont plus proposés comme adresses à partager.

## [v1.6.0] - 2026-12-27

Carte prête en cinq minutes.

### Ajouté
- Import Universal VTT (`.dd2vtt`, `.uvtt`, `.df2vtt`) : image à l'échelle, murs, portes et lumières dans une nouvelle scène, sans toucher à celle en cours.
- Grille par scène : affichage, aimantation des pions et des murs, valeur et unité d'une case, trois règles de diagonale. La vitesse suit la règle choisie.
- Calage de la grille sur l'image en encadrant quelques cases, ou au pixel près. Murs, pions, lumières et brouillard suivent l'image.
- Fenêtres : elles arrêtent les pions, pas le regard.
- Lumières réglables au clic droit : portée, allumée ou éteinte, retrait.
- Vue de départ : position et zoom à l'ouverture d'une scène. Le groupe arrive à cet endroit.
- Annulation des trente dernières actions du MJ (`Ctrl + Z`) : pions, états, murs, lumières, zones, pièges, objets, notes, passages, PV et fiches. Une action modifiée depuis par quelqu'un d'autre n'est jamais écrasée.
- Murs masquables aux joueurs quand l'image les montre déjà. Les portes restent visibles.

### Corrigé
- La nuit, un joueur voit les pions éclairés par une lumière lointaine s'il n'y a pas de mur entre eux. Ils restaient cachés.
- Une carte plus grande que l'écran s'affiche en entier : le zoom descend à 15 %.

### À savoir
- L'annulation ne couvre pas le brouillard, le calage ni les réglages de scène, et s'efface au redémarrage du serveur.
- L'import est testé avec des fichiers construits selon le format, pas encore avec des exports réels de Dungeondraft, DungeonFog ou Arkenforge.

---

## [v1.5.0] - 2026-12-27

Données en sécurité.

### Ajouté
- Archive ZIP complète : scènes, héros, indices, réglages, bibliothèque et images. Elle se restaure depuis l'accueil, même sur une installation vierge, ou remplace la partie en cours.
- « Vos tables » à l'accueil : ouvrir, supprimer, reprendre. Une campagne supprimée reste 30 jours dans la corbeille.
- Participants : retirer un joueur, annuler les invitations, confier un héros à un joueur.
- Copies automatiques toutes les dix minutes de jeu, puis espacées jusqu'à six mois, restaurables depuis la table.
- Chat et jets conservés entre les séances, chargés par pages. Chacun ne relit que ce qu'il avait reçu.
- Avis de nouvelle version dans le menu Campagne, sans installation. `UPDATE_CHECK=false` le désactive.
- Espace d'images réglable par `MEDIA_QUOTA_MB`.
- `npm run campaign:rollback` pour revenir à la v1.4 ou antérieure avec la progression.

### Modifié
- Un dossier par campagne dans `data/campaigns/`, au lieu d'un seul `rooms.json`. Seule la campagne modifiée est réécrite, et une campagne illisible n'empêche plus d'ouvrir les autres.
- Migration automatique au premier démarrage : tout est préparé et relu à part, puis mis en place d'un coup. `rooms.json` n'est jamais modifié.
- L'export JSON laisse place au ZIP ; les anciens exports restent importables.

### Corrigé
- L'import d'une campagne de plus de 256 Ko était refusé.
- Sous Windows, un dossier impossible à synchroniser ou un fichier brièvement tenu par un antivirus ne fait plus échouer l'enregistrement.
- `start.bat` met à jour les dépendances après une nouvelle version.
- Un MJ reconnecté garde son pseudo.

### À savoir
- Le chat, chuchotements compris, est enregistré en clair sur la machine du serveur. Le MJ peut l'effacer.
- L'archive ne contient ni le chat, ni les participants, ni les points de sauvegarde.

---

## [v1.4.0] - 2026-12-27

Table fluide. Mesuré avec un MJ, 4 joueurs, 60 murs et 100 explorations : un déplacement passe d'environ 280 ms et 800 Ko par joueur à environ 15 ms et 4 Ko au plus.

### Ajouté
- Brouillard manuel : révéler ou masquer à nouveau, au rectangle, au cercle ou au polygone.
- Glissement des pions visible en direct par ceux qui voient cet endroit, avec la distance.
- Latence de chaque joueur, visible par le MJ sous la liste des héros.
- Avertissement quand une fiche ou un pion a changé pendant sa modification, au lieu d'écraser la valeur récente.
- Test de performance automatisé (100 ms et 20 Ko par joueur et par déplacement au maximum).

### Modifié
- Après un premier état complet, le serveur n'envoie que les différences.
- Les zones explorées sont fondues dans une grille de cases de 10 px, de taille bornée. Les anciennes campagnes et archives sont converties à l'ouverture.
- Vision et brouillard ne sont recalculés à l'écran que si un point de vue, un mur ou l'exploration change.
- Les images restent sept jours dans le cache privé du navigateur.
- Une action partie juste avant un changement de scène est refusée, au lieu de s'appliquer à la nouvelle scène.
- `app.js` est découpé : réseau, vision et dessin de la carte ont leur propre fichier.

### À savoir
- Une campagne enregistrée en v1.4 puis rouverte en v1.3 perd ses zones explorées, le reste est conservé.
- Une image déjà affichée reste dans le cache du navigateur du joueur, même si le MJ la retire ensuite.

---

## [v1.3.0] - 2026-12-27

### Refonte de l'interface
- Refonte complète de l'interface, inspirée des plans de donjon des modules des années 1980. Les règles et les campagnes enregistrées ne changent pas.
- Carte plein cadre, outils dans un rail vertical, tour et journal toujours visibles à droite ; l'onglet Taverne devient ce journal commun.
- Équipe en lignes comparables, création de héros avec fiche en direct, commandes de campagne réunies dans un menu.
- Textes simplifiés. Les alertes du navigateur deviennent des messages brefs en bas de l'écran ; Échap ferme les fenêtres.
- Tailwind et les polices en ligne sont retirés : styles, polices et pictogrammes sont servis localement.

### Ajouté
- Formules composées, avantage, dés gardés ou retirés (`2d20kh1+5`, `1d20+1d4+2`, `4d6dl1`).
- Composeur de jets dans le panneau de table et jets enregistrés par participant.
- Jets publics, privés ou cachés au lanceur ; chuchotements (`/w`). Destinataires choisis par le serveur.
- Réglages de campagne : vitesse, pièges, dégâts, vision, barres de PV, PV des créatures, pause des déplacements.
- Barres de PV, manche et centrage dans l'ordre d'initiative.
- Pions verrouillés, créatures dupliquées, états personnalisés, états sans limite de durée.
- Pièges et zones réglables au clic droit, dégâts par formule.
- Notes de carte réservées au MJ ; son du signal d'attention, désactivable.

### Modifié
- Tirages par le générateur cryptographique de Node.js.
- L'export de campagne contient les réglages et les états personnalisés, pas les jets enregistrés.

### Corrigé
- Panneau des pièges : changer la difficulté ou masquer un piège créait un doublon ; « Réarmer » ne fonctionnait pas.
- Un glisser de caméra au bouton droit n'ouvre plus de menu sous Windows.
- Textes des états et pièges échappés dans l'interface.
- Les joueurs voient le symbole des créatures au lieu de leur initiale.
- « Retirer tous les pièges » envoyait un mauvais identifiant de salle depuis un des deux boutons.
- Les titres, textes et noms saisis par les joueurs sont échappés dans l'enquête et la liste des héros.

---

## [v1.2.0] - 2026-12-27

### Ajouté
- Dés pour les joueurs (boutons et `/r`), lancés en leur nom.
- Créatures dans l'initiative avec modificateur ; ordre conservé entre les manches et modifiable, tour précédent, fin de combat. Les créatures cachées ne sont pas révélées aux joueurs.
- Édition d'un pion au clic droit : PV, nom, taille, illustration, modificateur.
- Accès par le réseau local (`ALLOW_LAN`), adresses affichées au démarrage, lien d'invitation, guide de tunnel.
- Fichier LICENSE (ISC).

### Modifié
- Exploration libre hors combat ; déplacements du MJ sans limite de vitesse, à travers les murs avec `Maj`.
- Téléporteurs déclenchés par le serveur : ils fonctionnent enfin pour les joueurs, qui n'en reçoivent pas la position.
- Chacun peut effacer ses propres traits de craie.
- Styles, polices et confettis servis localement : aucune requête vers Internet.
- `start.sh` et `start.bat` lancent `npm start` ; `npm run dev` utilise `node --watch` (nodemon retiré). Node.js 20.9 minimum.

### Corrigé
- Erreur `cumulativeDistPx` qui interrompait le dessin de la carte pendant un glisser.
- Onglet actif illisible ; retour forcé à l'onglet Équipe 500 ms après la connexion.
- Dépendances de production mises à jour (`npm audit --omit=dev` : aucune alerte).

---

## [v1.1.0] - 2026-11-11

- Réorganisation du stockage, des sessions et des médias ; outil hors ligne de migration des médias legacy avec simulation par défaut, formats limités et sauvegarde préalable. Voir le [guide d'exploitation](docs/OPERATIONS.md) pour les limites et précautions.
- Ajout de l'import JSON depuis l'interface MJ ; les exports ne contiennent pas les fichiers médias.
- Tests Chromium ciblés : récupération d'identité, invitation, personnage, tour volontaire, restauration et export/import. La recette complète et la revue de sécurité restent à réaliser avant un déploiement en production.

---

## [v1.0.0] - 2026-10-17 - Release Officielle "Table Ronde Forgée"

Cette version 1.0.0 marque l'aboutissement de la plateforme complète de Table Ronde Virtuelle (VTT) dark fantasy, intégrant un moteur de combat tactique en temps réel, un système d'ambiance et de vision dynamique, une gestion de donjons multi-étages 100% locale, un tableau d'enquête collaboratif et une liberté d'improvisation totale sans contrainte de script.

---

### [■] Nouvelles Fonctionnalités Majeures (Core Release Features)

#### 1. Direction Artistique & Immersion Dark Fantasy cRPG
* **Esthétique de Grimoire Forgé :** Rejet absolu du design plat et corporatif au profit d'un univers visuel texturé évoquant l'ardoise, le fer forgé (`#0c0a09`, `#1c1917`, `#292524`), le vélin patiné (`#f5ebe0`, `#e6ccb2`) et les garnitures en laiton doré terni (`#d4af37`, `#78350f`).
* **Typographies d'ambiance médiévale :** Cinzel Decorative (grands titres), Cinzel (runes, sous-titres et boutons), Crimson Pro et EB Garamond (dialogues et chroniques).
* **Fioles vitales arcaniques :** Jauges de santé et d'énergie conçues comme des tubes de verre à reflets spéculaires avec remplissage liquide épais et scintillement continu.
* **Sceaux & Couleurs d'Équipe :** Chaque joueur choisit sa teinte distinctive appliquée à son blason, son sceau de cire, ses messages de taverne et son pion de combat.
* **Sanctuaire d'Or du MJ :** Réservation exclusive des teintes d'or flamboyant (`#facc15`, `#d4af37`) et du sceau de commandement pour les arbitrages du Maître du Jeu.

#### 2. La Forge du Destin (Création de Héros & Suivi d'Équipe)
* **Dix lignées et races jouables :** Humain, Elfe, Nain, Demi-Orc, Halfelin, Drakéide, Tieffelin, Gnome, Gobelin, Demi-Elfe (modificateurs de points de vie, d'énergie, vision nocturne et traits passifs).
* **Six classes équilibrées :** Guerrier, Mage, Voleur, Clerc, Rôdeur, Paladin.
* **Système d'attribution des caractéristiques (FOR, DEX, INT, CHA) :**
  * *Point Buy (20 points) :* Répartition libre et équilibrée (base 8, maximum 15).
  * *Tirage 3d6 certifié :* Algorithme équilibré exécuté et garanti par le serveur.
* **Titres d'origine dynamiques :** 23 statuts sociaux combinés à 27 concepts abstraits (ex. *« Fossoyeur des cendres »*, *« Héraut de la flamme noire »*).
* **Tableau de bord d'équipe synchronisé :** Fiches d'aventuriers complètes avec jauges vitales, ajustements instantanés par paliers (`-5`, `-1`, `+1`, `+5`) et équipement.
* **Inventaire avec compression locale :** Création d'objets par le MJ avec téléversement et compression automatique WebP côté client (400x400 px, qualité 0.8).

#### 3. La Taverne : Registre de Discussion & Moteur de Dés Runiques
* **Chronique roleplay temps réel :** Messages gravés sur plaques de fer forgé avec horodatage, couleurs d'équipe et distinction du MJ.
* **Dés polyédriques runiques :** d4, d6, d8, d10, d12, d20 (doré), d100.
* **Interpréteur textuel de commandes :** Prise en charge des formules de dés `/r` et `/roll` (ex. `/roll 2d6+3`).
* **Effets cinématographiques d20 :**
  * *Réussite critique (20 naturel) :* Flash doré éclatant, secousse d'écran et particules festives.
  * *Échec critique (1 naturel) :* Pulsation rouge sang sinistre et fumée sombre.

#### 4. Carte Tactique (Battlemap) & Moteur de Déplacement Direct
* **Moteur Canvas 2D fluide :** Déplacement continu et libre sans blocage de quadrillage (1 case = 1.5 m = 50 px).
* **Trajectoire directe & graduations métriques :** Ligne droite continue avec encoches de distance tous les 1.5 m et silhouette de pion fantôme (Ghost Token) à l'arrivée.
* **Suppression des checkpoints encombrants :** Retrait complet des jalons intermédiaires numérotés pour un glisser-déposer naturel, immédiat et lisible.
* **Zone de mouvement délimitée & Maîtrise totale du tour :**
  * Périmètre de déplacement direct (halo bleu) calculé selon la race, la classe et l'état du joueur (terrain difficile, à terre).
  * Le pion du joueur est physiquement restreint à son rayon de déplacement alloué lors du glisser-déposer : impossible de dépasser sa portée autorisée.
  * Suppression totale du saut de tour automatique lors du déplacement : le joueur conserve l'entière maîtrise de son tour et confirme sa fin manuellement (bouton ou raccourci `P`).
  * Sonnerie arcanique procédurale (Web Audio API) et bannière d'alerte lors du tour actif.
* **Navigation fluide :** Déplacement panoramique à la souris et zoom progressif centré sur le curseur.

#### 5. Éclairage Dynamique, Ombres Portées & Cycle Jour / Nuit
* **Bascule Plein Jour vs Nuit Obscure (`N`) :** Gestion globale de l'ambiance lumineuse du donjon.
* **Vision nocturne (Darkvision) selon la race :** Elfes et Nains perçoivent l'obscurité à 12 m (400 px) ; Humains aveugles sans source lumineuse (25 px).
* **Torches héroïques portatives (`T`) :** Torche personnelle allumable par chaque héros perçant le brouillard à 12 m pour l'ensemble du groupe.
* **Foyers lumineux & Braseros fixes (`L`) :** Vasques de flammes posées par le MJ illuminant 12 m en continu avec halo animé.
* **Brouillard de guerre persistant :** Les zones explorées restent gravées dans la mémoire des aventuriers ; outils MJ de révélation (`F`), masquage (`H`) et réinitialisation (`Shift + F`).

#### 6. Architecture Tactique : Murs de Pierre, Gouffres & Portes
* **Murs de pierre (`W`) :** Segments opaques infranchissables bloquant totalement la vue, la lumière et le mouvement physique.
* **Gouffres & Failles (`G`) :** Précipices bloquant le passage physique des pions mais transparents à la ligne de vue et à la lumière.
* **Portes interactives (`D`) :**
  * Vantaux à double battant ouvrables et fermables au clic par le MJ ou par les joueurs à portée (< 2 m / 120 px, touche `E`).
  * Verrouillage à clé par le MJ (clic droit) avec alerte de porte verrouillée.
* **Aimantation intelligente (Snapping) :** Jonction automatique des sommets de murs pour bâtir des salles rapidement.
* **Démolition rapide (`X`) :** Destruction au clic de n'importe quel segment.

#### 7. Terrains Difficiles & Zones de Danger Actif
* **Surfaces ralentissantes :** Marais boueux (`1`), Eau profonde (`2`), Gravats (`3`), Toiles d'araignée (`4`) divisant automatiquement la vitesse par deux (-50%).
* **Zones de danger continu :**
  * Nappe de flammes (`5`) : 4 dégâts de feu + altération Brûlé.
  * Nappe de poison (`6`) : 3 dégâts de poison + altération Empoisonné.
  * Flaque d'acide (`7`) : 5 dégâts corrosifs immédiats.
* **Dissipation de zone (`8`) :** Retrait d'une surface d'effet au clic.

#### 8. Pièges & Découvertes Dissimulées (Secrets)
* **Mécanismes secrets :** Fosse dissimulée (`Shift + 1`, DD 12), Mâchoires d'acier (`Shift + 2`, DD 13), Fléchettes empoisonnées (`Shift + 3`, DD 14), Passage secret (`Shift + 4`, DD 13).
* **Perception Passive automatique :** Révélation automatique dès que la perception passive d'un héros dans son champ de vision atteint le Degré de Difficulté (DD).
* **Interruption de déplacement :** Si un aventurier marche sur un piège non décelé, sa course est immédiatement stoppée sur la case exacte et l'alarme retentit.
* **Panneau d'administration (`K`) :** Inspection, révélation manuelle, désamorçage et réarmement par le MJ.

#### 9. Conditions & Altérations d'État (Règles 5e)
* **Système d'altérations complet (`A`) :**
  * *Aveuglé (Blinded) :* Obscurité totale (0 case de vision).
  * *Entravé (Restrained) :* Vitesse bloquée à 0 m.
  * *Endormi (Asleep) :* Vitesse bloquée à 0 m, incapacité totale.
  * *À terre (Prone) :* Vitesse divisée par deux (ramper).
  * *Brûlé (Burning) :* Dégâts de feu réguliers.
  * *Empoisonné (Poisoned) :* Affaiblissement toxique.
  * *Invisible :* Pion totalement masqué pour les autres joueurs, semi-transparent (`alpha 0.45`) pour le MJ et son propriétaire.
* **Décompte des rounds :** Décrémentation automatique de la durée à chaque tour de combat.

#### 10. Gestionnaire de Scènes & Donjons Multi-Niveaux
* **Fichiers 100% locaux depuis le PC du MJ :** Élimination définitive des URLs externes ; sélection directe des cartes sur le disque dur hôte.
* **Préchargement complet (Preload) :** Mise en cache mémoire de toutes les scènes et étages en amont pour des transitions instantanées à zéro temps de chargement.
* **Téléporteurs & Escaliers interactifs (`Shift + T`) :**
  * Bornes de transition reliant les niveaux entre eux (escaliers, trappes, portails).
  * Déclenchement automatique dès qu'un héros franchit la dalle du téléporteur : transition synchronisée de toute la table vers l'étage cible aux coordonnées exactes.
  * Démantèlement d'escalier via l'outil dédié (`Shift + X`).

#### 11. Volet Ancré des Raccourcis Clavier Tactiques
* **Panneau ancré rétractable :** Volet ancré à droite, exclusif à la page Carte Tactique, garantissant une utilisation sans conflit.
* **Onglets dédiés Joueur et MJ :** Répertoire clair de toutes les touches rapides.
* **Toast Feedback visuel :** Notification discrète et immédiate confirmant chaque action déclenchée.
* **Protection de saisie intelligente :** Désactivation des raccourcis si l'utilisateur saisit du texte dans un champ ou si une modale est ouverte.

#### 12. Le Carnet d'Enquête & Mur de Liens Collaboratif (Tableau de Détective)
* **Mur d'enquête partagé :** Panneau collaboratif où joueurs et MJ épinglent des indices, témoignages, rumeurs, portraits de suspects et parchemins.
* **Ficelles d'investigation rouges :** Outil interactif permettant de relier visuellement deux indices pour formuler des hypothèses d'enquête.
* **Épinglage libre :** Fiches personnalisables avec nom, type, texte, couleur et image locale depuis le PC.
* **Zéro automatisme contraignant :** Outil purement narratif au service de la réflexion collective.

#### 13. Outils de Dessin Libre & Craie Tactique Éphémère (Pings)
* **Craie tactile à main levée (`Q`) :** Dessin libre sur la carte pour esquisser des manœuvres, barricades de fortune ou zones d'embuscade.
* **Palette flottante complète :** 7 couleurs thématiques et 3 calibres de trait (Fine, Moyenne, Large).
* **Mode Éphémère vs Permanent :**
  * *Éphémère (~5 secondes) :* Le trait disparaît de lui-même avec fondu progressif.
  * *Permanent :* Le croquis reste sauvegardé sur la carte jusqu'à son effacement.
* **Gomme à craie (`Shift + Q`) :** Suppression au clic des traits permanents.
* **Signaux d'attention lumineux (Pings, `Alt + Clic` ou `I`) :** Halo arcanique pulsant avec ondes sonores et badge de l'émetteur pour désigner un point en une seconde.

#### 14. Fiches de PNJ & Objets Personnalisables "Bac à Sable" (Freeform Props)
* **Dépôt d'éléments interactifs (`Shift + O`) :** Coffres vermoulus, autels, leviers, cadavres, grimoires, statues avec icônes runiques (`[■]`, `[T]`, `[+]`, `[B]`, `[X]`, `[S]`, `[♨]`, `[O]`, `[#]`, `[?]`).
* **Images locales depuis le PC :** Téléversement d'illustrations d'objets avec aperçu instantané.
* **Règle tactile de portée (< 2 m / 120 px) :** Les joueurs doivent s'approcher à portée pour ouvrir la fiche narrative.
* **Documents secrets & Notes privées :**
  * Parchemin scellé révélable ou masqué d'un clic aux aventuriers (`[✦ Révéler Parchemin]`).
  * Notes secrètes réservées au MJ (pièges, trésors, conséquences).
* **Actionnement de portes liées :** Liaison directe entre un levier et une porte du donjon, actionnable depuis la fiche (`[⊓ Actionner Porte]`).
* **Export direct vers le Mur d'Enquête :** Épinglage automatique de l'objet et de ses indices sur le Carnet d'Enquête (`[# Épingler Enquête]`).
* **Improvisation narrative sans script :** Champ d'action libre (*"Je verse de l'eau bénite sur l'autel"*) diffusant l'intention directement dans le chat de taverne.

---

### [❖] Architecture Technique & Robustesse

* **Backend Haute Performance :** Node.js, Express 5 et Socket.io 4 avec séparation modulaire des contrôleurs (`char.handler.js`, `chat.handler.js`, `inv.handler.js`, `map.handler.js`).
* **Gestionnaire d'État Centralisé (`RoomManager.js`) :** Persistance temps réel dans `data/rooms.json` avec écriture différée (debounce 200 ms) pour absorber les rafales de mouvements en combat sans ralentissement disque.
* **Pipeline de Téléversement Sécurisé (`multer.js`) :** Support des formats WebP, PNG, JPEG, SVG pour les fonds de carte, inventaires, props et indices d'enquête.
* **Rendu Canvas Découplé :** Moteur Canvas 2D utilisant des buffers hors-écran (offscreen canvas) pour le calcul du brouillard de guerre et de l'éclairage sans impacter le taux de rafraîchissement principal (60 FPS).
* **Régulation Réseau (Throttling) :** Déplacements de pions et d'objets échantillonnés à 30-35 ms pour une réactivité parfaite sans congestionner la bande passante.

---

### [✓] Tableau Exhaustif des Raccourcis Clavier Tactiques

| Raccourci | Rôle | Action |
| :--- | :--- | :--- |
| `V` | Tous | Mode Sélection & Déplacement de pion |
| `O` | Tous | Mode Caméra libre (Pan) |
| `C` ou `Espace` | Tous | Centrer la caméra sur son héros (ou vue globale) |
| `+` / `-` / `0` | Tous | Zoom avant / Zoom arrière / Réinitialiser à 100% |
| `T` | Joueur | Allumer / Éteindre sa torche portative (12 m) |
| `E` | Joueur | Actionner la porte la plus proche (< 2 m) |
| `P` | Joueur | Confirmer et terminer son tour de jeu |
| `M` | Tous | Réglette tactique de mesure de distance |
| `Q` | Tous | Craie tactique (dessin libre éphémère ou permanent) |
| `Shift + Q` | Tous | Gomme à craie permanente |
| `Alt + Clic` ou `I` | Tous | Émettre un signal d'attention lumineux (Ping) |
| `W` | MJ | Tracer un segment de mur de pierre (bloque vue & pas) |
| `D` | MJ | Poser une porte interactive (ouvrable & verrouillable) |
| `G` | MJ | Tracer un gouffre infranchissable (vue & lumière libres) |
| `X` | MJ | Démolir un mur, gouffre ou porte |
| `L` / `Shift + L` | MJ | Poser / Retirer un foyer lumineux (brasero 12 m) |
| `N` | MJ | Basculer Plein Jour / Nuit Obscure |
| `F` / `H` / `Shift + F` | MJ | Révéler / Masquer / Réinitialiser le brouillard |
| `1` à `8` | MJ | Poser des zones de terrain / danger et dissiper |
| `Shift + 1` à `5` | MJ | Poser des pièges secrets et passage dérobé |
| `K` | MJ | Ouvrir le panneau de contrôle des pièges |
| `A` | MJ | Ouvrir le panneau des altérations d'état |
| `S` | MJ | Ouvrir le gestionnaire de scènes et étages |
| `Shift + T` / `Shift + X` | MJ | Poser / Démanteler un téléporteur de scène |
| `B` / `Shift + B` | MJ | Invoquer un monstre / Invoquer un pion joueur |
| `Shift + O` / `Shift + D` | MJ | Poser / Supprimer un objet interactif personnalisé |
| `Shift + P` | MJ | Ouvrir le catalogue d'objets interactifs |
| `Tab` / `Shift + R` | MJ | Passer au tour suivant / Nouveau round de combat |
