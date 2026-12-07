#!/bin/sh
# Worker Render : queue + scheduler dans un seul service.
# Le scheduler tourne en arriere-plan (schedule:work lance schedule:run chaque minute),
# la queue traite les jobs (emails, imports, notifications).
set -e
cd /var/www/html

php artisan schedule:work --no-interaction &
SCHEDULER_PID=$!

php artisan queue:work --sleep=3 --tries=3 --max-time=3600 &
QUEUE_PID=$!

# Si l'un des deux meurt, on termine le service pour que Render le relance
wait -n
kill $SCHEDULER_PID $QUEUE_PID 2>/dev/null || true
exit 1
