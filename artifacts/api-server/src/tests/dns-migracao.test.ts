/**
 * Preparação da troca de provedor DNS (Registro.br -> Cloudflare) de um domínio clínico. PostgreSQL descartável,
 * Cloudflare e DNS público SIMULADOS (nenhuma chamada real, nenhum segredo real). Dados sintéticos.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let pool: any; let m: typeof import("../lib/dns-migracao"); let e: typeof import("../lib/email-departamentos");

const TOKEN_SECRETO = "tok-secreto-NAO-PODE-VAZAR-1234567890";
type Reg = import("../lib/dns-migracao").RegistroRemoto;
function cfFalso(o: { token?: "ausente" | "invalido" | "valido"; zona?: boolean } = {}) {
  const st = { zonas: o.zona ? [{ id: "ZONE-123456", nome: "clinica-a.test", status: "pending", nameServers: ["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"] }] : [] as any[], regs: [] as Reg[], criarZonaChamadas: 0, seq: 0 };
  const porta: import("../lib/dns-migracao").PortaCloudflare = {
    token: async () => o.token ?? "valido",
    buscarZona: async (n) => ({ ok: true, valor: st.zonas.find((z) => z.nome === n) ?? null }),
    criarZona: async (n) => { st.criarZonaChamadas++; const z = { id: "ZONE-123456", nome: n, status: "pending", nameServers: ["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"] }; st.zonas.push(z); return { ok: true, valor: z }; },
    listarRegistros: async () => ({ ok: true, valor: [...st.regs] }),
    criarRegistro: async (_z, r) => { const id = `R${++st.seq}`; st.regs.push({ ...r, id }); return { ok: true, valor: id }; },
    apagarRegistro: async (_z, id) => { st.regs = st.regs.filter((x) => x.id !== id); return { ok: true, valor: true }; },
  };
  return { st, porta };
}
const DNS: Record<string, string[]> = { "clinica-a.test|MX": ["0 ."], "clinica-a.test|TXT": ['"v=spf1 -all"'], "_dmarc.clinica-a.test|TXT": ['"v=DMARC1; p=reject;"'] };
const leitor = (dnssec = true): import("../lib/dns-migracao").LeitorPublico => ({
  dns: async (n, t) => DNS[`${n}|${t}`] ?? [],
  rdap: async () => ({ status: ["active"], expiracao: "2027-07-23", nameservers: ["a.auto.dns.test", "b.auto.dns.test"], dnssecAtivo: dnssec, ds: dnssec ? [{ keyTag: 1, algorithm: 13, digestType: 2, digest: "AB" }] : [] }),
});
const ZOHO = { codigo: "com", confirmada: true };
let idA = 0;

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica A'),('Clinica B')`);
  await pool.query(`CREATE TABLE dominios (id serial primary key, dominio text unique not null, registrador text, status text not null default 'ativo', expira_em date, data_registro date, empresa_id int, notas text,
    ns1 text, ns2 text, dns_provider text default 'outro', cloudflare_zone_id text, zoho_verificado boolean not null default false, atualizado_em timestamptz default now())`);
  await pool.query(`CREATE TABLE registrador_credenciais (registrador text primary key, dados jsonb not null default '{}'::jsonb)`);
  await pool.query(`INSERT INTO registrador_credenciais VALUES ('zoho', '{"zoho_org_id":"1","zoho_admin_token":"x"}'), ('cloudflare', '{"api_token":"${TOKEN_SECRETO}"}')`);
  await pool.query(`INSERT INTO dominios (dominio) VALUES ('pawards.com.br'),('outro-sem-vinculo.test')`);
  m = await import("../lib/dns-migracao"); e = await import("../lib/email-departamentos");
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });

describe("cadastro do domínio e vínculo com a empresa", () => {
  it("cadastra idempotente, vinculado à empresa, sem marcar Zoho verificado nem Cloudflare conectado", async () => {
    const a = await m.cadastrarDominioClinico({ empresaId: 1, dominio: "Clinica-A.test", expiraEm: "2027-07-23", ns: ["a.auto.dns.test", "b.auto.dns.test"] });
    const b = await m.cadastrarDominioClinico({ empresaId: 1, dominio: "clinica-a.test" });
    idA = a.id;
    expect(a.criado).toBe(true); expect(b).toEqual({ id: a.id, criado: false });
    const l = (await pool.query(`SELECT * FROM dominios WHERE dominio='clinica-a.test'`)).rows;
    expect(l.length).toBe(1);
    expect(l[0]).toMatchObject({ empresa_id: 1, registrador: "registrobr", zoho_verificado: false, cloudflare_zone_id: null, dns_provider: "registrobr" });
  });
  it("recusa domínio tecnológico, inválido e já vinculado a outra empresa", async () => {
    await expect(m.cadastrarDominioClinico({ empresaId: 1, dominio: "paxmed.com.br" })).rejects.toThrow("dominio_tecnologico");
    await expect(m.cadastrarDominioClinico({ empresaId: 1, dominio: "nao e dominio" })).rejects.toThrow("dominio_invalido");
    expect((await m.cadastrarDominioClinico({ empresaId: 2, dominio: "clinica-a.test" })).motivo).toBe("dominio_ja_vinculado_a_outra_empresa");
    expect((await pool.query(`SELECT empresa_id FROM dominios WHERE dominio='clinica-a.test'`)).rows[0].empresa_id).toBe(1);
  });
});

describe("endereços departamentais pendentes e isolamento", () => {
  it("outra empresa não consegue atribuir endereços ao domínio; a dona atribui como PENDENTE e nada vira criado", async () => {
    expect(await e.atribuirEnderecosPendentes(2, idA, 1)).toEqual({ ok: false, motivo: "dominio_nao_vinculado_a_esta_empresa" });
    expect((await pool.query(`SELECT count(*)::int n FROM email_departamento_enderecos WHERE empresa_id=2`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n).toBe(0);
    expect((await e.atribuirEnderecosPendentes(1, idA, 1)).ok).toBe(true);
    await e.atribuirEnderecosPendentes(1, idA, 1);
    const r = (await pool.query(`SELECT departamento_codigo c,endereco,estado FROM email_departamento_enderecos WHERE empresa_id=1 ORDER BY id`)).rows;
    expect(r.map((x: any) => x.c)).toEqual(["atendimento", "financeiro", "ouvidoria", "documentos", "agendamento", "administrativo"]);
    expect(r.every((x: any) => x.estado === "pendente_provisionamento" && x.endereco === `${x.c}@clinica-a.test`)).toBe(true);
  });
  it("endereço pendente não roteia e-mail (só criado ou reconhecido casa)", async () => {
    expect((await e.rotearPorDestinatarios(1, ["ouvidoria@clinica-a.test"])).departamento).toBeNull();
  });
  it("domínio tecnológico nunca recebe endereços", async () => {
    const t = (await pool.query(`SELECT id FROM dominios WHERE dominio='pawards.com.br'`)).rows[0].id;
    expect((await e.atribuirEnderecosPendentes(1, t, 1)).ok).toBe(false);
  });
});

describe("escopo estrito: só domínio vinculado a empresa", () => {
  it("domínio sem vínculo ou tecnológico fica fora do escopo em todas as operações", async () => {
    for (const dom of ["pawards.com.br", "outro-sem-vinculo.test"]) {
      const id = (await pool.query(`SELECT id FROM dominios WHERE dominio=$1`, [dom])).rows[0].id;
      const { porta, st } = cfFalso();
      expect((await m.criarZonaCloudflare({ dominioId: id, porta })).estado).toBe("fora_do_escopo");
      expect((await m.aplicarRegistrosDns({ dominioId: id, porta, leitor: leitor(), regiao: ZOHO })).estado).toBe("fora_do_escopo");
      expect((await m.painelPreMigracao(id, { porta, leitor: leitor(), regiao: ZOHO })).ok).toBe(false);
      expect(st.criarZonaChamadas).toBe(0);
    }
  });
});

describe("token inválido ou ausente: aguarda credencial sem bloquear a preparação", () => {
  it("não cria zona nem registros e informa o caminho exato do cofre; o token nunca aparece", async () => {
    for (const tk of ["invalido", "ausente"] as const) {
      const { porta, st } = cfFalso({ token: tk });
      expect((await m.criarZonaCloudflare({ dominioId: idA, porta })).estado).toBe("aguardando_credencial");
      expect((await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO })).estado).toBe("aguardando_credencial");
      expect(st.criarZonaChamadas).toBe(0); expect(st.regs.length).toBe(0);
      const p: any = await m.painelPreMigracao(idA, { porta, leitor: leitor(), regiao: { codigo: "com", confirmada: false } });
      expect(p.ok).toBe(true); expect(p.cloudflare.token).toBe(tk); expect(p.cloudflare.zona).toBeNull();
      expect(p.acoesPendentes.some((a: any) => a.quem === "titular" && /Credenciais dos registradores > Cloudflare/.test(a.acao))).toBe(true);
      expect(JSON.stringify(p)).not.toContain(TOKEN_SECRETO);
    }
  });
});

describe("DNSSEC e painel de pré-migração", () => {
  it("mostra DNS atual, DS ativo, aviso para remover o DS antes de trocar servidores e que o domínio fica no Registro.br", async () => {
    const { porta } = cfFalso({ token: "invalido" });
    const p: any = await m.painelPreMigracao(idA, { porta, leitor: leitor(true), regiao: ZOHO });
    expect(p.dnssec.ativo).toBe(true); expect(p.dnssec.aviso).toMatch(/remover no Registro\.br antes/);
    expect(p.acoesPendentes.some((a: any) => /remover o registro DS/.test(a.acao))).toBe(true);
    expect(p.registro.permanece).toMatch(/continua registrado no Registro\.br/);
    expect(p.dnsAtual.registros.map((r: any) => `${r.tipo} ${r.conteudo}`)).toEqual(expect.arrayContaining(["MX .", "TXT v=spf1 -all", "TXT v=DMARC1; p=reject;"]));
    expect(p.dnsAtual.nameserversNoRegistro).toEqual(["a.auto.dns.test", "b.auto.dns.test"]);
    expect(p.cloudflare.zona).toBeNull(); // servidores de nomes do Cloudflare não são inventados
    const sem: any = await m.painelPreMigracao(idA, { porta, leitor: leitor(false), regiao: ZOHO });
    expect(sem.dnssec.aviso).toBeNull(); expect(sem.acoesPendentes.some((a: any) => /remover o registro DS/.test(a.acao))).toBe(false);
  });
  it("registros do Zoho planejados mostram conflito com o MX nulo e o SPF atuais", async () => {
    const p: any = await m.painelPreMigracao(idA, { porta: cfFalso({ token: "invalido" }).porta, leitor: leitor(), regiao: ZOHO });
    expect(p.registrosPlanejados.filter((r: any) => r.situacaoHoje === "conflito_exige_autorizacao").length).toBe(4);
    expect(p.zoho.dkim).toMatch(/não é inventada/);
  });
});

describe("zona Cloudflare idempotente", () => {
  it("cria uma vez, guarda os servidores atribuídos pelo Cloudflare e reconhece a zona existente", async () => {
    const { porta, st } = cfFalso();
    const a = await m.criarZonaCloudflare({ dominioId: idA, porta });
    const b = await m.criarZonaCloudflare({ dominioId: idA, porta });
    expect(a.estado).toBe("zona_criada"); expect(b.estado).toBe("zona_ja_existia"); expect(st.criarZonaChamadas).toBe(1);
    expect(a.zona!.nameServers).toEqual(["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"]);
    expect((await pool.query(`SELECT cloudflare_zone_id z FROM dominios WHERE id=$1`, [idA])).rows[0].z).toBe("ZONE-123456");
    expect((await pool.query(`SELECT name_servers n FROM dns_zonas WHERE dominio_id=$1`, [idA])).rows[0].n).toEqual(["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"]);
    const p: any = await m.painelPreMigracao(idA, { porta, leitor: leitor(), regiao: ZOHO });
    expect(p.cloudflare.zona.nameserversAtribuidos).toEqual(["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"]);
  });
});

describe("registros DNS: idempotência, região Zoho e autorização antes de substituir", () => {
  it("sem zona aguarda; com zona espelha os registros atuais e NÃO aplica Zoho com região não confirmada; repetir não duplica", async () => {
    const { porta, st } = cfFalso();
    expect((await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO })).estado).toBe("aguardando_zona");
    await m.criarZonaCloudflare({ dominioId: idA, porta });
    const r1 = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: { codigo: "com", confirmada: false }, espelhar: true });
    expect(r1.resultados.filter((x) => x.situacao === "criado").length).toBe(3);
    expect(r1.resultados.filter((x) => x.situacao === "regiao_zoho_nao_confirmada").length).toBe(4);
    const n = st.regs.length;
    const r2 = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: { codigo: "com", confirmada: false }, espelhar: true });
    expect(st.regs.length).toBe(n); expect(r2.resultados.filter((x) => x.situacao === "criado").length).toBe(0);
  });
  it("região confirmada sem autorização: conflito, nada é sobrescrito; com autorização por grupo: substitui, audita o valor anterior e repetir é neutro", async () => {
    const { porta, st } = cfFalso({ zona: true });
    await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: { codigo: "com", confirmada: false }, espelhar: true });
    const antes = st.regs.map((r) => `${r.tipo} ${r.conteudo}`).sort();
    const sem = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO, espelhar: true });
    expect(sem.resultados.filter((x) => x.situacao === "conflito_exige_autorizacao").length).toBe(4);
    expect(st.regs.map((r) => `${r.tipo} ${r.conteudo}`).sort()).toEqual(antes);
    const com = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO, espelhar: true, substituir: ["mx", "spf"] });
    expect(com.resultados.filter((x) => x.situacao === "substituido").length).toBe(2); expect(com.resultados.filter((x) => x.situacao === "criado").length).toBe(2);
    const mx = st.regs.filter((r) => r.tipo === "MX").map((r) => r.conteudo).sort();
    expect(mx).toEqual(["mx.zoho.com", "mx2.zoho.com", "mx3.zoho.com"]);
    expect(st.regs.filter((r) => r.tipo === "TXT" && /^v=spf1/.test(r.conteudo)).map((r) => r.conteudo)).toEqual(["v=spf1 include:zoho.com ~all"]);
    expect(st.regs.some((r) => r.conteudo === "v=DMARC1; p=reject;")).toBe(true); // DMARC existente preservado
    const au = (await pool.query(`SELECT detalhe FROM dns_migracao_auditoria WHERE evento='registro_substituido_anterior'`)).rows.map((x: any) => x.detalhe.anterior.conteudo);
    expect(au).toEqual(expect.arrayContaining([".", "v=spf1 -all"]));
    const n = st.regs.length;
    const de = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO, espelhar: true, substituir: ["mx", "spf"] });
    expect(st.regs.length).toBe(n); expect(de.resultados.every((x) => x.situacao === "ja_existe")).toBe(true);
  });
  it("a auditoria não contém o token do cofre", async () => {
    expect(JSON.stringify((await pool.query(`SELECT * FROM dns_migracao_auditoria`)).rows)).not.toContain(TOKEN_SECRETO);
  });
});

describe("etapas operacionais: troca de servidores de nomes bloqueada enquanto existir DS antigo", () => {
  it("DS ativo bloqueia a etapa 5; sem DS e com zona ela fica liberada; após delegação fica concluída", async () => {
    const { porta } = cfFalso();
    const id = (await m.cadastrarDominioClinico({ empresaId: 2, dominio: "clinica-c.test" })).id;
    const ant: any = await m.painelPreMigracao(id, { porta: cfFalso({ token: "invalido" }).porta, leitor: leitor(true), regiao: { codigo: "com", confirmada: false } });
    expect(ant.etapas.find((x: any) => x.ordem === 5)).toMatchObject({ estado: "bloqueada", bloqueadaPor: "servidores_de_nomes_do_cloudflare_ainda_nao_existem" });
    await m.criarZonaCloudflare({ dominioId: id, porta });
    const ds: any = await m.painelPreMigracao(id, { porta, leitor: leitor(true), regiao: ZOHO });
    expect(ds.etapas.find((x: any) => x.ordem === 5)).toMatchObject({ estado: "bloqueada", bloqueadaPor: "ds_antigo_ainda_ativo" });
    expect(ds.trocaDeServidoresLiberada).toBe(false);
    const livre: any = await m.painelPreMigracao(id, { porta, leitor: leitor(false), regiao: ZOHO });
    expect(livre.etapas.find((x: any) => x.ordem === 5).estado).toBe("pendente");
    expect(livre.trocaDeServidoresLiberada).toBe(true); expect(livre.servidoresDeNomesDoCloudflare).toEqual(["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"]);
    const deleg = { ...leitor(false), rdap: async () => ({ status: ["active"], expiracao: null, nameservers: ["ana.ns.cloudflare.test", "bob.ns.cloudflare.test"], dnssecAtivo: false, ds: [] }) };
    const ok: any = await m.painelPreMigracao(id, { porta, leitor: deleg, regiao: ZOHO });
    expect(ok.etapas.find((x: any) => x.ordem === 5).estado).toBe("concluida");
  });
});

describe("Zoho: domínio, verificação e DKIM só com valores emitidos pelo Zoho", () => {
  type Z = import("../lib/zoho-dominio").DominioZoho;
  function zohoFalso(o: { existe?: boolean; verificado?: boolean; codigo?: string | null; dkim?: boolean; verificaOk?: boolean } = {}) {
    const st = { adicionar: 0, verificar: 0, dkimGerado: 0, existe: o.existe ?? false, verificado: o.verificado ?? false };
    const porta: import("../lib/zoho-dominio").PortaZohoDominio = {
      obter: async () => st.existe ? { ok: true, valor: { verificado: st.verificado, codigoVerificacao: o.codigo === undefined ? "zb12345678" : o.codigo, dkim: o.dkim || st.dkimGerado ? { selector: "zmail", chavePublica: "MIIBpublica" } : null, mxOk: null, spfOk: null, dkimOk: null } as Z } : { ok: true, valor: null },
      adicionar: async () => { st.adicionar++; st.existe = true; return { ok: true, valor: true }; },
      gerarDkim: async () => { st.dkimGerado++; return { ok: true, valor: true }; },
      verificar: async () => { st.verificar++; if (o.verificaOk) st.verificado = true; return { ok: true, valor: o.verificaOk === true }; },
    };
    return { st, porta };
  }
  it("região Zoho não confirmada: nada é adicionado nem alegado", async () => {
    const z = await import("../lib/zoho-dominio"); const { porta, st } = zohoFalso();
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-c.test'`)).rows[0].id;
    const r = await z.prepararZohoDominio({ dominioId: id, porta, regiao: { codigo: "com", confirmada: false } });
    expect(r.estado).toBe("aguardando_credencial_zoho"); expect(st.adicionar).toBe(0);
    expect((await pool.query(`SELECT zoho_verificado v FROM dominios WHERE id=$1`, [id])).rows[0].v).toBe(false);
  });
  it("fora do escopo (tecnológico ou sem vínculo) não toca o Zoho", async () => {
    const z = await import("../lib/zoho-dominio"); const { porta, st } = zohoFalso();
    for (const dom of ["pawards.com.br", "outro-sem-vinculo.test"]) {
      const id = (await pool.query(`SELECT id FROM dominios WHERE dominio=$1`, [dom])).rows[0].id;
      expect((await z.prepararZohoDominio({ dominioId: id, porta, regiao: ZOHO })).estado).toBe("fora_do_escopo");
    }
    expect(st.adicionar).toBe(0);
  });
  it("adiciona uma vez, aplica o TXT de verificação emitido, não é verificado sem afirmação do Zoho e repetir não duplica", async () => {
    const z = await import("../lib/zoho-dominio"); const { porta: zp, st } = zohoFalso();
    const { porta: cp, st: cs } = cfFalso();
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-c.test'`)).rows[0].id;
    await m.criarZonaCloudflare({ dominioId: id, porta: cp });
    const aplicar = (a: any) => m.aplicarRegistrosDns({ ...a, porta: cp, leitor: leitor(false) });
    const r1 = await z.aplicarEVerificarZoho({ dominioId: id, porta: zp, regiao: ZOHO, aplicar });
    expect(st.adicionar).toBe(1); expect(r1.verificado).toBe(false);
    expect(cs.regs.some((x) => x.tipo === "TXT" && x.conteudo === "zoho-verification=zb12345678.zmverify.zoho.com")).toBe(true);
    expect((await pool.query(`SELECT zoho_verificado v FROM dominios WHERE id=$1`, [id])).rows[0].v).toBe(false);
    const n = cs.regs.length;
    await z.aplicarEVerificarZoho({ dominioId: id, porta: zp, regiao: ZOHO, aplicar });
    expect(st.adicionar).toBe(1); expect(cs.regs.length).toBe(n);
  });
  it("quando o Zoho afirma a verificação, o domínio passa a verificado e o DKIM emitido entra no DNS; sem o Zoho afirmar, nada muda", async () => {
    const z = await import("../lib/zoho-dominio");
    const { porta: zp } = zohoFalso({ existe: true, verificado: true, dkim: true });
    const { porta: cp, st: cs } = cfFalso();
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-c.test'`)).rows[0].id;
    await m.criarZonaCloudflare({ dominioId: id, porta: cp });
    await z.aplicarEVerificarZoho({ dominioId: id, porta: zp, regiao: ZOHO, aplicar: (a: any) => m.aplicarRegistrosDns({ ...a, porta: cp, leitor: leitor(false) }) });
    expect(cs.regs.some((x) => x.nome === "zmail._domainkey.clinica-c.test" && x.conteudo === "v=DKIM1; k=rsa; p=MIIBpublica")).toBe(true);
    expect((await pool.query(`SELECT zoho_verificado v FROM dominios WHERE id=$1`, [id])).rows[0].v).toBe(true);
  });
  it("política DMARC existente não é sobreposta por registro extra", async () => {
    const { porta, st } = cfFalso({ zona: true });
    await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: { codigo: "com", confirmada: false }, espelhar: true });
    const r = await m.aplicarRegistrosDns({ dominioId: idA, porta, leitor: leitor(), regiao: ZOHO, extras: [{ tipo: "TXT", nome: "_dmarc.clinica-a.test", conteudo: "v=DMARC1; p=none;" }] });
    expect(r.resultados.some((x) => x.situacao === "conflito_exige_autorizacao" && /DMARC1; p=none/.test(x.chave))).toBe(true);
    expect(st.regs.filter((x) => x.nome.startsWith("_dmarc.")).length).toBe(1);
  });
});
