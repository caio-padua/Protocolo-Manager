# Inventario delta da Etapa 0 (PAXODONTO) — 15/12/2026

Complementa `INVENTARIO-DRESTEVES.md` (que cita o commit 17f0e42d). Nada foi apagado; este arquivo so acrescenta.

## 1. Reconciliacao por hash (verificado na fonte)

| Item | Valor |
|---|---|
| Espelho local (`generated-artifacts/espelho-DRESTEVES/`) | commit 45f11ac, 577 arquivos, 3.989.128 bytes |
| Remoto `caio-padua/DRESTEVES`, ramo main | commit 74d411dcbd588b905ae5e46aea1b98181dfbc9b3 |
| Relacao 45f11ac -> 74d411dc | 74d411dc esta 1 commit A FRENTE; 0 atras |
| Unico arquivo diferente | `docs/respostas/RESPOSTAS-PERGUNTA-UNIFICADA-2026-12-15.md` (novo, 269 linhas) |
| Copia local do documento | `generated-artifacts/odonto-etapa0/RESPOSTAS-LOVABLE-74d411dc.md`, 35.132 bytes |
| SHA-256 do documento | aeee0aedec7cd4269ecf691b05fb68dee6915ac5e75b10b29988e95a80ab9a2e |

Conclusao: o espelho local nao perdeu nenhum arquivo de codigo; o delta e so documental. Os numeros do documento (333 testes, etc.) sao afirmacoes do Lovable e NAO foram verificados aqui.

## 2. Dependencias usadas pela Etapa 0 (todas ja existiam no padcom)

| Pacote | Versao | Licenca | Uso na Etapa 0 |
|---|---|---|---|
| three | 0.187.0 | MIT | malhas, STLLoader, GLTFExporter, GLTFLoader |
| @react-three/fiber | ^9.8.2 | MIT | visor 3D de cada painel |
| vitest | ^4.1.10 | MIT | testes de unidade |
| @playwright/test | ja instalado na raiz | Apache-2.0 | teste de interface |

Nenhum pacote novo foi instalado. Anatomia de referencia citada no documento do Lovable (BodyParts3D, CC BY-SA 2.1 JP; Z-Anatomy, CC BY-SA 4.0) NAO foi usada: exige credito e mesma licenca, decisao para etapa futura.

## 3. O que a Etapa 0 acrescentou (somente interface, somente desenvolvimento)

| Arquivo | Funcao |
|---|---|
| `odonto/prototipo/arcadaSintetica.ts` | 32 dentes FDI e 2 gengivas sinteticos, determinicos (medidas ilustrativas, sem valor clinico) |
| `odonto/prototipo/estadoProto.ts` | estado puro dos 3 paineis (referencias FDI, selecao, camera, camadas) |
| `odonto/prototipo/provasMalha.ts` | STL binario, SHA-256, ida e volta STL/GLB comparando DISTANCIAS de vertices |
| `odonto/prototipo/PrototipoArcadaSintetica.tsx` | tela 3 paineis x 3 linguetas |
| `odonto/prototipo/prototipo.test.ts` | 16 testes |
| `e2e/odonto-prototipo-etapa0.spec.ts` | 8 execucoes (4 cenarios x computador e celular) |
| `odonto/OdontoModal.tsx` (+9 linhas) | monta o prototipo, recolhido, so quando `import.meta.env.DEV` e sub `paineis` |

Nao mexeu em: `odontoMapa.ts` (12 subs), banco, API, Drive, cobranca, vitrines existentes.

## 4. Limites conhecidos
1. Fixture e geometria ilustrativa; nao e anatomia nem medida clinica.
2. Vista oclusal olha de cima: so mostra o topo da arcada superior; a oclusal verdadeira exige separar arcadas (Etapa 1).
3. Arrastar entre paineis usa o arrastar nativo do navegador (computador); no celular valem os botoes Mover/Copiar.
4. `provarIdaEVolta` original (arcadaPrevia.ts) continua so contando triangulos; a prova por distancia vive em `provasMalha.ts` e ainda nao foi ligada ao fluxo de arquivos reais.
