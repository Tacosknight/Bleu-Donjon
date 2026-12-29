# Exploitation et sécurité

Ce document décrit les changements en cours. Les tests utilisent uniquement des campagnes synthétiques et des répertoires temporaires. Le parcours Chromium vérifie création MJ, invitation, forge du personnage, reconnexion, récupération d'identité, fin volontaire du tour avec `P`, restauration et export/import d'archive depuis l'interface. Il ne remplace pas une recette complète ni une revue exhaustive de sécurité.

## Limites de cette version de développement

- La migration hors ligne des anciens médias `/uploads` est limitée aux formats et chemins décrits ci-dessous.
- Journal des actions sélectionnées réservé au MJ ; certaines narrations automatiques sont masquées aux joueurs par prudence.
- Une seule instance écrivain par répertoire. Les commandes Socket.IO sont sérialisées ; les uploads HTTP restent un chemin distinct. Une erreur disque après renommage peut laisser un résultat durable incertain : ne pas supposer un rollback transactionnel.
- Projections et contrôles couverts par des régressions ciblées, pas par un audit exhaustif de tous les événements. Ne pas déployer cette refonte en production sans recette et sauvegarde préalable.
- Brouillard : les pixels d’une image déjà téléchargée ne sont pas confidentiels ; une information déjà révélée ne peut pas être retirée de la mémoire des joueurs.
- Images : le navigateur les garde sept jours dans son cache privé ; retirer une image ne l’efface pas chez un joueur qui l’a déjà vue.

## Déploiement

- Utilisez Node.js 24 pour reproduire la CI, installez avec `npm ci`, puis démarrez avec `npm start`. Copiez `.env.example` vers `.env` et adaptez ses valeurs.
- `DATA_DIRECTORY` désigne le répertoire privé contenant les campagnes, identités, sauvegardes et médias. Il vaut `./data` par défaut avec `server.js`. Limitez les droits d'accès, maintenez des sauvegardes chiffrées hors machine et testez leur restauration. Ne publiez ni ce répertoire ni `.env`.
- `ALLOWED_ORIGINS` contient les origines exactes autorisées, séparées par des virgules (par exemple `https://vtt.example.org`, sans slash final). Pour un accès distant, utilisez HTTPS et `SECURE_COOKIES=true` derrière une terminaison TLS correctement configurée. Les cookies Secure ne fonctionnent pas sur une connexion HTTP ordinaire.
- `ALLOW_LAN=true` (par défaut) accepte en plus une page servie par ce même serveur via une adresse privée : `localhost`, IP privées (10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, équivalents IPv6), noms `.local` ou sans domaine. Un site externe et un nom de domaine public restent refusés. Le trafic HTTP local n'est pas chiffré : réservez-le à un réseau de confiance, ou mettez `ALLOW_LAN=false`.
- `SECURE_COOKIES=true` empêche la session de fonctionner en HTTP, donc par une adresse du réseau local.
- Restreignez l'accès réseau aux personnes de confiance. La liste d'origines et les cookies ne remplacent pas une politique réseau, des mises à jour ou une revue de sécurité. Ne considérez pas les descriptions historiques du README comme des garanties de sécurité.

## Lanceur (v2.7)

- **Ce qu'il fait.** Il cherche Node.js 20.9 ou plus récent, sinon télécharge depuis `nodejs.org` la version fixée dans `scripts/launcher/node-runtime.txt`, vérifie son empreinte SHA-256 et la range dans `.runtime/`. Il crée `.env`, installe les dépendances de production, démarre le serveur et ouvre le navigateur.
- **Tout retirer.** Supprimez le dossier du projet, après avoir copié `data/`. Rien n'est installé ailleurs, sauf le cache de npm.
- **Mettre à jour.** Décompressez la nouvelle version à côté, puis copiez-y `data/` et `.env`, serveur arrêté.
- **Port occupé.** Le lanceur prend le premier port libre parmi les dix suivants et l'ajoute aux origines autorisées, pour cette fois seulement.
- **Sans navigateur.** `BLEU_DONJON_NO_BROWSER=1` empêche son ouverture.
- **Essai complet.** `node scripts/launcher/try-launcher.js`, sans dossier `.runtime`. La CI le fait sous Windows et Linux ; sous macOS, lancez-le à la main.
- **Changer de version de Node.js.** Remplacez la version et les six empreintes, lues dans `SHASUMS256.txt` sur `nodejs.org`.

## Docker

```sh
docker compose up -d --build
```

La table est sur `http://localhost:3000`, et sur `http://<adresse de la machine>:3000` depuis le réseau local. Les campagnes vivent dans le volume `campagnes`, monté dans `/data` ; reconstruire l'image n'y touche pas. Le processus tourne sans privilège, avec l'utilisateur 1000 : un dossier monté à la place du volume doit lui appartenir.

- **Adresse à partager.** Dans un conteneur, le serveur ne connaît pas l'adresse de votre machine. Le MJ ouvre la table par cette adresse, puis invite : le lien la reprend.
- **Réglages.** `ALLOWED_ORIGINS` et `SECURE_COOKIES` se lisent dans un fichier `.env` placé à côté de `compose.yaml`.
- **Sauvegarde.** Conteneur arrêté : `docker run --rm -v foundrylite_campagnes:/data -v "$PWD":/copie node:24-slim tar czf /copie/campagnes.tgz -C /data .` Le nom exact du volume s'affiche avec `docker volume ls`.
- **Nom du dossier.** Docker Compose nomme le volume d'après le dossier du projet : `FoundryLite` donne `foundrylite_campagnes`. Si vous renommez ce dossier, ajoutez `COMPOSE_PROJECT_NAME=foundrylite` au fichier `.env`, sinon la table s'ouvre sur un volume vide. Les campagnes restent dans l'ancien.
- **Ancien nom.** Le projet s'appelait Foundry Lite jusqu'à la v1.8. L'image se nomme maintenant `bleu-donjon` ; le service garde le nom `foundry-lite` dans `compose.yaml`, pour que la mise à jour remplace le conteneur existant. L'ancienne image s'efface avec `docker image rm foundry-lite`.
- **Données existantes.** Elles doivent être copiées dans le volume avant de créer une campagne.

## Rôles (v1.7)

| Rôle | Peut | Reçoit |
|---|---|---|
| Propriétaire | tout, dont les rôles et la suppression | tout |
| Co-MJ | tout le jeu, inviter, importer, restaurer, exporter | tout |
| Joueur | ses héros, dés, chat, enquête | ce que voient ses héros |
| Observateur | chat | ce que voit le groupe |
| Écran de table | rien | ce que voit le groupe, sans message, enquête ni inventaire |

- Un co-MJ voit tous les secrets, passés compris. Lui retirer ce rôle n'efface pas ce qu'il a déjà lu ou exporté.
- Un écran inscrit par lien le reste après un redémarrage : l'adresse `#ecran=<campagne>` suffit à le rouvrir dans le même navigateur.
- **Revenir à la v1.6.** Aucune commande, mais les observateurs et écrans y deviennent des joueurs, et un seul héros par joueur est pris en compte. Si un héros a été supprimé, la v1.6 confond les fiches : restaurez plutôt une sauvegarde antérieure.

## Appareils du MJ (v1.9)

- **Lier un téléphone.** Campagne, Lier mon téléphone, affiche un QR code valable deux minutes et une seule fois. Le téléphone reçoit la même identité, donc tous les droits du MJ : ne montrez pas ce code à l'écran partagé.
- **Adresse.** Le téléphone doit pouvoir joindre l'adresse du code. En HTTP, elle ne vaut que sur le réseau local.
- **Téléphone perdu.** Retirez-le dans la même fenêtre : il est déconnecté aussitôt.

## Secrets sur le téléphone (v1.10)

- **Activer.** Sur le téléphone lié, onglet Diriger, cochez « Garder messages privés, jets cachés et notes sur ce téléphone ». Un téléphone lié doit être ouvert à la table.
- **Effet.** Le serveur n'envoie plus ces éléments aux navigateurs du MJ qui ne sont pas liés par QR code. Le choix vaut pour cette campagne et ce MJ, pas pour les co-MJ. Les pions cachés et les pièges restent visibles sur l'ordinateur.
- **Téléphone éteint ou perdu.** Sur l'ordinateur, « Réafficher ici » rend tout, historique compris.
- **Revenir à la v1.9.** Aucune commande, mais les secrets réapparaissent sur l'ordinateur.

## Fiches et PNJ (v2.0)

- **Qui voit quoi.** La fiche d'un héros n'est envoyée qu'à son joueur et au MJ, jusqu'à ce que l'un d'eux coche « Montrer cette fiche à la table ». Nom, points de vie, énergie, portrait et attributs restent visibles de tous, comme avant. Un champ « Caché aux joueurs » n'est jamais envoyé, même au joueur de la fiche.
- **PNJ.** Invisibles tant que leur fiche n'est pas montrée. Si le MJ garde ses secrets sur son téléphone, l'ordinateur ne reçoit que les PNJ montrés.
- **Changer de modèle.** Les valeurs sans champ correspondant restent enregistrées et reviennent si l'on reprend l'ancien modèle. Changer le type d'un champ efface les valeurs illisibles.
- **Nouvelle table.** Seul « Bleu Donjon » est proposé aux joueurs au départ. Cochez les autres dans Campagne, Modèles de fiche, avant qu'ils créent leur héros.
- **Limites.** 40 modèles, 150 champs par modèle et 500 PNJ par campagne.
- **Revenir à la v1.11.** Aucune commande. Elle ignore modèles, valeurs et PNJ ; un héros créé avec un autre modèle y apparaît sans race ni classe. Une archive exportée depuis la v1.11 perd modèles et PNJ. Sauvegardez avant.

## Contenu 5E (v2.6)

- **Données.** `src/data/srd/fr.json` et `en.json`, fournis avec le projet : aucun téléchargement, tout marche hors ligne. Le navigateur reçoit environ 260 Ko, à la première ouverture seulement.
- **Attribution.** Elle s'affiche dans la fenêtre et figure dans `src/data/srd/LICENCE.md`. Gardez les deux si vous redistribuez le projet.
- **Créatures posées.** Ce sont des PNJ ordinaires : elles comptent dans les 500 de la campagne et partent dans ses archives.
- **Revenir à la v2.5.** Aucune commande. Les créatures 5E s'y affichent avec la fiche « Générique ».

## Langue (v2.5)

- **L'interface s'ouvre en anglais.** Le navigateur ne demande pas le français en premier. Accueil, « Français », ou bouton « Aa », « Language ».
- **Ajouter ou corriger un texte.** Écrivez le français dans le code avec `tr('…')` ou `` tr`… ${valeur}` ``, puis sa traduction dans `public/js/i18n/en.js`. `npm test` nomme les textes oubliés.
- **Journaux du serveur.** Ils restent en français.
- **Revenir à la v2.4.** Aucune commande.

## Tables aléatoires et groupes de pions (v2.4)

- **« Ce tirage n'est plus en mémoire. »** Les 20 derniers tirages s'effacent au redémarrage du serveur. Refaites-en un.
- **Un nom reste entre crochets dans le résultat.** Aucune de vos tables ne porte ce nom. Majuscules et accents ne comptent pas.
- **« Ces tables se renvoient l'une à l'autre. »** Retirez l'une des citations entre crochets.
- **Un écran n'a pas montré la machine à sous.** Il était en veille ou dans un autre onglet : le résultat est dans son journal.
- **Revenir à la v2.3.** Exportez d'abord la bibliothèque : la v2.3 refuse une archive qui contient des tables.

## Sorts et crochetage (v2.3)

- **« N'a pas de pion sur cette scène. »** Un sort part d'un pion : placez le héros ou le PNJ sur la carte.
- **Couper les sorts des joueurs.** Campagne, Réglages, « Laisser les joueurs lancer des sorts animés ». Le MJ garde les siens.
- **Porte verrouillée impossible à crocheter.** Clic droit (ou appui long) sur la porte, puis choisissez une difficulté sous « Crochetage ». Les portes d'avant la v2.3 restent à clé.
- **Trois crochets cassés hors combat.** Même fenêtre, « Redonner les essais ». Pour un coffre : ouvrez l'objet.
- **Revenir à la v2.2.** Aucune commande. Les sorts et les serrures n'y apparaissent pas.

## Dés 3D (v2.2)

- **Secouer ne fait rien.** Le navigateur n'ouvre le capteur de mouvement qu'à une adresse en `https://` (Tailscale ou Cloudflare, voir « Jouer à distance »). Sur `http://192.168…`, frottez les dés du doigt.
- **iPhone.** Il demande l'accès au mouvement à la première utilisation. En cas de refus, fermez l'onglet, rouvrez la partie et acceptez.
- **Pas de dés 3D.** Vérifiez « Mes dés », puis le bouton « Aa », Animations, et le réglage « réduire les animations » du téléphone. Un appareil sans WebGL 2 garde l'animation simple.
- **Dés saccadés.** Le rendu baisse seul sa finesse. Sinon : « Mes dés », « Mes jets seulement » ou « Coupés ».
- **Écran de table muet.** Les chocs suivent le volume des bruitages et la sortie choisie dans Diriger, Sons.
- **Revenir à la v2.1.** Aucune commande.

## Immersion : listes, scènes, météo, images (v2.1)

- **Préparer.** Campagne, Sons, « Nouvelle liste de lecture ». Puis Diriger, Scènes, « Régler » (téléphone), ou Gérer les scènes, « Ambiance » (ordinateur).
- **Jouer.** Diriger, Scènes, « Ouvrir » : musique, lumière et météo de la scène suivent partout. Après un redémarrage du serveur, « Lancer l'ambiance » relance la musique de la scène en cours.
- **Une liste reste sur le même morceau.** Sa durée est inconnue : ouvrez la partie sur un appareil du MJ, qui la mesure. Si ce navigateur ne lit pas le format, convertissez le fichier en MP3.
- **La météo saccade.** Elle réduit seule le nombre de gouttes. Sinon, bouton « Aa », Animations, « Coupées » : la météo devient une image fixe.
- **Images sur la carte.** Réduites à 2000 pixels de côté, 200 par scène au plus ; elles comptent dans `MEDIA_QUOTA_MB`. Une image n'est envoyée à un joueur que si son héros en voit une partie, et jamais si elle est cachée. Un joueur qui l'a déjà vue peut la garder dans le cache de son navigateur.
- **Revenir à la v2.0.** Aucune commande. Listes, ambiances et images posées sont ignorées ; exportez une archive avant, car une campagne modifiée puis enregistrée en v2.0 peut les perdre.

## Sons et musiques (v1.11)

- **Formats.** MP3 de préférence : tous les navigateurs le lisent. OGG n'est pas lu par tous les iPhone. 30 Mo et 200 sons au plus ; ils comptent dans `MEDIA_QUOTA_MB`, comme les images.
- **Rien ne s'entend.** Vérifiez dans l'ordre : la sortie choisie dans Diriger, Sons ; le bouton « Activer le son » ; l'icône de haut-parleur de l'appareil ; sur iPhone, l'interrupteur silencieux. Le téléphone lié du MJ est muet par défaut.
- **Deux appareils dans la même pièce.** Choisissez la sortie « Écran de table », sinon chaque appareil joue et le léger décalage s'entend.
- **Confidentialité.** Les joueurs ne reçoivent ni la liste ni les noms des sons, et ne peuvent lire un fichier qu'après l'avoir entendu.
- **Débit.** À distance, chaque participant télécharge la musique depuis votre machine : un MP3 de 5 Mo pour 5 joueurs représente 25 Mo d'envoi la première fois.
- **Revenir à la v1.10.** Aucune commande. Les sons restent sur le disque, sans être joués ; une archive exportée depuis la v1.10 ne les contient pas.

## Bibliothèque et journal (v1.9)

- **Bibliothèque.** Elle appartient à l'identité du MJ, pas à la campagne : perdre cette identité sans code de récupération la rend inaccessible. Son export est séparé de celui des campagnes.
- **Droits du journal.** Le serveur n'envoie ni titre, ni texte, ni image d'une page à qui n'y a pas droit. Une page déjà lue peut avoir été copiée : retirer un droit ne l'efface pas chez son lecteur.
- **Archive.** Elle contient le journal et ses notes du MJ, sans les droits individuels : ils sont à redonner après un import.
- **Revenir à la v1.8.** Elle ignore le journal, les déclencheurs et la visibilité par joueur : les pions réservés y apparaissent à tous. La bibliothèque des campagnes déjà ouvertes n'y est plus. Restaurez plutôt une sauvegarde antérieure.

## Politique de sécurité du navigateur

Chaque page est servie avec une `Content-Security-Policy` stricte : scripts, polices et connexions limités à ce serveur, aucun affichage dans un cadre. Les images d'autres sites restent permises pour les fonds de carte désignés par une adresse web. Un relais qui injecte ses propres scripts (statistiques, optimisation) les verra bloqués, sans effet sur la table.

## Jouer à distance (tunnel)

### En un clic

1. Sur l'ordinateur où tourne Bleu Donjon, ouvrez la table à l'adresse `http://localhost:3000`.
2. **Campagne**, **Jouer par Internet**, puis **Ouvrir la table sur Internet**.
3. **Inviter une nouvelle personne**, ou **Copier son lien** pour quelqu'un qui a déjà sa place.
4. Après la partie, **Couper l'accès**. Il s'arrête aussi quand vous fermez Bleu Donjon.

À savoir :

- **Le programme.** `cloudflared`, publié par Cloudflare sur GitHub, est rangé dans `DATA_DIRECTORY/relay`. Son empreinte SHA-256 est comparée à celle que GitHub publie pour ce fichier ; s'il diffère, il est effacé. Il est renouvelé après 120 jours. Pour le retirer, effacez ce dossier.
- **Vos données.** La partie passe par Cloudflare, qui déchiffre le trafic pour le relayer. Les fichiers de campagne restent chez vous. Les [conditions de Cloudflare](https://www.cloudflare.com/website-terms/) s'appliquent.
- **Le service.** Gratuit, sans compte, destiné aux essais, sans garantie de disponibilité, 200 requêtes à la fois au plus. L'adresse change à chaque ouverture.
- **Les liens personnels.** Un lien rend l'identité d'un joueur à qui l'ouvre : envoyez-le en privé. Il sert une fois, 24 heures au plus, et un nouveau lien annule le précédent. Redémarrer Bleu Donjon les annule tous.
- **Retirer la fonction.** `INTERNET_PLAY=false` dans `.env`.

Si l'accès ne s'ouvre pas :

- « port 7844 » : le pare-feu ou le réseau (école, entreprise, hôtel) bloque la sortie. Essayez un partage de connexion.
- « Cloudflare n'a pas encore publié votre adresse » : depuis la mi-décembre 2026, Cloudflare publie parfois les adresses neuves avec plusieurs minutes de retard ([signalement](https://github.com/cloudflare/cloudflared/issues/1835)). Attendez sans recommencer : le lien apparaît dès que l'adresse existe. Après 20 minutes, Bleu Donjon abandonne et le dit. Si vous jouez souvent à distance, [Tailscale](JOUER-ENSEMBLE.md#b-à-distance-sans-relais-public-tailscale) ou votre propre nom de domaine évitent cette attente.
- « Cet ordinateur ne la joint pas encore » : l'adresse est publiée, mais votre box ne la connaît pas. Bleu Donjon continue d'essayer pendant une douzaine de minutes ; vos joueurs peuvent déjà l'ouvrir.
- « antivirus » : autorisez `cloudflared` dans le dossier `relay`.

### Autres méthodes

En cas de doute, « Tester ce lien » dans la fenêtre d'invitation part du serveur, et « Tester ma connexion » sur l'accueil part de l'invité. Le serveur ne contacte que ses propres adresses et celles de `ALLOWED_ORIGINS`.

Les commandes ci-dessous viennent de la documentation des outils et n'ont pas été testées avec cette version ; vérifiez-les auprès de leur éditeur.

**Réseau privé (Tailscale)** — sans relais public ni réglage dans Bleu Donjon : suivez [Créer et rejoindre une partie](JOUER-ENSEMBLE.md#b-à-distance-sans-relais-public-tailscale).

**Tunnel lancé à la main (Cloudflare)** — utile avec votre propre nom de domaine : l'adresse ne change plus.

1. Lancez `cloudflared tunnel --url http://localhost:3000` et notez l'adresse `https://….trycloudflare.com`.
2. Dans `.env`, mettez `ALLOWED_ORIGINS=https://….trycloudflare.com` et `SECURE_COOKIES=true`, puis redémarrez Bleu Donjon. Ajoutez `GROUP_FILES=true` : la page part en moins de fichiers.
3. Le MJ ouvre lui aussi cette adresse, puis invite ses joueurs.

L'adresse gratuite change à chaque lancement du tunnel, et l'identité de chacun est liée à l'adresse : conservez les codes de récupération, ou utilisez un tunnel nommé avec votre domaine. L'adresse étant publique, arrêtez le tunnel après la partie.

## Identité et invitations

L'application utilise une identité sans compte traditionnel : une session est créée automatiquement et associée à un cookie. Le code de récupération est sensible : conservez-le dans un gestionnaire de secrets, ne le partagez pas et ne le publiez pas. Une récupération renouvelle le code et les sessions ; l'effacement des données du navigateur sans code de récupération peut empêcher de retrouver l'identité. Les invitations de salle passent par l'événement Socket.IO `room:invite` ; une invitation est un secret à transmettre de manière privée, pas une preuve d'identité indépendante. Le lien d'invitation place le code dans le fragment de l'adresse (`#…`), que le navigateur n'envoie pas au serveur et que la page retire aussitôt.

## Sauvegarde, export et migration

- Arrêtez proprement le serveur et sauvegardez ensemble tout `DATA_DIRECTORY`, y compris les identités, les fichiers de campagne, leurs sauvegardes et les médias. Vérifiez les permissions et testez une restauration dans un répertoire isolé. Les sauvegardes locales ne protègent pas d'une perte de la machine.
- L'archive ZIP (Campagne, Exporter) est autonome : `campagne.json`, `images/` et `sons/`. Elle ne contient ni le chat, ni les participants, ni les identités, ni les sauvegardes. Pour déplacer toute une installation, copiez plutôt `DATA_DIRECTORY`, serveur arrêté.
- Les anciens médias sous `/uploads` sont bloqués. L'outil de migration ci-dessous ne modifie pas les originaux ; conservez une sauvegarde indépendante.
- Les données legacy ambiguës ou limitées à la présence peuvent être refusées. Faites une copie avant migration et traitez les erreurs explicitement, sans remplacer un fichier illisible par une campagne vide.

## Fichiers des campagnes (v1.5)

```
data/
  campaigns/<nom>-<empreinte>/
    campaign.json      état actuel
    chat.jsonl         messages et jets, 5 000 au plus, en clair
    backups/           copies automatiques compressées (<heure>.json.gz)
  trash/               campagnes supprimées, effacées après 30 jours avec leurs images
  assets/              images de toutes les campagnes
  sounds/              musiques et bruitages (v1.11)
  library/             bibliothèque de chaque MJ et ses images (v1.9)
  identities.json      identités et sessions (sensible)
```

- **Migration.** Au premier démarrage, `rooms.json` est copié dans `backups/`, puis les campagnes sont écrites dans un dossier temporaire, relues, et mises en place par un seul renommage. En cas d'interruption, relancez le serveur : la migration reprend du début. `rooms.json` n'est jamais modifié, puis il est ignoré.
- **Mise à jour depuis un autre dossier.** Copiez l'ancien contenu de `data/` avant de créer une campagne. Si des campagnes v1.5 existent déjà, `rooms.json` est ignoré et un avertissement s'affiche au démarrage.
- **Campagne illisible.** Elle est laissée de côté et signalée au démarrage ; ses fichiers restent intacts et son nom réservé. Pour la réparer, serveur arrêté, décompressez une copie de `backups/` à la place de `campaign.json`.
- **Retour à la v1.4 ou antérieure.** Serveur arrêté, lancez la commande ci-dessous, puis relancez-la avec `--apply`. Elle réécrit `rooms.json` avec la progression actuelle et met `campaigns/` de côté. Le chat n'existe pas dans ces versions, et la v1.3 ignore en plus les zones explorées.

```sh
npm run campaign:rollback -- --data-directory /chemin/prive/vers/donnees
```

- **Avis de version.** Une fois par jour au plus, quand une page est ouverte, le serveur demande à `api.github.com` la dernière version publiée. Rien n'est envoyé sur les campagnes. `UPDATE_CHECK=false` coupe cette demande.
- **Cartes importées (v1.6).** Un fichier Universal VTT peut peser 96 Mo, compter 320 cases de côté, 5 000 murs et 500 lumières. Son image est réduite à 6 144 pixels de côté et compte dans l'espace de la campagne. Les données restent au même format : revenir à la v1.5 ne demande aucune commande, mais l'échelle des images calées et la grille y sont ignorées, donc murs et image ne coïncident plus.
- **Espace d'images et de sons.** `MEDIA_QUOTA_MB` fixe la limite par campagne (200 par défaut). L'espace utilisé s'affiche dans Campagne, Participants.

## Migration hors ligne des médias legacy

Arrêtez le serveur et tout autre processus utilisant les deux répertoires ; aucun verrou interprocessus n'est pris. Sauvegardez indépendamment le répertoire de données et les médias originaux, puis travaillez d'abord sur une copie isolée :

```sh
node scripts/migrate-legacy-media.js --data-directory /chemin/donnees --uploads-directory /chemin/public/uploads
```

Sans `--apply`, la simulation ne modifie aucun fichier. Examinez son résultat avant de relancer avec les mêmes arguments et `--apply`. La commande fonctionne avant ou après la migration v1.5, sauvegarde l'état précédent et conserve les fichiers source. Elle ne prend en charge que les références exactes `/uploads/asset-<nombre>-<nombre>.<extension>` et les images PNG, JPEG et WebP statiques valides. Les chemins ambigus, liens symboliques de fichiers, médias absents, images animées et autres formats sont refusés ; les limites de taille, pixels et quota s'appliquent. Une erreur pendant l'application peut laisser des médias orphelins : l'opération n'est pas transactionnelle ; inspectez les fichiers et sauvegardes avant toute nouvelle tentative.

## Rattachement hors ligne d'une campagne legacy

Arrêtez le serveur et tout autre processus utilisant ce répertoire pendant toute l'opération. Aucun verrou interprocessus ne garantit cette exclusion. Sauvegardez auparavant tout le répertoire et vérifiez le nom exact de la campagne et l'identifiant de l'identité dans `identities.json` (fichier sensible, ne partagez pas son contenu). Dans une copie isolée, lancez d'abord :

```sh
npm run campaign:admin -- --data-directory /chemin/prive/vers/donnees --campaign 'Nom de campagne' --identity 'identifiant-existant'
```

La simulation est strictement en lecture seule. Après vérification, relancez avec les mêmes arguments et `--apply` pour enregistrer. La commande refuse toute campagne contenant déjà un champ `access`, même vide ou invalide ; elle ne transfère jamais une propriété existante. Elle ajoute le propriétaire comme MJ, sans rattacher automatiquement les personnages ou joueurs existants. L'état précédent est copié dans `backups/` avant remplacement ; conservez également votre sauvegarde indépendante. Les documents invalides ou ambigus sont refusés. Cette opération ne migre pas les médias legacy.

## Intégration serveur

L'API programmatique impose un répertoire de données explicite. Elle ne lance pas elle-même l'écoute :

```js
const { createServer } = require('./src/createServer');
const instance = await createServer({
  dataDirectory: '/chemin/prive/vers/donnees',
  allowedOrigins: ['https://vtt.example.org'],
  secureCookies: true
});
instance.server.listen(3000);
// À l'arrêt, attendre instance.close() et traiter son éventuel rejet.
```

L'objet retourné expose `server`, `services` et `close` (ainsi que `app` et `io`). Utilisez un répertoire temporaire dédié pour chaque test, jamais les données de production. Les accès concurrents par plusieurs processus au même répertoire ne sont pas coordonnés par cette API.

## English

The storage, identity and media changes are in progress. Synthetic Chromium tests cover campaign creation, invitation, character creation, reconnect, voluntary turn completion with P, and restoration. These are targeted regressions, not a complete acceptance or security audit. Since v1.5 each campaign has its own directory, a self-contained ZIP archive (scenes, heroes, settings, journal and images) can be exported and restored, and `npm run campaign:rollback` returns to the v1.4 format; an offline legacy media migration tool is available with the limitations described above. Use Node 24, `npm ci`, and `npm start`. Configure a private `DATA_DIRECTORY`, exact comma-separated `ALLOWED_ORIGINS`, and HTTPS with `SECURE_COOKIES=true`. Keep encrypted off-host backups of the entire data directory, including identities and assets, and test restores in isolation.

There are no traditional accounts: a session cookie is created automatically. Protect the recovery code and share `room:invite` invitations privately. Neither cookies nor origin checks alone make an internet-facing deployment safe.

Legacy `/uploads` access is blocked. Stop all processes, independently back up data and originals, and run the offline migration tool in dry-run mode before considering `--apply`; it supports only the paths and static image formats documented above and is not transactional. Legacy presence-only or ambiguous records may be rejected. The programmatic `createServer({ dataDirectory, allowedOrigins, secureCookies })` requires an explicit data directory and returns `server`, `services` and an async `close()`; call `server.listen()` yourself and await `close()` on shutdown. Do not point tests at production data or share a data directory between concurrent server processes.
