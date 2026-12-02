#!/bin/bash
# Deploy do NOTARA na VPS (executado manualmente ou via CI por SSH).
#   Caminho: /home/otunac/servers/notara     Porta: 3139 (pm2: notara-server) — PORT no server/.env
#   Público: https://notara.otunac.com  (Nginx: server/nginx/config.cfg)
#
# Uma só instância Node: o Express entrega o site, as rotas públicas, o painel /admin e a API /api/v1.
# Ordem pensada para não derrubar o que está no ar: confere o .env, instala dependências e aplica migrations
# ANTES de parar o processo antigo; só então reinicia e confere se respondeu em /health.
#
# Primeira vez na VPS (manual, uma vez):
#   git clone git@github.com:samueltcsantos/notara.git /home/otunac/servers/notara
#   cp /home/otunac/servers/notara/server/.env.example /home/otunac/servers/notara/server/.env   # e preencher
#   (depois) instalar o Nginx conforme o cabeçalho de server/nginx/config.cfg
set -euo pipefail

APP_DIR=/home/otunac/servers/notara
APP_NAME=notara-server
SERVER_DIR="$APP_DIR/server"
ENV_FILE="$SERVER_DIR/.env"

# Sem qualquer um destes o app sobe quebrado (sem banco, sem Spaces ou sem administrador).
REQUIRED_ENV=(DATABASE_URL PORT ADMIN_EMAIL ADMIN_PASSWORD DO_SPACES_KEY DO_SPACES_SECRET DO_SPACES_NAME DO_SPACES_REGION DO_SPACES_ENDPOINT)

env_value() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"; }

# Porta: o server/.env manda (PORT); APP_PORT na chamada vence; padrão 3139.
APP_PORT="${APP_PORT:-$( [ -f "$ENV_FILE" ] && env_value PORT || true )}"; APP_PORT="${APP_PORT:-3139}"
case "$APP_PORT" in ''|*[!0-9]*) echo "ERRO: PORT inválida: '$APP_PORT'." >&2; exit 1;; esac

check_env() {
  if [ ! -f "$ENV_FILE" ]; then
    echo "ERRO: $ENV_FILE não existe (use server/.env.example como base)." >&2
    exit 1
  fi
  local missing=()
  for k in "${REQUIRED_ENV[@]}"; do
    [ -n "$(env_value "$k")" ] || missing+=("$k")
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    echo "ERRO: faltam no server/.env: ${missing[*]}" >&2
    exit 1
  fi
  # SHOW_DRAFT=true exibe publicamente letras em rascunho (direitos desconhecidos; SKILL.md regra 7).
  # Decisão do responsável pelo produto (2026-12-02): permitido em produção, com aviso no log do deploy.
  if [ "$(env_value SHOW_DRAFT)" = "true" ]; then
    echo "AVISO: SHOW_DRAFT=true — letras sem licença confirmada estão sendo exibidas publicamente." >&2
  fi
  local pw; pw="$(env_value ADMIN_PASSWORD)"
  if [ "${#pw}" -lt 8 ]; then
    echo "ERRO: ADMIN_PASSWORD precisa ter ao menos 8 caracteres." >&2
    exit 1
  fi
  if [ "$pw" = "troque-esta-senha" ]; then
    echo "ERRO: ADMIN_PASSWORD ainda é o valor de exemplo." >&2
    exit 1
  fi
}

# A porta precisa estar livre (ou ser do próprio notara-server). Outro processo nela = erro, não sobrescreve.
check_port() {
  if ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$APP_PORT\$"; then
    if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
      return 0
    fi
    echo "ERRO: a porta $APP_PORT já está em uso por outro processo. Mude PORT no server/.env (e o proxy do Nginx)." >&2
    exit 1
  fi
}

main() {
  cd "$APP_DIR"

  echo "==> [1/5] Atualizando o código"
  local before; before="$(git rev-parse HEAD:deploy.sh)"
  git pull --rebase
  # O bash já carregou este arquivo: se o pull trouxe um deploy.sh novo, reexecuta a versão nova (uma vez).
  if [ -z "${NOTARA_DEPLOY_REEXEC:-}" ] && [ "$(git rev-parse HEAD:deploy.sh)" != "$before" ]; then
    echo "==> deploy.sh mudou no pull; reiniciando com a versão nova"
    NOTARA_DEPLOY_REEXEC=1 exec bash "$APP_DIR/deploy.sh" "$@"
  fi

  echo "==> [2/5] Conferindo o server/.env"
  check_env

  echo "==> [3/5] Dependências (Node $(node -v), npm $(npm -v))"
  # npm ci completo: o tsx (executa o TypeScript direto) é devDependency.
  (cd "$SERVER_DIR" && npm ci --no-audit --no-fund)
  (cd "$SERVER_DIR" && npm run typecheck)
  (cd "$SERVER_DIR" && npm test)

  echo "==> [4/5] Migrations do Postgres (idempotentes)"
  (cd "$SERVER_DIR" && npm run migrate)

  echo "==> [5/5] Reiniciando no pm2 ($APP_NAME na porta $APP_PORT)"
  pm2 delete "$APP_NAME" >/dev/null 2>&1 || true
  check_port
  # O administrador é criado/atualizado no boot a partir do server/.env (ensureAdminUser).
  NODE_ENV=production pm2 start "$SERVER_DIR/src/server.ts" --name "$APP_NAME" --cwd "$SERVER_DIR" \
    --interpreter node --node-args="--import tsx" --update-env

  echo "==> Conferindo se subiu"
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$APP_PORT/health"; then
      pm2 save
      echo "==> Deploy concluído: $APP_NAME no ar na porta $APP_PORT (https://notara.otunac.com)"
      return 0
    fi
    sleep 1
  done
  echo "ERRO: o app não respondeu em 30 s. Últimas linhas do log:" >&2
  pm2 logs "$APP_NAME" --lines 40 --nostream >&2 || true
  exit 1
}

# Tudo dentro de main(): o bash lê a função inteira antes de executar.
main "$@"
