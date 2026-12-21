#!/usr/bin/env bash
# Arranca la web de Escudero Detail en tu ordenador.
# La primera vez instala las dependencias (tarda un par de minutos).
# Para pararla: Ctrl+C.

set -euo pipefail
cd "$(dirname "$0")"

ayuda() {
  cat <<'TEXTO'
Uso:
  ./iniciar.sh               modo desarrollo: los cambios en el código se ven al momento
  ./iniciar.sh produccion    compila y arranca la web igual que en Render
  ./iniciar.sh --no-abrir    no abre el navegador
  PUERTO=3001 ./iniciar.sh   usa otro puerto (por defecto, 3000)
TEXTO
}

MODO=desarrollo
ABRIR=1
for arg in "$@"; do
  case "$arg" in
    dev | desarrollo) MODO=desarrollo ;;
    prod | produccion | producción) MODO=produccion ;;
    --no-abrir) ABRIR=0 ;;
    -h | --help | ayuda) ayuda; exit 0 ;;
    *) echo "Opción desconocida: $arg"; echo; ayuda; exit 1 ;;
  esac
done

PUERTO="${PUERTO:-3000}"
URL="http://localhost:$PUERTO"

paso() { printf '\n▸ %s\n' "$1"; }
error() { printf '\n✖ %s\n' "$1" >&2; exit 1; }

# 1. Node.js 20.9 o superior
command -v node >/dev/null 2>&1 ||
  error "No encuentro Node.js. Instala la versión LTS desde https://nodejs.org y vuelve a ejecutar este script."
command -v npm >/dev/null 2>&1 ||
  error "No encuentro npm (viene con Node.js). Reinstala Node.js desde https://nodejs.org."
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 9) ? 0 : 1)' ||
  error "Tienes Node.js $(node -v) y hace falta la 20.9 o superior. Actualízalo desde https://nodejs.org."

# 2. Dependencias: la primera vez o si ha cambiado package-lock.json
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  paso "Instalando dependencias…"
  npm ci --no-audit --no-fund
fi

# 3. Variables de entorno (opcionales)
if [ ! -f .env.local ] && [ ! -f .env ]; then
  echo
  echo "ℹ Sin .env.local: la calculadora no busca medidas (talla por confirmar) y el portafolio sale de galeria.json."
  echo "  Para probar Apify o Google Drive, copia .env.example como .env.local y rellénalo."
fi

# 4. Que el puerto esté libre
if command -v curl >/dev/null 2>&1 && curl -s -o /dev/null --max-time 2 "$URL"; then
  error "Ya hay algo funcionando en $URL. Ciérralo o usa otro puerto: PUERTO=3001 ./iniciar.sh"
fi

# 5. Abrir el navegador en cuanto la web responda
abrir_navegador() {
  command -v curl >/dev/null 2>&1 || return 0
  (
    for _ in $(seq 1 120); do
      if curl -s -o /dev/null --max-time 60 "$URL"; then
        case "$(uname -s)" in
          Darwin) open "$URL" ;;
          Linux) if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1; fi ;;
          MINGW* | MSYS* | CYGWIN*) cmd.exe //c start "" "$URL" ;;
        esac
        exit 0
      fi
      sleep 1
    done
  ) &
}

# 6. Arrancar
if [ "$MODO" = produccion ]; then
  paso "Compilando la web…"
  npm run build
  paso "Web lista en $URL (Ctrl+C para pararla)"
  if [ "$ABRIR" = 1 ]; then abrir_navegador; fi
  exec npm start -- -p "$PUERTO"
else
  paso "Web en modo desarrollo en $URL (Ctrl+C para pararla)"
  if [ "$ABRIR" = 1 ]; then abrir_navegador; fi
  exec npm run dev -- -p "$PUERTO"
fi
