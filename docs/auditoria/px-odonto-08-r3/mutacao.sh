#!/usr/bin/env bash
# Teste de mutação PX-ODONTO-08-R3: estraga o código de propósito, uma linha por vez, e confirma que algum teste FALHA. Restaura o arquivo SEMPRE.
# Uso: bash mutacao.sh   (a partir de qualquer pasta). Sai com 1 se alguma mutação sobreviver (teste não pegou).
set -u
RAIZ=/home/runner/workspace/artifacts/api-server
LIB=$RAIZ/src/lib
SAIDA=/home/runner/workspace/generated-artifacts/px-odonto-08-r3/logs/mutacao.txt
: > "$SAIDA"
sobreviveu=0
ATUAL=""
restaurar() { if [ -n "$ATUAL" ] && [ -f "$ATUAL.mut.bak" ]; then mv "$ATUAL.mut.bak" "$ATUAL"; fi; }
trap restaurar EXIT INT TERM HUP
mutar() { # $1 rótulo  $2 arquivo  $3 trecho original (literal)  $4 trecho novo (literal)  $5.. arquivos de teste
  local rotulo="$1" arq="$2" velho="$3" novo="$4"; shift 4
  cp "$arq" "$arq.mut.bak"; ATUAL="$arq"
  python3 - "$arq" "$velho" "$novo" <<'PY'
import sys
p, velho, novo = sys.argv[1:4]
s = open(p, encoding="utf-8").read()
if s.count(velho) < 1:
    print("TRECHO_NAO_ENCONTRADO"); sys.exit(3)
open(p, "w", encoding="utf-8").write(s.replace(velho, novo, 1))
PY
  local rc=$?
  if [ $rc -ne 0 ]; then mv "$arq.mut.bak" "$arq"; ATUAL=""; echo "ERRO  | $rotulo | trecho original não encontrado" | tee -a "$SAIDA"; sobreviveu=1; return; fi
  ( cd "$RAIZ" && timeout 250 pnpm exec vitest run "$@" >/tmp/mut-run.txt 2>&1 ); local t=$?
  mv "$arq.mut.bak" "$arq"; ATUAL=""
  if [ $t -ne 0 ]; then echo "MORTA | $rotulo | teste falhou como esperado" | tee -a "$SAIDA"; else echo "SOBREVIVEU | $rotulo | NENHUM teste pegou" | tee -a "$SAIDA"; sobreviveu=1; fi
}
K=src/tests/odonto-r3-kaizen.test.ts
P=src/tests/odonto-r3-perfil-exp.test.ts
G=src/tests/odonto-r3-glb.test.ts

mutar "Kaizen: IoU invertido na discordância de posição" "$LIB/odonto/kaizen/incerteza-regioes.ts" "if (iouMin < limites.iouMinimo)" "if (iouMin > limites.iouMinimo)" $K
mutar "Kaizen: aceita 'desconhecido' como causa" "$LIB/odonto/kaizen/desfechos.ts" 'if (!causa || PROIBIDAS.test(norm(causa)))' 'if (!causa)' $K
mutar "Kaizen: ignora consentimento no conjunto global" "$LIB/odonto/kaizen/aprendizado.ts" 'if (!consentimentoAtivo(porEmpresa.get(r.empresaId), agora)) continue;' 'if (false) continue;' $K
mutar "Kaizen: resumo mistura clínicas" "$LIB/odonto/kaizen/desfechos.ts" 'if (x.empresaId !== empresaId) continue;' '' $K
mutar "Kaizen: espessura no limite reprova (>= vira >)" "$LIB/odonto/kaizen/viabilidade-fresagem.ts" 'peca.espessuraMinimaMm >= min' 'peca.espessuraMinimaMm > min' $K
mutar "Kaizen: regressão ignora o máximo (só olha p95)" "$LIB/odonto/kaizen/regressao-geometrica.ts" 'r.maximoMm <= limites.maximoMm && r.p95Mm <= limites.p95Mm' 'r.p95Mm <= limites.p95Mm' $K
mutar "Kaizen: meta de -30% exige mais que 30" "$LIB/odonto/kaizen/papila-contorno.ts" 'atingiuAlvo: red >= alvo' 'atingiuAlvo: red > alvo' $K
mutar "Kaizen: anonimização deixa a clínica vazar" "$LIB/odonto/kaizen/aprendizado.ts" 'cand.push({ grupoDente: grupoDoDente(r.fdi), desfecho: r.desfecho, causa: r.causa, origem: r.origem });' 'cand.push({ grupoDente: grupoDoDente(r.fdi), desfecho: r.desfecho, causa: r.causa, origem: r.origem, empresaId: r.empresaId } as never);' $K

mutar "R3: sem downgrade deixa de valer" "$LIB/odonto/manifesto.ts" 'if (jaExp.rows.length) throw' 'if (false) throw' $P
mutar "R3: interruptor global ignorado" "$LIB/odonto/manifesto.ts" 'if (!g.rows[0] || Number(g.rows[0].v) !== 1) return false;' '' $P
mutar "R3: GLB3 passa a ter o STL4 como pai" "$LIB/odonto/manifesto-tipos.ts" 'glb3: "stl3"' 'glb3: "stl4"' $P
mutar "R3: cadeia visão->projeto->auditoria sempre ok" "$LIB/odonto/manifesto-exp.ts" 'const ok = a.origemSha256 !== null && a.origemSha256 === b.saidaSha256;' 'const ok = true;' $P
mutar "R3: laboratório desativado sempre ok" "$LIB/odonto/manifesto-exp.ts" 'ver("laboratorio_ativo", s.peca.vinculoAtivo,' 'ver("laboratorio_ativo", true,' $P
mutar "R3: hash do STL de origem não é conferido no envio do GLB" "$LIB/odonto/odonto-servico.ts" 'if (origemSha !== String(ex.sha256)) throw' 'if (false) throw' $P
mutar "R3: origem do GLB não é comparada ao hash do pai" "$LIB/odonto/manifesto-exp.ts" '!g.origemSha256 || g.origemSha256 !== pai.sha256' 'false' $P
mutar "R3: selo do exp não inclui os GLB" "$LIB/odonto/manifesto-exp.ts" 'glbs: Object.fromEntries(SLOTS_GLB.map((k) => [k, { finalidade: s.lidos[k]!.finalidade ?? null, origemSha256: s.lidos[k]!.origemSha256 ?? null, paiSha256: s.lidos[PAI_DO_GLB[k]]!.sha256 }])),' 'glbs: {},' $P
mutar "R3: aceite simultâneo sem trava (anterior_id nulo fica fora do índice único)" "$LIB/protetico/aceite.ts" 'const anterior = await lerAnterior(exec, casoId, pedido.fdi);' 'const anterior = null as unknown as number; void lerAnterior;' $P
mutar "R3: aceite simultâneo (anterior sempre 0: decisões em sequência colidem)" "$LIB/protetico/aceite.ts" 'return Number(r.rows[0]?.ant ?? 0);' 'return 0;' $P src/tests/protetico-aceite-peca.test.ts
mutar "R3 GLB: limites mínimo/máximo falsos aceitos" "$LIB/odonto/glb-leitura.ts" 'if (mn[k] !== Math.fround(lo[k]!) || mx[k] !== Math.fround(hi[k]!)) return invalido(' 'if (false) return invalido(' $G

echo "---" | tee -a "$SAIDA"
[ $sobreviveu -eq 0 ] && echo "RESULTADO: todas as mutações foram mortas" | tee -a "$SAIDA" || echo "RESULTADO: HOUVE MUTAÇÃO SOBREVIVENTE OU ERRO" | tee -a "$SAIDA"
exit $sobreviveu
