# Créer et rejoindre une partie

[Accueil](../README.md) · [Guide complet](GUIDE.md) · [Exploitation et sécurité](OPERATIONS.md)

Une seule personne lance Bleu Donjon : le MJ. Les joueurs ouvrent un lien dans leur navigateur.

| Où sont vos joueurs ? | Suivez | Ils installent |
| :--- | :--- | :--- |
| Chez vous, même Wi-Fi | [Partie A](#a-même-wi-fi) | Rien |
| Ailleurs, sans relais public | [Partie B](#b-à-distance-sans-relais-public-tailscale) | Tailscale, gratuit pour un usage personnel |
| Ailleurs, le plus simple | [Partie C](#c-à-distance-en-un-clic) | Rien |

## Créer la partie (MJ)

1. Lancez Bleu Donjon : `start.bat` sous Windows, `start.command` sous macOS, `bash start.sh` sous Linux.
2. Le navigateur s'ouvre sur `http://localhost:3000`. Écrivez le nom de la campagne et votre pseudo.
3. Cochez **Créer cette table et en être le MJ**, puis validez.
4. Laissez la fenêtre noire ouverte, et l'ordinateur allumé, pendant toute la partie.

## A. Même Wi-Fi

**Le MJ**

1. Cliquez sur **Campagne**, puis **Inviter**.
2. Sous « Adresse du serveur », gardez l'adresse proposée. Elle ressemble à `http://192.168.1.20:3000`.
3. **Copier le lien**, puis envoyez-le à un joueur. Il faut un lien par personne : il sert une fois, pendant 24 heures.

**Le joueur**

1. Connectez-vous au même Wi-Fi que le MJ.
2. Ouvrez le lien, choisissez un pseudo, puis **Rejoindre la table**.
3. La fois suivante, rouvrez la même adresse avec le même navigateur : votre place vous attend, sans nouveau lien.

## B. À distance, sans relais public (Tailscale)

Tailscale relie vos ordinateurs comme s'ils étaient sur le même Wi-Fi, par une liaison chiffrée. Votre table n'a aucune adresse publique, et l'adresse reste la même d'une séance à l'autre. En échange, chaque joueur crée un compte et installe l'application.

**Le MJ, une seule fois**

1. Créez un compte et installez [Tailscale](https://tailscale.com/download) sur l'ordinateur où tourne Bleu Donjon. Connectez-vous.
2. Ouvrez la page [Machines](https://console.tailscale.com/admin/machines) de Tailscale. Dans le menu de votre ordinateur, choisissez **Share**.
3. Onglet **Copy invite link**, puis **Copy share link**. Envoyez un lien Tailscale à chaque joueur, en privé.

**Le joueur, une seule fois**

1. Créez un compte Tailscale, installez l'application et connectez-vous.
2. Ouvrez le lien Tailscale reçu, puis acceptez le partage.

**À chaque séance**

1. Tout le monde active Tailscale. Le MJ l'active avant de lancer Bleu Donjon.
2. MJ : **Campagne**, **Inviter**. Sous « Adresse du serveur », choisissez celle qui commence par `http://100.`, puis envoyez le lien à chaque nouveau joueur.
3. Joueur : ouvrez le lien. Aux séances suivantes, rouvrez simplement la même adresse.

Ces étapes viennent de la [documentation de Tailscale](https://tailscale.com/kb/1084/sharing), lue en décembre 2026. Elles n'ont pas été essayées avec un vrai groupe. Son offre gratuite est réservée à un usage non commercial.

## C. À distance, en un clic

**Campagne**, **Jouer par Internet**, **Ouvrir la table sur Internet**. Facultatif : rien n'est téléchargé ni ouvert sans ce clic. La partie passe par le relais gratuit de Cloudflare, et l'adresse change à chaque ouverture. [Limites et dépannage](OPERATIONS.md#jouer-à-distance-tunnel).

## Ça ne marche pas

- **La page ne s'ouvre pas chez le joueur.** Sur l'ordinateur du MJ, autorisez Node.js dans le pare-feu, pour les réseaux privés.
- **Le lien commence par `http://localhost`.** Il ne marche que sur l'ordinateur du MJ. Choisissez une autre adresse dans la fenêtre d'invitation.
- **« Invitation invalide » ou expirée.** Le lien a déjà servi ou a plus de 24 heures. Envoyez-en un nouveau.
- **Même Wi-Fi, mais rien ne répond.** Les réseaux « invités » isolent souvent les appareils. Utilisez le Wi-Fi principal.
- **Tailscale : l'adresse en `100.` ne répond pas.** Tailscale peut donner au joueur une autre adresse pour votre ordinateur. Il la lit dans son application : il remplace alors le début du lien, et garde tout ce qui suit `:3000`.
