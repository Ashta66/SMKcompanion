# Passerelle OAuth Kick — SMK Companion

Cette passerelle conserve le **Client Secret Kick côté Cloudflare**. Ne jamais le placer dans GitHub, dans le navigateur ou dans une conversation.

## Configuration et déploiement

La configuration du Worker est versionnée à la racine du dépôt (`wrangler.toml`). Ainsi, un `wrangler deploy` lancé depuis la racine charge automatiquement les variables, la liaison KV et le contrôle du secret requis.

Depuis la racine du dépôt :

```bash
npx wrangler deploy
```

**Important :** ne pas coller le code dans l'éditeur rapide Cloudflare et ne pas déployer avec Wrangler sans ce fichier de configuration. Un déploiement sans configuration peut remplacer la version active par une version sans ses liaisons et provoquer l'erreur « Failed to fetch ».

Le secret `KICK_CLIENT_SECRET` doit rester configuré dans **Workers & Pages → smk-kick-auth → Settings → Variables and Secrets** avec le type **Secret**. Il n'est volontairement pas écrit dans `wrangler.toml` : la section `[secrets] required` force Wrangler à refuser un déploiement si ce secret n'est pas configuré, au lieu de publier une version incomplète. Les secrets existants sont conservés par `wrangler deploy`. Ne pas le supprimer. Si Cloudflare indique qu'il manque réellement, le rétablir avec :

```bash
npx wrangler secret put KICK_CLIENT_SECRET
```

Les valeurs non secrètes et la liaison KV sont déjà déclarées dans `wrangler.toml` :
- `KICK_CLIENT_ID`
- `ALLOWED_ORIGIN`
- `KICK_REDIRECT_URI`
- `KICK_CHAT_KV`

## Application Kick

Dans le portail développeur Kick, enregistre exactement comme Redirect URL :
`https://ashta66.github.io/SMKcompanion/chat.html`

Les autorisations demandées par l'application sont définies dans `chat.html`. L'échange OAuth est effectué par le Worker via `/kick/token`.

## Fonctionnement

- Le Worker échange le code OAuth et renvoie le jeton à la session du navigateur.
- Les jetons sont conservés dans `sessionStorage` uniquement et disparaissent à la fermeture de la session.
- Aucun jeton ni secret n'est journalisé.
- La lecture du chat Kick dépend de la validation de l'abonnement événementiel et de la réception des webhooks.
- Twitch est connecté directement via EventSub WebSocket.

## Sécurité

Ne jamais coller le Client Secret Kick dans GitHub, dans un champ du site ou dans une conversation. Ne jamais publier un Worker sans ses liaisons configurées.
