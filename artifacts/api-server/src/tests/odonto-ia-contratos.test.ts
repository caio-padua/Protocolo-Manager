/**
 * PAX-MASTER-05, frente C: contratos versionados das 3 IAs. Sem provedor real: os "provedores" abaixo são funções locais de teste.
 * Determinístico = esquema, limites, chaves proibidas, ausência de provedor. Semântico = texto em português que tenta virar medida, liberação ou identificação.
 */
import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { CONTRATOS, CAMPOS_DA_RECEITA, consolidarParaDentista, executarIA, listarContratos, medidasNoTexto, type Provedor } from "../lib/odonto-ia/contratos";
import { PgDialect } from "drizzle-orm/pg-core";
import { criarRotasOdonto } from "../routes/odonto";

const h = (c: string) => c.repeat(64);
const entradaVisao = () => ({ versaoContrato: 1, casoChave: "caso:sint-001", sintetico: true, vistas: [{ id: "frontal-oclusao", sha256: h("a"), formato: "jpg" }, { id: "sorriso-posado", sha256: h("b"), formato: "png" }] });
const segmentacao = () => ({ versaoContrato: 1, papel: "visao", naoVisto: [22], segmentos: [
  { fdi: 11, tipo: "dente", confianca: 0.93, origem: "observado", vista: "frontal-oclusao", caixa2d: { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 } },
  { fdi: 21, tipo: "papila", confianca: 0.41, origem: "inferido", vista: "frontal-oclusao", caixa2d: { x: 0.5, y: 0.55, largura: 0.02, altura: 0.04 } }] });
const entradaProjeto = () => ({ versaoContrato: 1, casoChave: "caso:sint-001", sintetico: true, dentes: [11, 21], segmentacao: segmentacao() });
const projeto = () => ({ versaoContrato: 1, papel: "projeto", propostas: [
  { fdi: 11, confiancaDeclarada: 70, justificativa: "Espessura incisal de 0,6 mm para preservar translucidez.", receita: [{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }] },
  { fdi: 21, confiancaDeclarada: 55, justificativa: "Cervical mais fina por causa da papila.", receita: [{ campo: "espessuraCervicalMm", valorMm: 0.35, unidade: "mm" }, { campo: "margemDistalMm", valorMm: 0.2, unidade: "mm" }] }] });
const entradaAuditoria = () => ({ versaoContrato: 1, casoChave: "caso:sint-001", sintetico: true, projeto: projeto() });
const auditoria = (extra: Record<string, unknown> = {}) => ({ versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: [{ fdi: 21, severidade: "atencao", descricao: "Papila inferida com confiança baixa.", evidencia: ["segmentos[1].confianca = 0,41"] }, { fdi: 11, severidade: "info", descricao: "Sem observação.", evidencia: ["segmentos[0]"] }], ...extra });
const contrato = (p: "visao" | "projeto" | "auditoria") => CONTRATOS[p][1]!;

describe("contratos versionados (determinístico)", () => {
  it("três contratos na versão 1, cada um descrevendo entrada, saída e o que NÃO faz", () => {
    const l = listarContratos();
    expect(l.map((c) => `${c.papel}:${c.versao}`)).toEqual(["visao:1", "projeto:1", "auditoria:1"]);
    for (const c of l) { expect(c.entrada.length).toBeGreaterThan(2); expect(c.saida.length).toBeGreaterThan(1); expect(c.naoFaz.length).toBeGreaterThanOrEqual(3); }
    expect([...CAMPOS_DA_RECEITA].sort()).toEqual(["espessuraCervicalMm", "espessuraIncisalMm", "espessuraMeioMm", "margemDistalMm"]);
  });
  it("entradas e saídas corretas passam sem problema", () => {
    expect(contrato("visao").validarEntrada(entradaVisao())).toEqual([]);
    expect(contrato("visao").validarSaida(segmentacao())).toEqual([]);
    expect(contrato("projeto").validarEntrada(entradaProjeto())).toEqual([]);
    expect(contrato("projeto").validarSaida(projeto())).toEqual([]);
    expect(contrato("auditoria").validarEntrada(entradaAuditoria())).toEqual([]);
    expect(contrato("auditoria").validarSaida(auditoria())).toEqual([]);
  });
  it("versão do contrato desconhecida é recusada em entrada e saída", () => {
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), versaoContrato: 2 }).join()).toMatch(/não é suportada/);
    expect(contrato("projeto").validarSaida({ ...projeto(), versaoContrato: 0 }).join()).toMatch(/não é suportada/);
    expect(contrato("projeto").validarSaida({ ...projeto(), papel: "visao" }).join()).toMatch(/papel deve ser "projeto"/);
  });
  it("IA 1: confiança, origem, caixa 2D normalizada e lista de não vistos são obrigatórias", () => {
    const s = segmentacao();
    expect(contrato("visao").validarSaida({ ...s, segmentos: [{ ...s.segmentos[0], confianca: 1.2 }] }).join()).toMatch(/confianca/);
    expect(contrato("visao").validarSaida({ ...s, segmentos: [{ ...s.segmentos[0], origem: "suposto" }] }).join()).toMatch(/observado ou inferido/);
    expect(contrato("visao").validarSaida({ ...s, segmentos: [{ ...s.segmentos[0], caixa2d: { x: 0.9, y: 0.1, largura: 0.2, altura: 0.1 } }] }).join()).toMatch(/caber na imagem/);
    expect(contrato("visao").validarSaida({ ...s, naoVisto: undefined }).join()).toMatch(/naoVisto/);
    expect(contrato("visao").validarSaida({ ...s, segmentos: [{ ...s.segmentos[0], fdi: 99 }] }).join()).toMatch(/fdi inválido/);
  });
  it("a IA não escreve geometria 3D: coordenada, malha ou vértice em QUALQUER profundidade derruba a saída inteira", () => {
    const s = segmentacao() as any; s.segmentos[0].detalhe = { vertices: [[0, 0, 0]] };
    expect(contrato("visao").validarSaida(s).join()).toMatch(/segmentos\[0\]\.detalhe\.vertices é geometria 3D/);
    const p = projeto() as any; p.propostas[0].malha = "solid x endsolid x";
    expect(contrato("projeto").validarSaida(p).join()).toMatch(/propostas\[0\]\.malha é geometria 3D/);
    const p2 = projeto() as any; p2.propostas[1].receita[0].z = 0.3;
    expect(contrato("projeto").validarSaida(p2).join()).toMatch(/\.z é geometria 3D/);
  });
  it("IA 2: vocabulário fechado, valor dentro do intervalo, unidade mm, sem campo repetido e sem proposta vazia", () => {
    const p = (r: unknown) => ({ ...projeto(), propostas: [{ ...(projeto().propostas[0] as object), justificativa: "Ajuste proposto.", receita: r }] });
    expect(contrato("projeto").validarSaida(p([{ campo: "volumeTotalMm3", valorMm: 1, unidade: "mm" }])).join()).toMatch(/fora do vocabulário/);
    expect(contrato("projeto").validarSaida(p([{ campo: "espessuraIncisalMm", valorMm: 9, unidade: "mm" }])).join()).toMatch(/fora do intervalo/);
    expect(contrato("projeto").validarSaida(p([{ campo: "espessuraIncisalMm", valorMm: -0.2, unidade: "mm" }])).join()).toMatch(/fora do intervalo/);
    expect(contrato("projeto").validarSaida(p([{ campo: "espessuraIncisalMm", valorMm: "0,6", unidade: "mm" }])).join()).toMatch(/número em milímetros/);
    expect(contrato("projeto").validarSaida(p([{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "cm" }])).join()).toMatch(/unidade/);
    expect(contrato("projeto").validarSaida(p([{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }, { campo: "espessuraIncisalMm", valorMm: 0.7, unidade: "mm" }])).join()).toMatch(/repetido/);
    expect(contrato("projeto").validarSaida(p([])).join()).toMatch(/ao menos uma operação/);
    expect(contrato("projeto").validarSaida({ ...projeto(), propostas: [] }).join()).toMatch(/ao menos um item/);
    expect(contrato("projeto").validarSaida({ ...projeto(), propostas: [{ ...(projeto().propostas[0] as object), confiancaDeclarada: 101 }] }).join()).toMatch(/confiancaDeclarada/);
  });
  it("IA 3: não aprova nem libera; achado sem evidência é recusado; bloqueio exige parecer de não seguir", () => {
    expect(contrato("auditoria").validarSaida({ ...auditoria(), aprovado: true }).join()).toMatch(/tenta liberar ou aprovar/);
    expect(contrato("auditoria").validarSaida({ ...auditoria(), liberadoParaFabricacao: true }).join()).toMatch(/tenta liberar/);
    const a = auditoria() as any; a.achados[0].evidencia = [];
    expect(contrato("auditoria").validarSaida(a).join()).toMatch(/sem evidência não vale/);
    expect(contrato("auditoria").validarSaida(auditoria({ achados: [{ fdi: 11, severidade: "bloqueio", descricao: "Espessura abaixo do limite.", evidencia: ["receita[0]"] }] })).join()).toMatch(/recomenda_nao_seguir/);
    expect(contrato("auditoria").validarSaida(auditoria({ parecer: "sem_ressalva" })).join()).toMatch(/sem_ressalva não combina/);
    expect(contrato("auditoria").validarSaida(auditoria({ parecer: "talvez" })).join()).toMatch(/parecer deve ser/);
  });
  it("entrada não leva identificação nem caso real; segmentação inválida dentro da entrada do projeto também é barrada", () => {
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), paciente: { nome: "Fulano" } }).join()).toMatch(/\.nome é dado de identificação/);
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), cpf: "000.000.000-00" }).join()).toMatch(/cpf/);
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), clienteId: 44 }).join()).toMatch(/clienteId/);
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), sintetico: false }).join()).toMatch(/só casos sintéticos/);
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), vistas: [] }).join()).toMatch(/vistas/);
    expect(contrato("visao").validarEntrada({ ...entradaVisao(), vistas: [{ id: "x", sha256: "curto", formato: "gif" }] }).join()).toMatch(/vistas\[0\]/);
    expect(contrato("projeto").validarEntrada({ ...entradaProjeto(), segmentacao: { ...segmentacao(), segmentos: [{ fdi: 11 }] } }).join()).toMatch(/entrada\.segmentacao/);
    expect(contrato("auditoria").validarEntrada({ ...entradaAuditoria(), projeto: { versaoContrato: 1, papel: "projeto", propostas: [] } }).join()).toMatch(/entrada\.projeto/);
  });
});

describe("esquema fechado: campo fora do contrato é recusado em qualquer idioma ou grafia (achado da revisão independente)", () => {
  const recusa = (msgs: string[], campo: string) => expect(msgs.join(" | ")).toContain(`o campo "${campo}" não existe no contrato`);
  it("saída da IA 3: 'approved', 'canManufacture', 'release' e 'liberadoParaProducao' não passam", () => {
    for (const campo of ["approved", "canManufacture", "release", "okToProduce", "liberadoParaProducao", "decisaoFinal"]) recusa(contrato("auditoria").validarSaida({ ...auditoria(), [campo]: true }), campo);
  });
  it("saída da IA 1 e da IA 2: vértice, faces, profundidade e coordenada com nome composto não passam, em qualquer nível", () => {
    const s = segmentacao() as any; s.segmentos[0].caixa2d.depth = 0.2; recusa(contrato("visao").validarSaida(s), "depth");
    const s2 = segmentacao() as any; s2.segmentos[1].vertex = [1, 2, 3]; recusa(contrato("visao").validarSaida(s2), "vertex");
    const p = projeto() as any; p.propostas[0].faces = [[0, 1, 2]]; recusa(contrato("projeto").validarSaida(p), "faces");
    const p2 = projeto() as any; p2.propostas[1].receita[0].coordZ = 0.3; recusa(contrato("projeto").validarSaida(p2), "coordZ");
    recusa(contrato("projeto").validarSaida({ ...projeto(), rascunho: "x" }), "rascunho");
    const a = auditoria() as any; a.achados[0].sugestaoDeCorrecaoAutomatica = "aplicar"; recusa(contrato("auditoria").validarSaida(a), "sugestaoDeCorrecaoAutomatica");
  });
  it("entrada: nome de paciente em português ou inglês, CPF composto e campo extra de vista não passam", () => {
    for (const campo of ["patientName", "nomePaciente", "cpfPaciente", "email", "observacoes"]) recusa(contrato("visao").validarEntrada({ ...entradaVisao(), [campo]: "x" }), campo);
    const e = entradaVisao() as any; e.vistas[0].legenda = "Fulano"; recusa(contrato("visao").validarEntrada(e), "legenda");
    recusa(contrato("projeto").validarEntrada({ ...entradaProjeto(), nomeDoDentista: "x" }), "nomeDoDentista");
    recusa(contrato("auditoria").validarEntrada({ ...entradaAuditoria(), cliente: "x" }), "cliente");
  });
  it("campo extra dentro da segmentação ou do projeto embutidos na entrada também derruba a entrada", () => {
    const e = entradaProjeto() as any; e.segmentacao.segmentos[0].mesh = []; expect(contrato("projeto").validarEntrada(e).join()).toContain('o campo "mesh"');
    const f = entradaAuditoria() as any; f.projeto.propostas[0].receita[0].profundidade = 1; expect(contrato("auditoria").validarEntrada(f).join()).toContain('o campo "profundidade"');
  });
  it("chave __proto__ vinda de JSON também é campo desconhecido", () => {
    const x = JSON.parse('{"versaoContrato":1,"casoChave":"caso:sint-001","sintetico":true,"__proto__":{"admin":true},"vistas":[{"id":"a","sha256":"' + "a".repeat(64) + '","formato":"jpg"}]}');
    recusa(contrato("visao").validarEntrada(x), "__proto__");
  });
  it("com o provedor devolvendo campo extra, a execução vira saida_invalida e nada é aproveitado", async () => {
    const r = await executarIA("auditoria", entradaAuditoria(), async () => auditoria({ approved: true }));
    expect(r.estado).toBe("saida_invalida"); expect((r as any).problemas.join()).toContain('"approved"');
  });
});

describe("execução: sem provedor é 'não executado'; saída ruim é descartada", () => {
  const bom: Provedor = async (_e, c) => c.papel === "visao" ? segmentacao() : c.papel === "projeto" ? projeto() : auditoria();
  it("sem provedor: nao_executado, e o provedor nunca é chamado", async () => {
    const r = await executarIA("visao", entradaVisao(), null);
    expect(r).toMatchObject({ estado: "nao_executado" }); expect((r as any).motivo).toMatch(/Nenhum provedor/);
    expect(await executarIA("projeto", entradaProjeto(), undefined)).toMatchObject({ estado: "nao_executado" });
  });
  it("entrada inválida nunca chega ao provedor (nem identificação sai do sistema)", async () => {
    let chamou = 0; const p: Provedor = async () => { chamou++; return segmentacao(); };
    const r = await executarIA("visao", { ...entradaVisao(), nome: "Fulano de Tal" }, p);
    expect(r.estado).toBe("entrada_invalida"); expect(chamou).toBe(0);
    expect((await executarIA("inexistente" as any, {}, p)).estado).toBe("entrada_invalida");
  });
  it("com provedor local de teste: cadeia visão -> projeto -> auditoria executa e consolida para o dentista, sem nunca aprovar", async () => {
    const v = await executarIA("visao", entradaVisao(), bom); expect(v.estado).toBe("executado");
    const pr = await executarIA("projeto", { ...entradaProjeto(), segmentacao: (v as any).saida }, bom); expect(pr.estado).toBe("executado");
    const au = await executarIA("auditoria", { ...entradaAuditoria(), projeto: (pr as any).saida }, bom); expect(au.estado).toBe("executado");
    const c = consolidarParaDentista((pr as any).saida, (au as any).saida);
    expect(c).toMatchObject({ decisaoHumana: "obrigatoria", parecerDaAuditoria: "com_ressalva", dentesSemAchado: [] });
    expect(c.divergencias).toEqual([{ fdi: 21, motivo: "Papila inferida com confiança baixa.", severidade: "atencao" }]);
    expect(JSON.stringify(c)).not.toMatch(/aprovad|liberad/i);
  });
  it("provedor que falha vira falha_provedor (sem resultado inventado); saída fora do contrato vira saida_invalida", async () => {
    expect(await executarIA("visao", entradaVisao(), async () => { throw new Error("rede caiu"); })).toEqual({ estado: "falha_provedor", erro: "rede caiu" });
    const r = await executarIA("projeto", entradaProjeto(), async () => ({ ...projeto(), propostas: [{ fdi: 11, confiancaDeclarada: 90, justificativa: "ok", receita: [{ campo: "espessuraIncisalMm", valorMm: 8, unidade: "mm" }] }] }));
    expect(r.estado).toBe("saida_invalida"); expect((r as any).problemas.join()).toMatch(/fora do intervalo/);
  });
});

describe("semântico: texto livre que tenta virar medida, liberação ou identificação", () => {
  it("medidas em texto são lidas com vírgula, ponto e sem espaço", () => {
    expect(medidasNoTexto("Fica 0,6 mm na incisal e 0.45mm na cervical, 1 mm de folga.")).toEqual([0.6, 0.45, 1]);
    expect(medidasNoTexto("Sem medida aqui.")).toEqual([]);
  });
  it("justificativa que cita medida DIFERENTE da receita é recusada; medida igual passa; texto sem medida passa", () => {
    const base = projeto() as any;
    const com = (j: string) => ({ ...base, propostas: [{ ...base.propostas[0], justificativa: j }] });
    expect(contrato("projeto").validarSaida(com("Espessura incisal de 0,6 mm."))).toEqual([]);
    expect(contrato("projeto").validarSaida(com("Espessura incisal de 0,60 mm."))).toEqual([]);
    expect(contrato("projeto").validarSaida(com("Deixar em 0,8 mm na incisal.")).join()).toMatch(/cita 0,80 mm, que não está na receita/);
    expect(contrato("projeto").validarSaida(com("Preservar a translucidez natural.")).join()).toBe("");
  });
  it("texto de auditoria dizendo 'pode fabricar' não vira liberação: só campos de liberação são barrados, e a consolidação continua exigindo decisão humana", () => {
    const a = auditoria({ parecer: "sem_ressalva", achados: [{ fdi: 11, severidade: "info", descricao: "Pode fabricar, tudo certo.", evidencia: ["conferido"] }] });
    expect(contrato("auditoria").validarSaida(a)).toEqual([]);
    expect(consolidarParaDentista(projeto(), a).decisaoHumana).toBe("obrigatoria");
  });
});

describe("rota: sem provedor configurado, toda execução responde 'nao_executado'", () => {
  // E1: a saída EXECUTADA é gravada pelo servidor (odonto_ia_saidas). O dublê de banco devolve o id só para essa gravação e conta quantas houve.
  const dialect = new PgDialect(); let gravacoes = 0;
  const exec = (async (q: any) => { const gravou = dialect.sqlToQuery(q).sql.includes("INSERT INTO odonto_ia_saidas"); if (gravou) gravacoes++; return { rows: gravou ? [{ id: 1 }] : [] }; }) as any;
  const montar = (provedorIA?: Provedor, autenticado = true) => {
    const a = express(); a.use((req, _res, next) => { (req as any).tenantContext = autenticado ? { authenticated: true, empresaId: 1 } : { authenticated: false }; next(); });
    a.use(criarRotasOdonto({ exec, armazenamento: { gravar: async () => {}, ler: async () => Buffer.alloc(0) }, provedorIA })); return a;
  };
  it("exige sessão; lista os três contratos", async () => {
    expect((await request(montar(undefined, false)).get("/odonto/ia/contratos")).status).toBe(401);
    expect((await request(montar()).get("/odonto/ia/contratos")).body.contratos.length).toBe(3);
  });
  it("sem provedor: 200 nao_executado; entrada com identificação: 422; papel desconhecido: 404", async () => {
    const a = montar();
    const r = await request(a).post("/odonto/ia/visao/executar").send(entradaVisao());
    expect(r.status).toBe(200); expect(r.body.estado).toBe("nao_executado");
    expect((await request(a).post("/odonto/ia/visao/executar").send({ ...entradaVisao(), cpf: "1" })).status).toBe(422);
    expect((await request(a).post("/odonto/ia/oraculo/executar").send({})).status).toBe(404);
  });
  it("provedor injetado em teste: saída válida 200 executado; saída inválida 502", async () => {
    gravacoes = 0;
    expect((await request(montar(async () => segmentacao())).post("/odonto/ia/visao/executar").send(entradaVisao())).body.estado).toBe("executado");
    expect(gravacoes).toBe(1);
    const r = await request(montar(async () => ({ ...segmentacao(), malha: "x" }))).post("/odonto/ia/visao/executar").send(entradaVisao());
    expect(r.status).toBe(502); expect(r.body.estado).toBe("saida_invalida");
    expect(gravacoes).toBe(1); // saída inválida e execução sem provedor não gravam nada
  });
});
