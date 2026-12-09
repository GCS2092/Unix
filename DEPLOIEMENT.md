# Deploiement : Render (API) + Vercel (site) + Cloudflare R2 (images) + Gmail (e-mails)

Ordre conseille : 1) R2, 2) Gmail, 3) PostgreSQL Render, 4) Web Service Render,
5) Background Worker Render, 6) Vercel, 7) DNS/domaine, 8) tests.
Ne jamais mettre une cle dans git : elles se collent dans les tableaux de bord (Render, Vercel) ou dans le .env local.

## Coût mensuel indicatif
- Cloudflare R2 : 0 $ (tier gratuit : 10 Go + 10M lectures/mois + ZERO frais d'egress — suffisant pour des années)
- Cloudflare DNS / proxy / SSL : 0 $
- Render Web Starter : ~7 $ | Background Worker Starter : ~7 $ | PostgreSQL Basic : ~7 $
- Vercel : 0 $ (Hobby, non commercial) ou ~20 $ (Pro, recommandé pour une activité commerciale)
- Total : ~21 $ (Vercel Hobby) a ~41 $/mois (Vercel Pro)
- Les plans gratuits Render (web + PG) ne sont PAS recommandes : cold start ~30 s et la base PG gratuite expire apres 30 jours.

## 1. Cloudflare R2 (images des pages de presentation et des formations)
Cloudflare est gratuit pour cet usage : 10 Go de stockage, 10M lectures/mois, et surtout aucun frais de sortie de donnees (contrairement a AWS S3). Le bucket reste prive : l'API sert elle-meme les images.
1. Cloudflare > R2 > Create bucket (par exemple unix-media).
2. R2 > Manage API tokens > Create API token, droit "Object Read & Write", limite a ce bucket.
3. Noter : Access Key ID, Secret Access Key et l'adresse https://<ID_COMPTE>.r2.cloudflarestorage.com.
4. Variables a coller dans Render (noms lus dans config/filesystems.php) :
   FILESYSTEM_DISK=r2
   R2_ACCESS_KEY_ID=
   R2_SECRET_ACCESS_KEY=
   R2_BUCKET=
   R2_ENDPOINT=https://<ID_COMPTE>.r2.cloudflarestorage.com
   (sans ces quatre cles, les images retombent sur le disque local, efface a chaque redeploiement)
5. Le bucket peut rester prive : l'API sert elle-meme les images.
6. Les images deja envoyees en local ne sont pas copiees sur R2 : les renvoyer depuis l'admin.

## 2. Resend (e-mails de verification et de decision) — CHOIX RECOMMANDE
Resend permet un expediteur professionnel @domaine.com (DKIM/SPF verifies), envoi par API HTTPS
(aucun port SMTP requis, donc compatible meme avec un plan Render gratuit), et 100 e-mails/jour
gratuits puis ~20 $/mois pour 50 000.
1. resend.com > compte > Domains > Add domain : entrer domaine.com.
2. Resend affiche les enregistrements DNS a creer chez le registrar :
   - TXT  resend._domainkey  (DKIM)
   - TXT  @  (SPF : "v=spf1 include:amazonses.com ~all")
   - Eventuellement un MX/TXT de tracking a ignorer.
3. Attendre la verification (quelques minutes a quelques heures), statut "Verified".
4. API Keys > Create : cle "Sending access", domaine restreint a domaine.com.
5. Variables (Render, Web + Worker) :
   MAIL_MAILER=resend
   RESEND_API_KEY=<la cle>
   MAIL_FROM_ADDRESS=commandes@domaine.com   (ou contact@ selon la boite d'envoi configuree)
   MAIL_FROM_NAME=BETCC
6. Tester : php artisan mail:test <votre-email> avec les memes identifiants en local.

## 2bis. Alternative : Gmail SMTP
Uniquement si Resend pose probleme. Sur Render payant les ports SMTP sont debloques :
MAIL_MAILER=smtp, MAIL_HOST=smtp.gmail.com, MAIL_PORT=587, MAIL_ENCRYPTION=tls,
MAIL_USERNAME=<adresse Gmail>, MAIL_PASSWORD=<mot de passe d'application 16 caracteres>,
MAIL_FROM_ADDRESS=<la meme adresse Gmail>, MAIL_FROM_NAME=BETCC.
Limites : ~500 e-mails/jour, expediteur @gmail.com (moins professionnel), mot de passe
d'application a regenerer si le compte change.

## 3. Render (API Laravel) — Blueprint
Le fichier `render.yaml` a la racine cree automatiquement :
- le Web Service `unix-api` (Docker, health check `/up`) ;
- le Background Worker `unix-worker` (`dockerCommand: sh docker/worker-start.sh`) ;
- la base PostgreSQL `unix-postgres` (plan `0.1c-256mb`, a adapter selon le trafic) ;
- un env var group `unix-shared` partage par les deux services.

Etapes :
1. Render > New > Blueprint, selectionner le depot Git contenant `render.yaml`.
2. Renseigner les valeurs marquees `sync: false` (APP_KEY, RESEND_API_KEY, cles R2, CinetPay, LiveKit, Bunny Stream, Anthropic, etc.).
3. Generer APP_KEY avec `php artisan key:generate --show`.
4. Remplacer `REPLACE-WITH-YOUR-VERCEL-DOMAIN` par le domaine Vercel dans APP_URL, FRONTEND_URL, SESSION_DOMAIN et SANCTUM_STATEFUL_DOMAINS.
5. Une fois le Web Service deploye, recuperer son URL `https://unix-api.onrender.com` et la coller dans `frontend/vercel.json` a la place de `REMPLACE-API.onrender.com`, puis redeployer Vercel.

Variables principales gerees par le Blueprint : APP_ENV=production, APP_DEBUG=false, APP_LOCALE=fr, QUEUE_CONNECTION=database, MAIL_MAILER=resend, PAYMENT_DRIVER=fake, FILESYSTEM_DISK=local.
APP_URL doit etre exacte : elle sert aux liens des e-mails et aux adresses des images.
CORS : inutile tant que Vercel relaie l'API (meme origine). Sinon, ajouter CORS_ALLOWED_ORIGINS=https://<ton-site>.vercel.app dans le groupe unix-shared.
Render n'a pas de runtime PHP : le Dockerfile a la racine construit l'API (docker/start.sh lance les migrations, puis Apache sur le port de Render).

## 3bis. Render : worker et taches planifiees
Le Blueprint inclut deja le worker. Il execute `queue:work` et `schedule:work` dans un seul service :
- expiration des reservations de stock chaque minute ;
- relances e-mails ;
- rappels live.
Sans ce service, les e-mails ne partent jamais et le stock reste bloque. Le plan `starter` est requis (pas de worker gratuit).

Coût indicatif pour demarrer en prod : Web Starter ~7 $ + Worker Starter ~7 $ + PostgreSQL 0.1c-256mb ~6 $
+ Vercel Pro ~20 $ (usage commercial) ≈ 40 $/mois. La base PostgreSQL `free` expire apres 30 jours : ne pas l'utiliser pour un site en production.

## 4. Vercel (site React)
Root Directory : frontend. Build : npm run build. Sortie : dist.
frontend/vercel.json relaie /api, /sanctum, /storage et /p vers Render, puis renvoie le reste vers index.html. Remplacer REMPLACE-API.onrender.com par l'adresse du service Render (sans https://), puis redeployer.
Variables (Vite les integre a la construction : redeployer apres chaque changement) :
   VITE_WHATSAPP_NUMBER=
VITE_WHATSAPP_NUMBER : numero international sans + ni espaces.

## 4bis. DNS et Cloudflare (domaine personnalise)
- domaine.com (+ www) -> Vercel ; api.domaine.com -> Render. SSL automatique des deux cotes.
- SESSION_DOMAIN=.domaine.com pour partager le cookie de session entre front et API.
- Cloudflare : DNS et proxy gratuits. Nuance : laisser Vercel en "DNS only" (nuage gris) pour
eviter les conflits CDN/SSL ; le proxy Cloudflare (nuage orange) peut etre active sur
api.domaine.com pour la protection DDoS, mais tester avant de le generaliser.

## 5. Tests apres deploiement
- /decouvrir ouvert directement dans un nouvel onglet (pas de 404).
- Inscription a une formation : l'e-mail de verification arrive.
- Image envoyee depuis Systeme > Pages de presentation : elle s'affiche et reste apres un redeploiement.
- Bouton WhatsApp present sur la boutique.

## 6. Notes
- En local, MAIL_MAILER=log : aucun vrai email n'est envoye pendant le developpement.
  Pour tester Resend en local : RESEND_API_KEY + MAIL_MAILER=resend dans le .env,
  puis php artisan mail:test <adresse>. Remettre log ensuite.
- Resend fonctionne par API HTTPS : pas de blocage de ports comme le SMTP.
  Le plan payant Render reste recommande pour le Worker et la base PG persistante.

## 7. Notifications push internes (optionnel, chantier a part)
Les notifications internes actuelles (cloche /etudiant/notifications) sont stockees en base
de donnees et fonctionnent sans service externe. OneSignal ajouterait du **web push**
(navigateur ferme, mobile) : SDK JS cote front + appels API cote backend + clés
ONESIGNAL_APP_ID / ONESIGNAL_REST_API_KEY. Gratuit jusqu'a ~10 000 abonnes.
Ce n'est PAS un simple reglage : prevoyez une session de developpement dediee.
Alternative plus legere si besoin : notifications PWA natives (deja partiellement
en place via vite-plugin-pwa) ou WhatsApp (deja integre pour les clients).