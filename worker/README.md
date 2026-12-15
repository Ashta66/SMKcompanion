# Passerelle OAuth Kick — SMK Companion

Cette passerelle garde le **Client Secret Kick hors du dépôt GitHub et du navigateur**. Elle n'envoie aucun message de chat.

## Déploiement gratuit sur Cloudflare Workers

1. Crée un Worker depuis le tableau de bord Cloudflare.
2. Copie le contenu de `kick-auth.js` dans son éditeur.
3. Dans **Settings → Variables and Secrets**, ajoute :
   - `KICK_CLIENT_ID` : Client ID de ton application Kick (secret ou variable).
   - `KICK_CLIENT_SECRET` : Client Secret Kick (**Secret**, pas variable en clair).
   - `ALLOWED_ORIGIN` : `https://ashta66.github.io`
   - `KICK_REDIRECT_URI` : `https://ashta66.github.io/SMKcompanion/chat.html` (doit correspondre exactement à l’URL enregistrée dans Kick)
4. Déploie le Worker et copie son URL HTTPS.
5. Dans SMK Companion → Connexion des chats, colle cette URL dans le champ Worker.

## Application Kick

Dans le portail développeur Kick, enregistre exactement comme Redirect URL :
`https://ashta66.github.io/SMKcompanion/chat.html`

Active les scopes nécessaires : `user:read` et `events:subscribe`. Le code demande uniquement ces autorisations. L'échange OAuth est effectué par le Worker via `/kick/token`.

## Limites de cette première version

- Le Worker échange le code OAuth et renvoie le jeton à la session du navigateur. Les jetons sont conservés dans `sessionStorage` uniquement et disparaissent à la fermeture de la session.
- Aucun jeton ni secret n'est journalisé.
- La lecture du chat Kick en direct n'est pas encore activée : elle demande la création et la validation de l'abonnement événementiel Kick et de son endpoint de réception. Ne pas remplacer cette étape par un endpoint ou un type d'événement supposé.
- Twitch est connecté directement via EventSub WebSocket avec `user:read:chat`. L'abonnement peut échouer si le compte lié ne peut pas rejoindre le chat de la chaîne.

## Sécurité

Ne jamais coller le Client Secret Kick dans GitHub, dans un champ du site ou dans une conversation. Ne pas activer `chat:write` : SMK Companion est en lecture seule.
