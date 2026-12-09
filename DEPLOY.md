# Déploiement et bascule de domaine

Objectif : une fois le nom de domaine acheté, la bascule se fait **uniquement** en changeant des variables d'environnement (Render + Vercel), sans modifier le code.

## Variables d'environnement

### Render (service `unix-api`, groupe `unix-shared` — voir `render.yaml`)

| Variable | Exemple prod | Rôle |
|---|---|---|
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | déjà dans le blueprint |
| `APP_KEY` | `base64:...` | `php artisan key:generate --show` |
| `APP_URL` | `https://api.VOTREDOMAINE.com` | URL de l'API (webhooks, URLs signées) |
| `FRONTEND_URL` | `https://VOTREDOMAINE.com` | liens dans les emails, CORS, suivi commandes |
| `SESSION_DOMAIN` | `.VOTREDOMAINE.com` | cookie de session partagé site ↔ API |
| `SESSION_SECURE_COOKIE` | `true` | cookie uniquement en HTTPS |
| `SESSION_SAME_SITE` | `lax` | compatible car les requêtes passent par les rewrites Vercel (même origine) |
| `SANCTUM_STATEFUL_DOMAINS` | `VOTREDOMAINE.com,www.VOTREDOMAINE.com` | domaines autorisés pour l'auth par cookie |
| `CORS_ALLOWED_ORIGINS` | *(vide)* | origines supplémentaires éventuelles, séparées par des virgules |
| `DB_CONNECTION` / `DB_URL` | `pgsql` / injectée par Render | base PostgreSQL |
| `QUEUE_CONNECTION` | `database` | file d'attente (traitée par `unix-worker`) |
| `FILESYSTEM_DISK` | `r2` | disque par défaut (les disques `r2`/`r2_public` sont choisis explicitement par `App\Support\FileStorage`) |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | jeton R2 du bucket | credentials S3 |
| `R2_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` | endpoint R2 |
| `R2_BUCKET` | `unix-private` | documents sensibles (jamais publics) |
| `R2_PUBLIC_BUCKET` | `unix-public` | images produits/pages/formations |
| `R2_PUBLIC_URL` | `https://cdn.VOTREDOMAINE.com` | domaine public du bucket `unix-public` ; vide = URL signée temporaire |
| `MAIL_MAILER` / `RESEND_API_KEY` / `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME` | `resend` / clé / `no-reply@VOTREDOMAINE.com` / `Unix` | emails |
| `PAYMENT_DRIVER` | `cinetpay` | `fake` en test, `cinetpay` en prod |
| `CINETPAY_API_KEY` / `CINETPAY_SITE_ID` / `CINETPAY_MODE` | clés / `LIVE` | paiement |
| `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | `wss://...` | cours en direct |
| `BUNNY_STREAM_API_KEY` / `BUNNY_STREAM_LIBRARY_ID` / `BUNNY_STREAM_SECURITY_KEY` | | vidéos enregistrées |
| `ANTHROPIC_API_KEY` (+ `AI_MAPPING_PROVIDER`, `AI_MAPPING_MODEL`) | | mapping IA à l'import (optionnel) |

### Vercel (projet frontend)

| Variable | Exemple | Rôle |
|---|---|---|
| `VITE_WHATSAPP_NUMBER` | `2250700000000` | numéro WhatsApp (format international sans `+`) |

Le frontend n'appelle pas l'API par URL absolue : les requêtes `/api`, `/sanctum`, `/storage`, `/p` sont réécrites vers Render par `frontend/vercel.json`. Pour la bascule domaine, il faut mettre à jour les destinations de `vercel.json` **une seule fois** avec `https://api.VOTREDOMAINE.com` (c'est le seul fichier frontend à toucher), ou utiliser une variable si Vercel le permet pour les rewrites (ce n'est pas supporté : les rewrites sont statiques).

## Procédure de bascule (une fois le domaine acheté)

1. **Cloudflare R2** : `unix-public` → Settings → Custom Domains → ajouter `cdn.VOTREDOMAINE.com`. Ne jamais activer l'accès public sur `unix-private`.
2. **Vercel** : ajouter `VOTREDOMAINE.com` et `www.VOTREDOMAINE.com` au projet frontend.
3. **Render** : ajouter le Custom Domain `api.VOTREDOMAINE.com` au Web Service `unix-api`, puis créer le CNAME demandé dans le DNS Cloudflare.
4. **Variables Render** (groupe `unix-shared`) :
   - `APP_URL=https://api.VOTREDOMAINE.com`
   - `FRONTEND_URL=https://VOTREDOMAINE.com`
   - `SESSION_DOMAIN=.VOTREDOMAINE.com`
   - `SANCTUM_STATEFUL_DOMAINS=VOTREDOMAINE.com,www.VOTREDOMAINE.com`
   - `R2_PUBLIC_URL=https://cdn.VOTREDOMAINE.com`
   - `SESSION_SECURE_COOKIE=true`
   Puis redéployer.
5. **`frontend/vercel.json`** : remplacer `https://unix-api-ewpj.onrender.com` par `https://api.VOTREDOMAINE.com` dans les 4 rewrites, commit, redéployer Vercel.
6. **Vercel** : vérifier `VITE_WHATSAPP_NUMBER`, redéployer.
7. **Resend** : vérifier le domaine (SPF, DKIM), puis `MAIL_MAILER=resend`, `RESEND_API_KEY`, `MAIL_FROM_ADDRESS`.
8. **CinetPay** : URL de notification → `https://api.VOTREDOMAINE.com/api/cinetpay/notify`.
9. **Test complet** : inscription, connexion (cookie), email reçu, envoi d'une image (publique) et d'un document (privé), paiement en sandbox.

## Notes techniques

- **Stockage** : `App\Support\FileStorage` centralise tout. Public → `r2_public` (bucket `unix-public`, URL `R2_PUBLIC_URL`, repli URL signée si vide) ; sensible → `r2` (bucket `unix-private`, jamais d'URL publique : stream authentifié ou `temporaryUrl`). Sans variables R2, repli automatique sur `public`/`local` — le dev local continue de marcher.
- **Web → Worker** : les fichiers d'import transitent par le disque privé (R2 en prod), donc visibles par le worker Render qui n'a pas le même disque local.
- **CSRF** : les routes `/api/*` (dont `cinetpay/notify`) ne sont pas soumises au CSRF ; l'auth cookie passe par `/sanctum/csrf-cookie`, couvert par CORS `supports_credentials`.
- **Proxy** : `trustProxies('*')` est actif — Render termine le HTTPS, Laravel voit le bon schéma.
