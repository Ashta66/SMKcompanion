# SMK Companion

Assistant web compagnon pour le jeu communautaire de Yotoycarred (Twitch / Kick).

## Objectif

Centraliser les connaissances du jeu pour :
- suivre les quêtes et leur progression ;
- cataloguer les commandes de chat et leur niveau de vérification ;
- consigner les réponses observées et les tests ;
- analyser les VOD et captures d'écran ;
- préparer, dans une phase ultérieure, une connexion aux chats Twitch et Kick.

## État du projet

Prototype initial en cours de préparation.

### Règles de fiabilité
- Une commande n'est **confirmée** que si son effet est observé en jeu.
- Les hypothèses restent explicitement marquées comme telles.
- Une absence de réponse ne prouve pas qu'une commande est invalide.
- Aucun message n'est envoyé automatiquement dans Twitch ou Kick à ce stade.

## Démarrage

L'application sera conçue pour fonctionner comme une application web statique, sans serveur ni clé API pour les fonctions locales.

## Sécurité
Ne jamais ajouter de jeton OAuth, clé API, mot de passe ou secret dans le dépôt. Les intégrations de chat seront ajoutées séparément, avec authentification et limites de débit adaptées.


## Connexion des chats (première intégration)

Une page dédiée est disponible : [Connexion Twitch / Kick](./chat.html).

### Twitch
- OAuth PKCE sans Client Secret dans le navigateur.
- Autorisation minimale demandée : `user:read:chat`.
- Lecture via EventSub WebSocket (`channel.chat.message`).
- Le compte autorisé doit pouvoir rejoindre le chat de la chaîne observée.

### Kick
- OAuth 2.1 avec PKCE.
- L'échange du code passe par un Cloudflare Worker afin de protéger le Client Secret.
- Configuration et déploiement : [worker/README.md](./worker/README.md).
- **La réception du chat Kick en direct reste à finaliser** : l'abonnement officiel aux événements et son endpoint de réception doivent être implémentés et testés avant d'annoncer cette fonction comme disponible.

### Sécurité et limites
- Lecture seule : aucun scope d'écriture de chat n'est demandé.
- Les jetons de session sont conservés dans `sessionStorage`, pas dans le dépôt.
- Aucun Client Secret ou jeton ne doit être commité.
- Les flux de chat ne sont pas analysés par cette conversation en arrière-plan ; l'observation se fait dans la page ouverte par l'utilisateur.
- Les commandes, réponses et indices détectés automatiquement restent des observations à vérifier, pas des faits confirmés.
