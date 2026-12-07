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

## 3. Render (API Laravel)
Variables : APP_ENV=production, APP_DEBUG=false, APP_KEY (php artisan key:generate --show),
APP_URL=https://<ton-site>.vercel.app (adresse PUBLIQUE : Vercel relaie /api vers Render), FRONTEND_URL=la meme adresse, SANCTUM_STATEFUL_DOMAINS=<ton-site>.vercel.app, SESSION_SECURE_COOKIE=true,
base de donnees, puis les cles R2 et Resend ci-dessus.
APP_URL doit etre exacte : elle sert aux liens des e-mails et aux adresses des images.
CORS : inutile tant que Vercel relaie l'API (meme origine). Sinon, CORS_ALLOWED_ORIGINS=https://<ton-site>.vercel.app.
Render n'a pas de runtime PHP : le Dockerfile a la racine construit l'API (docker/start.sh lance les migrations, puis Apache sur le port de Render).
Base de donnees : DB_CONNECTION=pgsql et DB_URL=<Internal Database URL de la base PostgreSQL Render>. Verifier les limites du plan gratuit de la base.
Creer le service Render en choisissant Docker, branche a deployer = celle qui contient ces fichiers.

## 3bis. Render : worker et taches planifiees (OBLIGATOIRE)
QUEUE_CONNECTION=database + notifications en file + 7 commandes planifiees (expiration des
reservations de stock chaque minute, relances e-mails, rappels live) : sans ce service, les
e-mails ne partent jamais et le stock reste bloque.
1. Render > New > Background Worker, meme repo et meme branche, meme Dockerfile.
2. Start Command : `sh docker/worker-start.sh`  (queue:work + schedule:work dans un seul service)
3. Variables d'environnement : les memes que le service web.
4. Prevoir un plan payant (~7 $/mois) : le worker gratuit n'existe pas et le web gratuit
dort apres inactivité (cold start ~30 s) — desconseille des qu'il y a de vrais clients.

Coût indicatif pour demarrer en prod : Web Starter ~7 $ + Worker ~7 $ + PostgreSQL Basic ~7 $
+ Vercel Pro ~20 $ (usage commercial) ≈ 40 $/mois.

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