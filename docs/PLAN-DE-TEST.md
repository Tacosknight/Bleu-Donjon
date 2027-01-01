# Plan de test : ordinateur et téléphone

Ce fichier s'adresse à une IA qui travaille sur l'ordinateur de la personne, dans ce dossier.
La personne lui dit seulement : « Suis `docs/PLAN-DE-TEST.md` ».
Si elle dit « Fais le contre-essai », suis les parties 1 et 2, puis seulement la [partie 5](#5-contre-essai-de-la-v2121).

## 1. Règles pour l'IA

1. **Parle français, en messages courts.** Une seule action demandée à la fois, avec le résultat attendu. Commence par « Test C3, 11 sur 78 » pour situer.
2. **Fais toi-même tout ce que tu peux.** Demande à la personne seulement ce qui exige ses yeux, ses oreilles, ses doigts ou son téléphone.
3. **Ne corrige rien.** Ne modifie pas le code, ne crée ni commit, ni PR, ni ticket. Tu constates et tu notes.
4. **N'invente aucun résultat.** Un test non fait est « non testé ». Un doute est « à revoir ». N'écris « OK » que si toi ou la personne l'avez vu.
5. **Demande l'accord avant** d'ouvrir la table sur Internet (bloc I), de toucher au pare-feu ou d'installer quelque chose hors de ce dossier.
6. **N'arrête que les programmes que tu as lancés.** Ne supprime rien hors de ce dossier.
7. **Écris chaque résultat aussitôt** dans `rapport-de-test.md`, à la racine. Git ignore ce fichier. S'il existe déjà, lis-le et reprends au premier test sans résultat.
8. **Ne copie jamais** un code d'identité, un QR code ou un lien d'invitation dans le rapport.

La personne peut dire « pause » à la fin de n'importe quel test, « je passe » pour en sauter un, ou « ça bloque » pour que tu cherches la cause.

### Modèle du rapport

```markdown
# Rapport de test
Version (package.json) et commit : …
Date : … | Ordinateur : système, navigateur | Téléphone : modèle, système, navigateur

| Test | Résultat | Ce qui a été vu |
| :--- | :--- | :--- |
| A1 | OK / Échec / À revoir / Non testé | … |

## Problèmes
### P1. Titre court (test C3)
Gravité : bloquant / gênant / mineur
Appareil : …
Étapes : 1. … 2. …
Attendu : …
Obtenu : …
Message exact, capture ou lignes du journal : …
```

### Quand un test échoue

1. Refais-le une fois, à l'identique, et note si l'échec se reproduit.
2. Relève le message affiché, la console du navigateur (`F12`) et la fenêtre du serveur.
3. Écris le problème dans le rapport, puis passe au test suivant. Si l'échec empêche tout le bloc, note les autres tests « Non testé ».

## 2. Préparation

- **P1.** Note la version de `package.json`, le commit (`git rev-parse --short HEAD`), le système et les navigateurs.
- **P2.** Vérifie qu'aucun autre Bleu Donjon ne tourne : `http://localhost:3000/api/health` ne doit pas répondre. Sinon, demande à la personne de le fermer : le lanceur ouvrirait l'ancienne copie au lieu de celle-ci.
- **P3.** Crée le dossier `fichiers-de-test/` (ignoré par Git) avec : une image PNG d'environ 800 × 600, un bruitage WAV d'une seconde et une musique WAV d'au moins 20 secondes. Fabrique-les avec un petit script.
- **P4.** Demande ce dont la personne dispose : un téléphone (Android ou iPhone), un second appareil ou une autre personne, un casque ou des haut-parleurs. Adapte le plan et dis quels tests seront sautés.

**Les rôles.** Le MJ joue dans le navigateur habituel de l'ordinateur. Le joueur utilise le téléphone. Un second joueur peut ouvrir une fenêtre de navigation privée sur l'ordinateur.

## 3. Les tests

« IA » : tu le fais seule. « PC » : la personne regarde l'ordinateur, ou toi si tu pilotes un navigateur. « TÉL » : la personne utilise son vrai téléphone.

### A. Tests automatiques (IA)

Il faut Node.js 20.9 ou plus récent. S'il manque, fais d'abord B1, puis sers-toi du Node.js installé dans `.runtime/`.

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| A1 | `npm ci` | Se termine sans erreur |
| A2 | `npm test` | 0 échec |
| A3 | `npx playwright install chromium`, puis `npm run test:e2e` | 0 échec |

A3 est long : lance-le en arrière-plan et continue avec B. Le projet ne lance A2 et A3 automatiquement que sous Linux. Sous Windows ou macOS, un échec peut venir du test lui-même : note-le « À revoir » avec son message, sans conclure trop vite.

### B. Démarrage et accueil

| Test | Qui | À faire | Attendu |
| :--- | :--- | :--- | :--- |
| B1 | PC | Double-cliquer sur `start.bat` (Windows) ou `start.command` (macOS) ; `bash start.sh` sous Linux | Le navigateur s'ouvre sur l'accueil |
| B2 | PC | Relancer le même fichier sans fermer le premier | Le navigateur s'ouvre, sans second serveur |
| B3 | PC | Lien « English », puis « Français » | Tout l'accueil change de langue |
| B4 | PC | « Tester ma connexion » | Un résultat clair s'affiche |
| B5 | PC | « Aa » : texte plus grand, contraste, puis retour | La page reste lisible, rien ne se chevauche |

### C. Parties d'exemple, côté MJ (PC)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| C1 | « Essayer une partie d'exemple », suivre les six étapes du guide | Chaque étape se coche quand le geste est fait |
| C2 | Déplacer un pion, puis `Ctrl + Z` | Il revient à sa place |
| C3 | Ouvrir et fermer une porte | La porte change, et bloque le passage une fois fermée |
| C4 | « Lancer l'initiative », passer trois tours, terminer le combat | L'ordre est suivi, le combattant actif est visible |
| C5 | Clic droit sur une créature, changer ses PV | La barre et l'ordre d'initiative suivent |
| C6 | Basculer jour et nuit (`N`) | La lumière change, les torches éclairent |
| C7 | Accueil, « Autres parties d'exemple », « La Cloche du gué » : suivre le guide | Quatre étapes ; le tableau d'enquête a quatre cartes reliées |
| C8 | « Le Phare des brumes » : suivre le guide | Quatre étapes ; l'île sous la brume, les zones d'embuscade visibles du MJ |
| C9 | Accueil, « Essayer les sorts » : glisser le pion, toucher l'ennemi, composer un sort, fermer puis rouvrir | Le sort part du pion vers l'ennemi, qui ne bouge pas ; le sort composé est toujours là |

### D. Créer sa propre partie (PC)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| D1 | Créer une campagne, « Créer cette table et en être le MJ » | La table s'ouvre, vide |
| D2 | Gestionnaire de scènes (`S`) : créer une scène avec l'image de test | L'image devient la carte |
| D3 | Poser un mur (`W`), une porte (`D`), une lumière (`L`), un piège (`Shift + 1`) | Chacun apparaît ; `Ctrl + Z` les retire un par un |
| D4 | Poser une zone de feu (`5`) et un déclencheur (`9`) avec un message | Les zones apparaissent chez le MJ |
| D5 | Glisser l'image de test sur la carte, la tourner, la redimensionner, la cacher | Tout se fait sur place |
| D6 | Journal : créer une page partagée et une page pour le MJ seul | Les deux pages sont là |
| D7 | Campagne, « Bibliothèque » : garder une créature et la reposer | Elle revient avec ses valeurs |
| D8 | Campagne, « Tables aléatoires » : écrire trois lignes, tirer, « Montrer à la table » | La machine à sous tourne et s'arrête sur le résultat |

### E. Rejoindre avec un vrai téléphone, même Wi-Fi (TÉL)

Utilise la campagne du bloc D. Procédure détaillée : [Créer et rejoindre une partie](JOUER-ENSEMBLE.md).

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| E1 | PC : Campagne, « Inviter », copier le lien. L'ouvrir sur le téléphone | L'accueil s'ouvre avec l'invitation remplie |
| E2 | « Rejoindre la table », puis créer un héros | Le héros apparaît chez le MJ |
| E3 | Rouvrir le même lien d'invitation en navigation privée | Refus clair : le lien ne sert qu'une fois |
| E4 | Fermer l'onglet du téléphone, rouvrir l'adresse | Même place et même héros, sans nouveau lien |
| E5 | Verrouiller le téléphone une minute, puis le rouvrir | La partie se reconnecte seule |
| E6 | Couper puis rallumer le Wi-Fi du téléphone | Coupure annoncée, puis reprise |

Si E1 échoue, regarde d'abord : pare-feu, Wi-Fi « invité », lien en `localhost`.

### F. Jouer au doigt (TÉL)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| F1 | Glisser son pion | Il suit le doigt, le MJ le voit bouger |
| F2 | Glisser à côté, pincer | La vue se déplace et zoome, sans zoomer la page entière |
| F3 | Pousser le pion contre un mur | Il est arrêté |
| F4 | Appui long sur la carte | Un signal lumineux apparaît chez le MJ |
| F5 | Onglet « Jeu » : lancer un d20 | Le dé 3D roule, même résultat sur les deux appareils |
| F6 | « Mes dés » : essayer les dix matières et les six plateaux, un lancer chacun | Chiffres lisibles partout, animation fluide, même dé et même plateau chez les autres |
| F6b | Avec un dé et un plateau choisis, lancer un jet privé | Dés de pierre, aucun plateau, aucun son ; rien chez les autres joueurs |
| F7 | « Charger le lancer » en `http://`, puis frotter les dés du doigt | Le message sur `https://` s'affiche et le frottement fonctionne |
| F8 | Écrire un message, puis chuchoter au MJ | Le chuchotement n'arrive qu'au MJ |
| F9 | Tourner le téléphone à l'horizontale, puis revenir | Rien n'est coupé ni inaccessible |
| F10 | Ouvrir le clavier dans le chat et dans la fiche | Le champ reste visible au-dessus du clavier |
| F11 | Parcourir tous les onglets avec le texte agrandi (« Aa ») | Aucun bouton coupé, tout se touche facilement |
| F12 | « Carte X » | Toute la table est prévenue, sans nom |

### G. Fiches, sorts et contenu 5E (PC et TÉL)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| G1 | PC : donner au héros une fiche « 5E minimal » ; la remplir sur le téléphone | Les valeurs apparaissent chez le MJ |
| G2 | TÉL : « Sorts et objets 5E », ajouter une épée longue avec + | Lignes « toucher » et « dégâts » prêtes à lancer |
| G3 | TÉL : ajouter une armure et un bouclier, puis décocher « Porté » | La classe d'armure se recalcule |
| G4 | TÉL : choisir un « Type de lanceur », ajouter Boule de feu, la lancer à un niveau supérieur, dépenser l'emplacement | Plus de dés, un emplacement en moins |
| G5 | TÉL : composer un « Nouveau sort », puis le lancer sur la carte | Même effet sur les deux écrans |
| G5a | TÉL : « Partir d'un sort connu », choisir Chaîne d'éclairs, l'ajouter, toucher trois cibles, « Retirer la dernière », « Lancer » | La foudre saute sur deux cibles, sur les deux écrans |
| G5b | TÉL : composer Esprits gardiens, le lancer, puis déplacer le pion | Les esprits suivent le pion |
| G5c | TÉL : lancer Boule de feu, Rayon de lune, Bouclier et Arme spirituelle à la suite | Fluide ; chaque sort se reconnaît |
| G5d | TÉL : composer Toile d'araignée, « Reste sur la carte » à 2 manches, la lancer. PC : lancer l'initiative, passer deux manches | Le sort reste, puis finit sur les deux écrans |
| G5e | TÉL : relancer la toile, appui long dessus, « Retirer » | Elle disparaît partout |
| G5f | PC : clic droit sur un sort posé, « Diminuer » la taille | Plus petit sur les deux écrans |
| G5g | TÉL : cinq sorts posés, déplacer et zoomer la carte pendant quelques minutes | Fluide ; le téléphone ne chauffe pas |
| G5h | TÉL : composer Pluie, glace, rupture, puis Nuage, insectes ; les lancer | Grêle, puis essaim ; fluide |
| G5i | PC : composer Lien, tentacules, entrave, puis Croissant, métal, tranchage ; viser un pion | Le fil relie les deux pions ; la lame balaie devant le héros |
| G5j | TÉL, son activé : une forme au choix avec Tentacules, Insectes, Cristal, Sable, Brume, Musique, Métal | Sept bruits différents, aucun désagréable |
| G5k | PC : retirer 3 PV puis 12 PV à une créature de 20 PV, la soigner, l'amener à 0. Regarder le TÉL | Coup, coup plus lourd, soin et chute se distinguent sans lire le chiffre |
| G5l | TÉL : lancer Boule de feu sur la créature ; PC : lui retirer aussitôt des PV | Une seule explosion, puis le chiffre ; pas de second coup |
| G5m | TÉL : « Aa », essayer l'intensité à 0, 50 et 100 %, puis la secousse à 100 % ; relancer Boule de feu | Le réglage se voit ; la carte reste facile à toucher |
| G5n | À plusieurs : lancer un soin, un projectile de glace et une explosion ; demander à chacun lequel est le plus fort | Les trois intensités se reconnaissent, aucune ne gêne |
| G5o | MJ : ouvrir un pion, « Métamorphose », choisir une créature 5E, transformer, puis lui retirer plus de PV que n'en a la forme | L'image, le nom et la taille changent sur chaque écran ; le surplus touche les vrais PV et le pion reprend sa forme |
| G5p | MJ : « Permettre une forme » sur la fiche d'un héros. Joueur (TÉL) : la prendre, puis « Reprendre sa forme » | Le joueur ne voit que les formes permises ; tout redevient comme avant |
| G5q | MJ : ouvrir un sort posé, « Déplacer », choisir une autre place ; pivoter un mur. Le refaire au téléphone (TÉL) | Le sort glisse sur chaque écran et garde ses manches ; le doigt vise sans gêne, « Poser ici » valide |
| G5r | TÉL : composer Toile d'araignée, la lancer. PC : retirer 26 PV à ce héros, puis répondre « Rompre » | Marque sur le pion ; « DD 13 » sur les deux écrans, sans gêner la carte ; le sort s'efface partout |
| G6 | PC : « Contenu 5E », poser trois créatures | Trois pions, chacun avec ses PV |
| G7 | PC : « Préparer une rencontre », poser cachée aux joueurs | Difficulté affichée ; pions visibles du MJ, absents du téléphone |
| G7b | PC : « Combat de boss », Brasecime, « Créer son arène », l'ouvrir, lancer l'initiative, annoncer « Souffle des braises » | Les héros arrivent à l'entrée ; la zone se hachure sur le TÉL ; derrière un pan de mur, on est à l'abri |
| G7c | PC : au tour suivant du boss, « Résoudre », régler les PV de chaque héros, « Appliquer ». Puis 100 dégâts au boss | Flammes et dés sur les deux écrans, PV justes ; phase 2, surplus affiché au MJ seul |
| G7d | TÉL en MJ : même combat avec le Gardien depuis « Diriger » ; le frapper de face, puis de côté | Dégâts réduits de moitié de face, entiers sur le flanc ; le panneau se lit et se touche sans gêne |
| G7e | À plusieurs : un combat complet en Standard, noter sa durée et les héros à terre | Difficulté ressentie notée : les chiffres ne sont pas encore éprouvés |
| G7f | PC : « Assembler un lieu », poser trois salles, ouvrir une entrée, une porte entre deux salles, créer puis ouvrir la scène de nuit | Les héros arrivent à l'entrée ; murs et portes collent au dessin ; les feux éclairent ; aucune note sur le TÉL |
| G7g | PC : « Ajouter à la scène ouverte », viser un mur puis un endroit libre, cliquer, `Ctrl + Z` | Refus expliqué sur le mur ; les salles arrivent sur le TÉL, puis disparaissent d'un coup |
| G7h | PC : poser un ogre et un dragonnet rouge, lancer l'initiative, cliquer sur l'ogre, « Massue », cliquer sur un héros | L'attaque part aussitôt sur le PC et le TÉL ; dé au-dessus du héros ; si touché, PV à régler sur le PC seul |
| G7i | PC : « Souffle de feu » du dragonnet, viser, puis passer les tours jusqu'au sien | « ! » visible sur le TÉL, sans le nom de l'attaque ; le souffle part seul à son tour |
| G7j | TÉL (joueur) : lancer l'attaque puis les dégâts d'une arme de sa fiche | Panneau du MJ : ennemi, CA, dégâts ; cliquer sur un autre ennemi change la cible ; « Appliquer » retire les PV |
| G7k | TÉL en MJ : assembler deux salles, tourner la seconde, les ajouter à la carte | Tout tient dans l'écran ; le doigt place le cadre, « Ajouter ici » valide |
| G7l | PC : fiche d'attaque d'un monstre, « Créer une attaque » : changer la cible, l'animation et le type, enregistrer, puis la lancer sur un héros | L'aperçu suit chaque réglage et ne se voit pas sur le TÉL ; l'attaque est en tête, « à vous » ; elle se voit sur le TÉL une fois lancée |
| G7m | PC : « Combat de boss », « Mes boss », composer un boss à trois phases, le poser, l'amener à chaque phase. L'exporter puis l'importer | Trois jauges sur le TÉL, sans chiffre ; le nom de ses autres attaques n'y apparaît jamais ; le fichier revient à l'identique |
| G7n | TÉL en MJ : « Copier et modifier » Brasecime, changer le type de son souffle, enregistrer | Tout se lit et se touche sans gêne ; le souffle change de couleur dans l'aperçu |
| G7o | PC : Roncevieille, « Créer son arène », initiative, « Semailles funestes » sur deux cases. TÉL : à son tour, héros à côté, toucher un bourgeon, « Couper le bourgeon » | Cercles de danger visibles sur le TÉL ; le bourgeon coupé disparaît partout, un second est refusé ce tour-ci |
| G7p | PC : au tour suivant du boss, « Faire éclore » le bourgeon restant, régler les PV | Un seul dé par héros pris dans la zone ; animation sur les deux écrans |
| G7q | PC : Liche du Sablier, « Cadran noir », résoudre au tour suivant, puis « Déclencher l'écho » un tour plus tard | Empreinte et sablier au sol ; l'écho frappe les mêmes cases, une seule fois |
| G7r | PC et TÉL : lancer une attaque de héros, une de monstre et une de boss | Le nom de l'attaque s'affiche sur les deux écrans, plus grand pour le boss, sans gêner les clics |
| G7s | PC : Brise-Fer, « Créer son arène », initiative, « Charge furieuse » vers un poteau, résoudre au tour suivant, puis 10 dégâts au boss | Le poteau se brise sur les deux écrans ; un cercle pointillé montre l'arrêt ; le boss perd 15 PV, une seule fois |
| G7t | PC : Hydre des Eaux mortes. TÉL : toucher une tête, lancer les dés. PC : appliquer 12 PV. TÉL : au tour suivant, héros à côté, « Neutraliser » | Le panneau du MJ propose cette tête ; les PV du corps ne bougent pas ; la tête ne repousse plus |
| G7u | PC en MJ : « Créer un héros », le confier au joueur du TÉL | Le héros apparaît sur le TÉL ; le nom du MJ ne change pas |
| G7v | TÉL : créer un héros 5E, régler Force à 16, « Envoyer au MJ ». PC : « Accepter ». TÉL : régler Force à 20 | Force 16 passe seule ; Force 20 reste « En attente du MJ », avec « de 16 à 20 » sur le PC |
| G7w | TÉL : ajouter un objet, puis un pouvoir. PC : refuser le premier, accepter le second | Rien n'arrive sur la fiche avant la réponse ; le TÉL annonce chaque réponse |
| G7x | PC : lancer l'initiative. TÉL : à son tour, attaquer trois fois, puis une fois au tour d'un monstre | Action, action bonus, puis demande ; hors du tour, demande de réaction ; un clic du MJ sur le compteur rend l'action |
| G7y | PC : couper les deux réglages de campagne, puis TÉL : ajouter un objet | L'objet arrive aussitôt |
| G7z | TÉL : composer un « Mur de feu » et le poser. PC en combat : faire traverser un monstre, puis appliquer les PV | Le dé se lance seul ; « Sort posé : Mur de feu » propose les dégâts ; une seule fois par tour |
| G7za | PC : lancer « Toile d'araignée » d'un mage sur le héros du TÉL | Le périmètre de déplacement du TÉL diminue de moitié |
| G7zb | PC : troll, « Attaques multiples », cliquer sur un héros | Trois attaques l'une après l'autre sur les deux écrans, puis un seul panneau de PV avec le total |
| G7zc | PC : créer une attaque « 1 par jour », la lancer, puis « Nouveau jour » | « Reste 0 sur 1 », attaque grisée, puis rendue |
| G7zd | PC : « Assembler un lieu », « Dessiner une salle ». Tracer un mur qui coupe le nord, l'ouvrir, poser trois meubles et un feu, enregistrer | Croix rouge au nord, puis plus rien ; la salle est en tête du catalogue |
| G7ze | PC : la raccorder à la Forge, créer la scène de nuit, l'ouvrir, pousser un héros contre un mur dessiné | Le héros est arrêté ; le feu éclaire ; le TÉL ne montre ni nom de salle ni note |
| G7zf | TÉL en MJ : « Dessiner une salle » au doigt, déplacer un meuble, « Annuler le geste » | Le doigt trace sans faire défiler la page ; tout tient dans l'écran |
| G7zg | PC : enregistrer la salle dans un fichier, la supprimer, l'importer, puis « Repartir de ce plan » sur l'ancienne scène | La salle revient à l'identique ; l'ancien lieu l'a gardée |
| G7zh | PC : assembler le Labyrinthe de miroirs et le Quai, créer la scène, l'ouvrir. TÉL : avancer le héros vers un miroir, puis vers l'eau, puis sur un ponton | Arrêté par le miroir et par l'eau ; il marche sur le ponton |
| G7zi | PC : « Dessiner une salle », poser de l'eau, une barque dessus, une tente et un miroir | La barque se pose sur l'eau ; les quatre se déplacent et se retirent |
| G7zj | PC : assembler la Citerne et la Galerie des caches, porte verrouillée entre les deux. Relier une vanne à cette porte, remplir un coffre, créer la scène, l'ouvrir. TÉL : approcher le héros, toucher la vanne, « Actionner » | La demande arrive sur le PC ; « Accepter » ouvre la porte sur les deux écrans, avec un son |
| G7zk | TÉL : toucher le coffre, « Ouvrir le coffre ». PC : accepter | Le contenu s'affiche seul sur le TÉL, pas avant |
| G7zl | PC : clic droit sur une trappe, « Choisir sur la carte », « Un joueur, librement ». TÉL : descendre | Seul ce héros part ; la vue du TÉL le suit ; le PC reçoit un message |
| G7zm | PC : assembler la Chambre aux statues tournantes, porte verrouillée à l'ouest, la relier sous « Énigme », ouvrir la scène. TÉL : lire un socle de près, puis tourner une statue | L'indice s'affiche de près seulement ; la demande arrive une seule fois |
| G7zn | TÉL : tourner les statues d'après les quatre indices | Son de réussite, la porte s'ouvre, le PC reçoit un message |
| G7zo | PC : même chose avec le Labyrinthe de miroirs, « Un joueur, librement ». TÉL : tourner les miroirs | Le rayon change de chemin sur les deux écrans ; au cristal, la porte s'ouvre |
| G7zp | PC : clic droit sur une dalle de la Salle des dalles, changer la solution et un indice, « Enregistrer » | Les autres indices suivent la nouvelle solution, le vôtre reste |
| G7zq | PC : assembler quatre salles reliées, « Peupler tout le lieu », cocher « Embuscade » sur l'une, créer et ouvrir la scène | Nombre et difficulté sur chaque salle du plateau ; aucun monstre sur un meuble |
| G7zr | TÉL : ouvrir la porte d'une salle peuplée, puis entrer dans l'embuscade | Les monstres de la première se voient ; rien dans la seconde |
| G7zs | PC : clic droit sur un monstre caché, « Révéler la salle », puis « Combat avec la salle » | Toute la salle apparaît sur le TÉL et entre dans l'initiative ; les salles non vues n'y sont pas |
| G7zt | PC : clic droit sur un coffre, « Remplir au hasard », enregistrer. TÉL : ouvrir, « Prendre », puis « Tout prendre » | Tout arrive dans le sac ; « Le coffre est vide. » ; le PC reçoit un message |
| G7zu | PC : poser deux bandits et un loup, mettre leurs PV à 0 jusqu'à voir « Butin à valider ». TÉL : regarder la carte | Le loup ne propose rien ; rien ne change sur le TÉL |
| G7zv | PC : « Changer », puis « Laisser aux héros ». TÉL : approcher, toucher le pion marqué d'un sac, « Prendre » | Le butin arrive dans le sac du héros ; le PC reçoit un message |
| G7zw | PC : retirer un bandit dont il reste du butin | Un sac ouvert le remplace ; Ctrl + Z rend le pion |
| G7zx | PC : clic droit sur un monstre debout, « Butin », « Ce que je prépare ici », enregistrer, puis 0 PV | Votre liste est proposée, pas un tirage |
| G7zy | PC : deux héros en fiche 5E, un combat, mettre deux loups à 0 PV, terminer le combat | « Expérience à valider » donne le total et la part de chacun ; rien sur le TÉL |
| G7zz | PC : « Changer », décocher un loup, « Partager les PX » | Le total baisse ; le TÉL reçoit la part dans le journal |
| G7za2 | PC : donner 300 PX à un héros de niveau 1, « Monter de niveau » | Niveau 2, PV et dés de vie augmentés ; le TÉL affiche le niveau |
| G7zb2 | PC : « Repos », 2 dés de vie pour un héros blessé, terminer, puis « Repos long » | Il récupère des PV et perd 2 dés, puis tout revient |
| G7zc2 | PC : « Marchands », un nom, « Armes et armures », changer un prix, « Poser le marchand » | Un pion marqué d'une pièce est sur la carte |
| G7zd2 | TÉL : toucher le marchand de loin, puis à côté ; acheter une dague | Refusé de loin ; à côté, les pièces baissent et la dague est dans le sac |
| G7ze2 | TÉL : « Vendre », proposer une épée. PC : changer le prix, accepter | Le héros reçoit le prix du MJ ; l'épée est en vente chez le marchand |
| G7zf2 | PC : « Ouverte à toute la table », puis « Fermée » | Le TÉL affiche « Boutiques ouvertes », puis la fenêtre se ferme |
| G7zg2 | TÉL : inventaire, « Donner des pièces », 2,5 à un autre héros | Il reçoit 2 pièces d'or et 5 d'argent |
| G7zh2 | PC : « Assembler un lieu », « Donjon au hasard », Crypte, Grand, « Tirer un donjon » | 12 salles reliées, avec monstres, pièges et sans alerte |
| G7zi2 | PC : retirer une salle, puis « Tirer un donjon » | Une question protège le plan retouché |
| G7zj2 | PC : créer et ouvrir la scène. TÉL : actionner le levier, PC : accepter | La porte de la salle finale s'ouvre |
| G7zk2 | TÉL : traverser un passage piégé | Le piège se déclenche ; il n'était pas visible avant |
| G8 | PC : verrouiller une porte avec une difficulté. TÉL : la crocheter | La serrure tourne au doigt, tremble, casse ou s'ouvre |
| G9 | PC : exporter un sort et une table aléatoire, puis les importer | Les deux reviennent sans rien remplacer |

### H. Secrets du MJ (PC et TÉL)

Vérifie à chaque fois ce que montre le **téléphone du joueur**. Tout échec ici est bloquant.

| Test | À faire sur l'ordinateur | Attendu sur le téléphone |
| :--- | :--- | :--- |
| H1 | Cacher un pion | Il disparaît |
| H2 | Poser un piège et un déclencheur | Rien n'apparaît |
| H3 | Écrire une note du MJ et une page réservée | Rien n'apparaît |
| H4 | Faire un jet visible du MJ seul | Rien n'apparaît |
| H5 | Passer de nuit, torche éteinte | Les zones non éclairées restent masquées |
| H6 | Faire entrer le héros dans le déclencheur, puis sur le piège | Le message arrive, puis le piège se déclenche |

### I. Jouer par Internet (PC et TÉL)

**Demande l'accord de la personne d'abord.** La première ouverture télécharge le programme officiel de Cloudflare, et le trafic de la partie passe par Cloudflare.

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| I1 | PC : Campagne, « Jouer par Internet », « Ouvrir la table sur Internet » | Une adresse en `https://` s'affiche |
| I2 | PC : « Copier son lien » du joueur. TÉL : couper le Wi-Fi, ouvrir le lien en 4G ou 5G | Même place et même héros |
| I3 | TÉL : déplacer son pion et lancer un dé | Le MJ le voit sans attente gênante |
| I4 | TÉL : « Charger le lancer », secouer, s'arrêter | Les dés partent quand le téléphone s'arrête. Sur iPhone, l'autorisation est demandée |
| I5 | PC : « Couper l'accès » | L'adresse ne répond plus ; la table locale continue |

### J. Le téléphone comme second écran du MJ (TÉL)

Réutilise le téléphone du joueur dans une fenêtre de navigation privée, ou un autre appareil.

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| J1 | PC : Campagne, « Lier mon téléphone ». Scanner le QR code | Le téléphone devient MJ, sans participant de plus |
| J2 | « Diriger » : tour suivant, PV, états, pause | L'ordinateur suit aussitôt |
| J3 | Garder les secrets sur le téléphone, puis lancer un jet caché | L'ordinateur ne le montre pas, même rechargé |
| J4 | PC : ouvrir l'« Écran de table ». TÉL : le cadrer sur un pion, puis sur toute la carte | L'écran de table suit, sans secret |
| J5 | « Scènes » : changer de scène, mettre la pluie | Fondu au noir, nom du lieu, puis pluie partout |
| J6 | PC : retirer le téléphone de la liste des appareils | Il perd l'accès |

### K. Sons (à l'oreille)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| K1 | Campagne, « Sons » : ajouter les deux fichiers de test | Ils s'écoutent dans la fenêtre |
| K2 | Lancer la musique, puis le bruitage | On entend les deux ensemble, sur l'ordinateur et le téléphone |
| K3 | Régler, puis couper le son du téléphone seul | L'ordinateur continue |
| K4 | Passer à une autre musique avec un fondu | Pas de coupure sèche |
| K5 | Lancer plusieurs dés de matières différentes | Le choc change selon la matière, sans saturer |
| K5b | TÉL : dix coups de suite, puis ouvrir et fermer une porte ; régler « Sorts, coups et portes » | On s'entend toujours parler ; le réglage ne change pas la musique |
| K6 | « Tout couper » | Silence partout |

### L. Garder et retrouver sa partie (PC)

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| L1 | « Enregistrer la partie », fermer la fenêtre noire, relancer | Pions, fiches et journal sont intacts |
| L2 | Télécharger l'archive ZIP de la campagne, puis la restaurer | Une copie complète, avec images et sons |
| L3 | Supprimer cette copie, puis la reprendre depuis la corbeille | Elle revient |

### M. Ressenti après une demi-heure de jeu

Demande à la personne, une question à la fois :

- **M1.** Qu'avez-vous cherché sans le trouver ?
- **M2.** Qu'est-ce qui était lent, trop petit ou pénible au doigt ?
- **M3.** Le téléphone a-t-il chauffé ou perdu beaucoup de batterie ?
- **M4.** Un texte était-il difficile à comprendre ?

## 4. Fin

1. Compte les résultats : OK, échecs, à revoir, non testés.
2. Classe les problèmes du plus grave au plus léger.
3. Affiche à la personne : ce compte, les trois premiers problèmes et le chemin de `rapport-de-test.md`.
4. Vérifie que le rapport ne contient ni code, ni lien d'invitation, ni adresse personnelle.
5. Arrête le serveur que tu as lancé et vérifie que l'accès Internet est coupé.

## 5. Contre-essai de la v2.12.1

Écris les résultats dans un nouveau rapport, `rapport-contre-essai.md`, à la racine. Suis les règles et la préparation des parties 1 et 2.

### Les neuf corrections

| Test | Qui | À faire | Attendu |
| :--- | :--- | :--- | :--- |
| R1 | TÉL | Coucher le téléphone, ouvrir le panneau de table, toucher « Message » et écrire | Champ et « Envoyer » entiers, visibles avec et sans clavier |
| R2 | TÉL | Marcher sur un piège posé par le MJ | Le nom du piège, puis « déclenché » ; aucune difficulté affichée |
| R3 | PC | Navigateur neuf : « English » avant de noter le code, puis « C'est noté » et recharger | Le code reste, traduit ; il disparaît après « C'est noté » |
| R4 | PC et TÉL | Secrets gardés sur le téléphone lié, puis retirer ce téléphone | « Secrets masqués : aucun téléphone lié ne les montre. » ; « Réafficher ici » les rend |
| R5 | IA | Poser un piège caché et lire les messages reçus par le joueur | Aucun `map:trap_added` |
| R6 | PC | « Contenu 5E » : araignée géante, ogre et loup, sans bouger la vue | Trois pions côte à côte |
| R7 | PC et TÉL | Pion collé à une porte fermée : cliquer, puis toucher le centre de la porte | Elle s'ouvre, puis se ferme ; le pion ne bouge pas |
| R8 | PC | Passer de jour à nuit (`N`) | La carte s'assombrit un peu hors des lumières, tout reste lisible |
| R9 | PC | Poser une zone de flammes (`5`) | « Nouvelle zone de danger : [Flammes]. » |

### Ce qui n'a pas été confirmé la première fois

| Test | À faire | Attendu |
| :--- | :--- | :--- |
| R10 | F6 : lancer les dix matières de dés sur les six plateaux, regarder l'animation | Fluide sur le téléphone |
| R11 | K1 : écouter chaque fichier dans « Sons » | On entend le bon son |
| R12 | K6 : « Tout couper » | Silence sur les deux appareils |
| R13 | E6 : couper puis rallumer le Wi-Fi du téléphone | Coupure annoncée, puis reprise seule |
| R14 | I2 et I3 : lien de retour en 4G ou 5G, déplacer son pion, lancer un dé | Même place, même héros, sans attente gênante |
| R15 | I4 : secouer le téléphone par l'adresse en `https://` | Les dés partent à l'arrêt |

Finis par les questions M1 à M4. Pour R13 à R15, demande l'accord de la personne : elle peut les passer.

**Déjà vérifié, à ne pas noter comme un défaut :** une créature de la bibliothèque revient avec tous ses PV (D7) ; un lien de retour est refusé à qui joue aussi chez un autre MJ du même serveur (I2). Prends une personne qui ne joue qu'à cette table.
