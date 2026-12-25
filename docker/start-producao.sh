#!/bin/sh
set -eu

# Inicia o backend FastAPI apenas em loopback interno (Nginx faz o proxy público em /api e /mcp)
uvicorn app.main:app --host 127.0.0.1 --port 8000 &
UVICORN_PID=$!

# Inicia o Nginx em primeiro plano na porta 80
nginx -g "daemon off;" &
NGINX_PID=$!

cleanup() {
  kill "$UVICORN_PID" "$NGINX_PID" 2>/dev/null || true
}
trap cleanup INT TERM

# Se qualquer um dos dois processos cair, encerra o contêiner para o Swarm reiniciar automaticamente
while kill -0 "$UVICORN_PID" 2>/dev/null && kill -0 "$NGINX_PID" 2>/dev/null; do
  sleep 2
done

cleanup
wait || true
exit 1
