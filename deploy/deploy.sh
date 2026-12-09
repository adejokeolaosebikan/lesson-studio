#!/usr/bin/env bash
# Installs or updates Lesson Studio on the server. Run as the "lesson" user:  bash /opt/lesson-studio/deploy/deploy.sh
# (the first time, after cloning, run it from the cloned folder). It takes about two minutes; the site is down for the last few seconds.
set -euo pipefail

REPO="${REPO:-git@github.com:adejokeolaosebikan/lesson-studio.git}"
DIR=/opt/lesson-studio
WEB_ENV=/etc/lesson-studio/web.env

if [ "$(id -un)" != "lesson" ]; then echo "Run this as the lesson user (sudo -iu lesson)"; exit 1; fi
[ -f "$WEB_ENV" ] || { echo "Missing $WEB_ENV. Copy deploy/web.env.example there and fill it in first."; exit 1; }
[ -f /etc/lesson-studio/worker.env ] || { echo "Missing /etc/lesson-studio/worker.env. Copy deploy/worker.env.example there and fill it in first."; exit 1; }

echo "== Getting the code"
if [ ! -d "$DIR/.git" ]; then
  git clone "$REPO" "$DIR"
else
  git -C "$DIR" fetch origin main
  git -C "$DIR" reset --hard origin/main
fi

echo "== Website: install and build"
cd "$DIR/web"
set -a; . "$WEB_ENV"; set +a      # the public keys are baked in at build time
npm ci
npm run build

echo "== Video maker: Python packages and its browser"
/opt/venv/bin/pip install -r "$DIR/worker/requirements.txt"
/opt/venv/bin/playwright install chromium

echo "== Restarting"
sudo -n systemctl restart lesson-web lesson-worker 2>/dev/null || echo "(Could not restart as this user: run 'sudo systemctl restart lesson-web lesson-worker' as your admin user.)"
echo "Done."
