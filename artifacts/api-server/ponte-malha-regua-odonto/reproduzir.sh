#!/usr/bin/env bash
# PAXODONTO etapa 2B: reproduz a evidencia. Roda os 63 testes ORIGINAIS (referencia intacta) e os testes NOVOS separadamente,
# mais o TypeScript dos dois modulos, e grava o log em logs/execucao-<data>.log.txt (a extensao .txt existe porque o ambiente ignora *.log no Git). Nao usa banco, rede, IA nem dados de paciente.
# Uso (da raiz do repositorio):  bash artifacts/api-server/ponte-malha-regua-odonto/reproduzir.sh [arquivo-de-log]
set -u
RAIZ="$(cd "$(dirname "$0")/../../.." && pwd)"; cd "$RAIZ"
LOG="${1:-artifacts/api-server/ponte-malha-regua-odonto/logs/execucao-$(TZ=America/Sao_Paulo date +%Y%m%d-%H%M%S).log.txt}"; mkdir -p "$(dirname "$LOG")"
TSC="$RAIZ/node_modules/.bin/tsc"; falhou=0
{
  echo "PAXODONTO etapa 2B - execucao reproduzivel"
  echo "data (Brasilia): $(TZ=America/Sao_Paulo date '+%d/%m/%Y %H:%M:%S')"
  echo "commit base: $(git rev-parse HEAD)   bun: $(bun --version)   tsc: $("$TSC" --version)"
  echo "sha256 da referencia (devem bater com f2434124):"; (cd artifacts/api-server/referencia-regua-odonto && sha256sum regua.ts decisoes.ts conferencias.ts regua.test.ts decisoes.test.ts conferencias.test.ts)
  echo; echo "===== 1) 63 TESTES ORIGINAIS DA REFERENCIA (intactos) ====="
  echo '$ cd artifacts/api-server/referencia-regua-odonto && bun test'
  (cd artifacts/api-server/referencia-regua-odonto && bun test 2>&1) || falhou=1
  echo; echo "===== 2) TESTES NOVOS DA ETAPA 2B ====="
  echo '$ cd artifacts/api-server/ponte-malha-regua-odonto && bun test'
  (cd artifacts/api-server/ponte-malha-regua-odonto && bun test --reporter=junit --reporter-outfile=/tmp/junit-2b.xml 2>&1) || falhou=1
  echo "-- por arquivo (casos executados):"; python3 - <<'PY'
import re,collections
x=open('/tmp/junit-2b.xml').read(); c=collections.Counter(re.findall(r'<testsuite name="([^"]+)"[^>]*tests="(\d+)"',x)); 
for n,t in re.findall(r'<testsuite name="([^"]+)"[^>]*tests="(\d+)"',x):
    if n.endswith('.ts'): print(f"   {n}: {t} testes")
PY
  echo; echo "===== 3) TYPESCRIPT ====="
  echo '$ cd artifacts/api-server/referencia-regua-odonto && tsc -p tsconfig.json'; (cd artifacts/api-server/referencia-regua-odonto && "$TSC" -p tsconfig.json) && echo "TSC referencia: OK (sem erros)" || falhou=1
  echo '$ cd artifacts/api-server/ponte-malha-regua-odonto && tsc -p tsconfig.json'; (cd artifacts/api-server/ponte-malha-regua-odonto && "$TSC" -p tsconfig.json) && echo "TSC ponte: OK (sem erros)" || falhou=1
  echo; if [ "$falhou" = 0 ]; then echo "RESULTADO: PASS"; else echo "RESULTADO: FAIL"; fi
} 2>&1 | tee "$LOG"
echo "log gravado em $LOG"
