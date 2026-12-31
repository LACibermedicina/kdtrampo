#!/usr/bin/env bash
# Instala o KD.trampo num servidor Linux (Ubuntu/Debian) e publica em kdtrampo.m3d.pro.
# Uso, como root:  curl -fsSL https://raw.githubusercontent.com/LACibermedicina/kdtrampo/main/deploy/install.sh | bash
#            ou:  bash deploy/install.sh [dominio ...]   (o primeiro é o principal; os outros viram apelidos)
set -euo pipefail
DOMINIOS="${*:-kdtrampo.m3d.pro}"
DOMINIO="${DOMINIOS%% *}"
DIR=/opt/kdtrampo
ENVF=/etc/kdtrampo.env
REPO=https://github.com/LACibermedicina/kdtrampo.git

[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)."; exit 1; }
need() { command -v "$1" >/dev/null 2>&1; }

# 1. Node 18+ instalado no sistema (o serviço roda com usuário próprio e não enxerga o node do nvm em /root)
NODE=""
for n in /usr/bin/node /usr/local/bin/node; do
  if [ -x "$n" ] && [ "$($n -p 'process.versions.node.split(".")[0]')" -ge 18 ]; then NODE=$n; break; fi
done
if [ -z "$NODE" ]; then
  echo ">> Instalando Node.js 20"
  apt-get update -y && apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
  NODE=/usr/bin/node
fi
need git || apt-get install -y git

# 2. Código
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone --depth 1 "$REPO" "$DIR"; fi
id kdtrampo >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /usr/sbin/nologin kdtrampo
mkdir -p /var/lib/kdtrampo && chown kdtrampo:kdtrampo /var/lib/kdtrampo && chmod 750 /var/lib/kdtrampo

# 3. Porta livre acima de 1000 e código master (mantidos se já existirem)
porta_livre() {
  for p in $(seq 3107 3999) $(seq 4000 65000); do
    if ! ss -ltnH "( sport = :$p )" | grep -q .; then echo "$p"; return; fi
  done
  return 1
}
if [ -f "$ENVF" ]; then . "$ENVF"; fi
if [ -z "${PORT:-}" ] || { ss -ltnH "( sport = :$PORT )" | grep -q . && ! systemctl is-active --quiet kdtrampo; }; then PORT=$(porta_livre); fi
NOVO_MASTER=0
if [ -z "${MASTER_TOKEN:-}" ]; then MASTER_TOKEN=$(openssl rand -hex 24); NOVO_MASTER=1; fi
umask 077
cat > "$ENVF" <<EOF
PORT=$PORT
HOST=127.0.0.1
DATA_DIR=/var/lib/kdtrampo
MASTER_TOKEN=$MASTER_TOKEN
EOF
chown root:kdtrampo "$ENVF"; chmod 640 "$ENVF"

# 4. Serviço systemd
cat > /etc/systemd/system/kdtrampo.service <<EOF
[Unit]
Description=KD.trampo
After=network.target

[Service]
User=kdtrampo
EnvironmentFile=$ENVF
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/kdtrampo
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now kdtrampo
systemctl restart kdtrampo
sleep 1
if curl -fsS "http://127.0.0.1:$PORT/saude" >/dev/null; then echo ">> App no ar em 127.0.0.1:$PORT"; else echo "!! O app não subiu. Últimas linhas do log:"; journalctl -u kdtrampo -n 20 --no-pager; exit 1; fi

# 5. Proxy reverso: kdtrampo.m3d.pro -> porta do app
if need nginx; then
  CONF=/etc/nginx/sites-available/$DOMINIO
  cat > "$CONF" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMINIOS;
    client_max_body_size 1m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  ln -sf "$CONF" /etc/nginx/sites-enabled/$DOMINIO
  nginx -t && systemctl reload nginx
  sleep 1
  if ! curl -fsS -H "Host: $DOMINIO" http://127.0.0.1/saude >/dev/null 2>&1; then
    echo "!! O nginx local não está entregando $DOMINIO para o app (porta $PORT). Diagnóstico:"
    echo "   App:        $(curl -fsS http://127.0.0.1:$PORT/saude 2>&1 || echo 'não responde')"
    echo "   Porta 80:   $(ss -ltnpH '( sport = :80 )' | awk '{print $NF}' | sort -u | tr '\n' ' ')"
    echo "   Pelo nginx: $(curl -s -o /dev/null -w '%{http_code}' -H "Host: $DOMINIO" http://127.0.0.1/saude)"
    echo "   Blocos que podem capturar o domínio:"
    nginx -T 2>/dev/null | grep -nE "server_name .*(_|\*\.m3d\.pro|default_server)|listen .*default_server" | sed 's/^/     /'
    echo "   Corrija isso e rode: certbot --nginx $(for d in $DOMINIOS; do printf -- "-d %s " "$d"; done)"
    SEM_CERT=1
  fi
  if [ -n "${SEM_CERT:-}" ]; then :
  elif need certbot; then
    certbot --nginx $(for d in $DOMINIOS; do printf -- "-d %s " "$d"; done) --non-interactive --agree-tos --register-unsafely-without-email --redirect || echo "!! certbot falhou: rode 'certbot --nginx -d $DOMINIO' depois."
  else
    echo "!! certbot não encontrado. Para HTTPS: apt-get install -y certbot python3-certbot-nginx && certbot --nginx -d $DOMINIO"
  fi
elif need caddy; then
  echo ">> Caddy detectado. Acrescente ao Caddyfile e recarregue:"
  echo "   ${DOMINIOS// /, } { reverse_proxy 127.0.0.1:$PORT }"
else
  echo "!! Nenhum nginx/caddy encontrado. Instale o nginx e rode este script de novo:"
  echo "   apt-get install -y nginx certbot python3-certbot-nginx"
fi

echo
echo "================ KD.trampo ================"
echo " Endereço:  https://$DOMINIO"
echo " Master:    https://$DOMINIO/master"
echo " Porta:     $PORT (só local, atrás do proxy)"
if [ "$NOVO_MASTER" = 1 ]; then echo " Código master (guarde, não aparece de novo): $MASTER_TOKEN"; else echo " Código master: o mesmo de antes (em $ENVF)"; fi
echo " Dados:     /var/lib/kdtrampo"
echo "==========================================="
