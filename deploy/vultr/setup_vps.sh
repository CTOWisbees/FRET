#!/usr/bin/env bash
# Full Vultr Ubuntu VPS setup for WisBees FRET (Django + Next.js + PostgreSQL + Nginx + SSL)
# Run as root on Ubuntu 22.04 / 24.04:
#   NEON_DATABASE_URL="postgresql://..." DOMAIN="fret.wisbees.com" API_DOMAIN="api.fret.wisbees.com" bash setup_vps.sh
set -euo pipefail

APP_DIR="/var/www/fret"
REPO_URL="${REPO_URL:-https://github.com/CTOWisbees/FRET.git}"
BRANCH="${BRANCH:-main}"
DOMAIN="${DOMAIN:-fret.wisbees.com}"
API_DOMAIN="${API_DOMAIN:-api.fret.wisbees.com}"
DB_NAME="${DB_NAME:-fret_db}"
DB_USER="${DB_USER:-fret_user}"
DB_PASS="${DB_PASS:-$(openssl rand -hex 20)}"
SECRET_KEY_VAL="${SECRET_KEY:-$(openssl rand -hex 32)}"
NEON_DATABASE_URL="${NEON_DATABASE_URL:-}"
VULTR_DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@127.0.0.1:5432/${DB_NAME}?sslmode=disable"

echo "=== [1/7] Installing system packages ==="
apt-get update -y
apt-get install -y git curl ca-certificates gnupg lsb-release build-essential python3 python3-venv python3-dev libpq-dev \
  nginx certbot python3-certbot-nginx openssl

if ! dpkg -s postgresql-18 >/dev/null 2>&1; then
  install -d /usr/share/postgresql-common/pgdg
  curl -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc --fail https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -y
  apt-get install -y postgresql-18 postgresql-client-18
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

echo "=== [2/7] Configuring local PostgreSQL ==="
systemctl enable --now postgresql
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASS}';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};"

echo "=== [3/7] Cloning / updating repository ==="
if [[ ! -d "$APP_DIR/.git" ]]; then
  mkdir -p "$(dirname "$APP_DIR")"
  git clone -b "$BRANCH" "$REPO_URL" "$APP_DIR"
else
  git -C "$APP_DIR" fetch origin
  git -C "$APP_DIR" checkout "$BRANCH"
  git -C "$APP_DIR" pull origin "$BRANCH"
fi

if [[ -n "$NEON_DATABASE_URL" ]]; then
  echo "=== [3b] Copying data from NeonDB to Vultr PostgreSQL ==="
  NEON_DATABASE_URL="$NEON_DATABASE_URL" VULTR_DATABASE_URL="$VULTR_DATABASE_URL" \
    bash "$APP_DIR/deploy/vultr/migrate_neon_to_vultr.sh"
fi

echo "=== [4/7] Setting up Django backend ==="
cd "$APP_DIR/backend"
python3 -m venv venv
./venv/bin/pip install --upgrade pip
./venv/bin/pip install -r requirements.txt

cat > "$APP_DIR/backend/.env" <<EOF
FLASK_DEBUG=0
SECRET_KEY=${SECRET_KEY_VAL}
DATABASE_URL=${VULTR_DATABASE_URL}
FRONTEND_URL=https://${DOMAIN}
GROQ_API_KEY=${GROQ_API_KEY:-}
AZURE_TENANT_ID=${AZURE_TENANT_ID:-}
AZURE_CLIENT_ID=${AZURE_CLIENT_ID:-}
AZURE_CLIENT_SECRET=${AZURE_CLIENT_SECRET:-}
AZURE_SENDER_EMAIL=${AZURE_SENDER_EMAIL:-info@wisbees.com}
EOF
chmod 600 "$APP_DIR/backend/.env"

./venv/bin/python manage.py migrate --noinput
./venv/bin/python manage.py collectstatic --noinput

echo "=== [5/7] Setting up Next.js frontend ==="
cd "$APP_DIR/frontend"
cat > "$APP_DIR/frontend/.env.local" <<EOF
NEXT_PUBLIC_API_URL=https://${API_DOMAIN}
EOF
npm ci
npm run build

echo "=== [6/7] Creating systemd services ==="
cat > /etc/systemd/system/fret-backend.service <<EOF
[Unit]
Description=WisBees FRET Django Backend (Gunicorn)
After=network.target postgresql.service

[Service]
User=root
WorkingDirectory=${APP_DIR}/backend
EnvironmentFile=${APP_DIR}/backend/.env
ExecStart=${APP_DIR}/backend/venv/bin/gunicorn fret_project.wsgi:application --bind 127.0.0.1:8000 --workers 3 --timeout 120
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/fret-frontend.service <<EOF
[Unit]
Description=WisBees FRET Next.js Frontend
After=network.target fret-backend.service

[Service]
User=root
WorkingDirectory=${APP_DIR}/frontend
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now fret-backend fret-frontend

echo "=== [7/7] Configuring Nginx ==="
cat > /etc/nginx/sites-available/fret <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}

server {
    listen 80;
    server_name ${API_DOMAIN};

    client_max_body_size 25M;

    location /static/ {
        alias ${APP_DIR}/backend/staticfiles/;
    }

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF

ln -sf /etc/nginx/sites-available/fret /etc/nginx/sites-enabled/fret
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo ""
echo "============================================================"
echo "Vultr VPS setup complete!"
echo "  Frontend: http://${DOMAIN} (run certbot --nginx -d ${DOMAIN} -d ${API_DOMAIN} after DNS points here)"
echo "  Backend : http://${API_DOMAIN}"
echo "  Postgres: ${VULTR_DATABASE_URL}"
echo "============================================================"
