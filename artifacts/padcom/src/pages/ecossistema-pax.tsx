import { useCallback, useEffect, useState } from "react";
import { useRoute, Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

// Ecossistema PAX (titular). Cada número traz a fonte: "Medido no Manager" (lido do banco agora) ou "Informado pelo CEO" (blueprint 14/12/2026).
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Medido = {
  empresasAtivas: number; empresasPorTipo: { tipo: string; qtd: number }[]; clientesAtivos: number | null; profissionais: number | null; locais: number | null;
  protocolos: number | null; sessoes: number | null; examesLidos: number | null; orcamentos: number | null; notasFiscais: number | null;
  substancias: number | null; itensEstoque: number | null; assinaturasPaxcare: number | null; contratosB2BAtivos: number;
  cobrancasAsaas: number | null; cobrancasBrutoCentavos: number | null; recebidoCentavos: number | null;
  potencial: { padroes: { licencaCentavos: number; mensalidadeCentavos: number }; mensalidadesMes1Centavos: number; licencasTotalCentavos: number; potencial12Centavos: number; potencial36Centavos: number; primeiroMes: string; ultimoMes: string };
  planosB2B: { codigo: string; nome: string }[]; planosB2C: { nome: string; status: string; precoCentavos: number | null; descontoPct: number | null }[];
};
type Carteira = { clinica: string; especialidade: string; plano: string; mensalidade: number; aporte: number; saldo: number; prazo: number; empresaId: number | null };
type Informado = {
  corporate: { aumCentavos: number; clinicasAtivas: number; investidoresPF: number; investidoresPJ: number; mrrCentavos: number; marketingAcumuladoCentavos: number; roi: number; repassePaxongCentavos: number; repassePaxongPct: number; reservaB2gCentavos: number };
  paxong: { atendimentos: number; implantes: number; sessoesVitaminas: number; clinicasCredenciadas: number; fundoCentavos: number };
  catalogoPrecoCusto: { item: string; centavos: number }[]; rentabilidade: { prazoMeses: number; aoMesPct: number; aoAnoPct: number }[]; carteira: Carteira[];
};
type Site = { nome: string; situacao: string; url: string; dominio?: string };
type Dados = { medido: Medido; informado: Informado; sites: Site[] };

const num = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR"));
const MODULOS: Record<string, { titulo: string; sub: string }> = {
  corporate: { titulo: "Visão Corporate PAX", sub: "Holding PADCOM: tudo o que o ecossistema soma hoje." },
  paxmed: { titulo: "PAXMED", sub: "Plataforma para clínicas e profissionais: medicina, odontologia, fisioterapia, estética, nutrição e personal." },
  paxcare: { titulo: "PAXCARE", sub: "Aplicativo do paciente: cofre de exames, planos, mensagens e acesso aos módulos de saúde." },
  paxhome: { titulo: "PAXHOME", sub: "Enfermagem e atendimento domiciliar: injetáveis, soroterapia, coletas e pós-operatório em casa." },
  paxprice: { titulo: "PAXPRICE", sub: "Cotador de fórmulas manipuladas: envia a receita a várias farmácias e compara preço e prazo." },
  paxpharma: { titulo: "PAXPHARMA", sub: "Compra de fórmulas manipuladas e medicamentos com acompanhamento da entrega." },
  paxlab: { titulo: "PAXLAB", sub: "Marketplace de suplementos, nutracêuticos, artigos esportivos e vestuário fitness." },
  paxinvest: { titulo: "PAXINVEST", sub: "Braço financeiro: carteira de clínicas, aportes, prazos de permanência e rentabilidade." },
  paxong: { titulo: "PAXONG / PAX IMPACTO", sub: "Braço assistencial: procedimentos a preço de custo para quem mais precisa." },
  b2g: { titulo: "B2G e Indústria", sub: "Produção de ampolas e fórmulas para licitações públicas e abastecimento do SUS." },
  sites: { titulo: "Sites e projetos", sub: "Todos os projetos do Lovable e os domínios do ecossistema." },
};

function Kpi({ titulo, fonte, children }: { titulo: string; fonte: "medido" | "informado"; children: React.ReactNode }) {
  return (
    <div className="panel-3d rounded-xl p-4 space-y-1">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</p>
      <div className="text-xl text-primary font-black">{children}</div>
      <p className="text-[10px] text-muted-foreground">{fonte === "medido" ? "Medido no Manager (lido agora)" : "Informado pelo CEO (blueprint 14/12/2026)"}</p>
    </div>
  );
}
const Grade = ({ children }: { children: React.ReactNode }) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
const Reais = ({ c }: { c: number | null }) => (c === null ? <>—</> : <Valor valor={c / 100} />);

function Links({ itens }: { itens: { rotulo: string; href: string; externo?: boolean }[] }) {
  return (
    <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Acessos">
      <h2 className="text-primary font-black text-sm uppercase tracking-widest">Acessos</h2>
      <div className="flex flex-wrap gap-2">
        {itens.map((l) => l.externo
          ? <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="btn-3d-soft min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest">{l.rotulo}</a>
          : <Link key={l.href} href={l.href}><span className="btn-3d min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">{l.rotulo}</span></Link>)}
      </div>
    </section>
  );
}

function Tabela({ titulo, cab, linhas }: { titulo: string; cab: string[]; linhas: React.ReactNode[][] }) {
  return (
    <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto">
      <h2 className="text-primary font-black text-sm uppercase tracking-widest">{titulo}</h2>
      <table className="text-xs w-full min-w-[640px]">
        <thead><tr className="text-left text-muted-foreground">{cab.map((c) => <th key={c} className="py-1 pr-3">{c}</th>)}</tr></thead>
        <tbody>{linhas.map((l, i) => <tr key={i} className="border-t">{l.map((c, j) => <td key={j} className="py-1 pr-3">{c}</td>)}</tr>)}</tbody>
      </table>
    </section>
  );
}

function Carteiras({ lista }: { lista: Carteira[] }) {
  return <Tabela titulo="Carteira de clínicas (informado pelo CEO, com vínculo ao cadastro quando existe)" cab={["Clínica", "Especialidade", "Plano", "Mensalidade", "Aporte mensal", "Saldo acumulado", "Prazo", "Cadastro no Manager"]}
    linhas={lista.map((c) => [<b key="n">{c.clinica}</b>, c.especialidade, c.plano, <Reais key="m" c={c.mensalidade} />, <Reais key="a" c={c.aporte} />, <Reais key="s" c={c.saldo} />, `${c.prazo} meses`, c.empresaId ? `Empresa nº ${c.empresaId}` : "—"])} />;
}

export default function EcossistemaPax() {
  const [, p] = useRoute("/ecossistema/:modulo");
  const modulo = p?.modulo && MODULOS[p.modulo] ? p.modulo : "corporate";
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch(`${BASE}/api/ecossistema-pax`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErro(j?.error ?? "Não foi possível carregar o ecossistema."); return; }
      setD(j);
    } catch { setErro("Falha de conexão. Tente novamente."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;
  const m = d.medido, i = d.informado, pot = m.potencial;
  const M = MODULOS[modulo];
  const site = (nome: string) => d.sites.find((s) => s.nome === nome);

  return (
    <div className="space-y-5" data-testid={`ecossistema-${modulo}`}>
      <header>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>{M.titulo}</h1>
        <p className="text-muted-foreground text-xs mt-1">{M.sub}</p>
      </header>

      {modulo === "corporate" && <>
        <Grade>
          <Kpi titulo="Capital sob gestão" fonte="informado"><Reais c={i.corporate.aumCentavos} /></Kpi>
          <Kpi titulo="Receita recorrente mensal" fonte="informado"><Reais c={i.corporate.mrrCentavos} /></Kpi>
          <Kpi titulo="Clínicas ativas na rede" fonte="informado">{i.corporate.clinicasAtivas}</Kpi>
          <Kpi titulo="Investidores PF e PJ" fonte="informado">{i.corporate.investidoresPF} PF · {i.corporate.investidoresPJ} PJ</Kpi>
          <Kpi titulo="Marketing e aquisição acumulado" fonte="informado"><Reais c={i.corporate.marketingAcumuladoCentavos} /> · ROI {String(i.corporate.roi).replace(".", ",")}x</Kpi>
          <Kpi titulo={`Repasse PAXONG (${String(i.corporate.repassePaxongPct).replace(".", ",")}%)`} fonte="informado"><Reais c={i.corporate.repassePaxongCentavos} /></Kpi>
          <Kpi titulo="Reserva técnica B2G" fonte="informado"><Reais c={i.corporate.reservaB2gCentavos} /></Kpi>
          <Kpi titulo="Empresas cadastradas no Manager" fonte="medido">{num(m.empresasAtivas)}</Kpi>
          <Kpi titulo="Clientes ativos" fonte="medido">{num(m.clientesAtivos)}</Kpi>
          <Kpi titulo="Potencial mensal de mensalidades (mês 1)" fonte="medido"><Reais c={pot.mensalidadesMes1Centavos} /></Kpi>
          <Kpi titulo="Potencial em 12 meses" fonte="medido"><Reais c={pot.potencial12Centavos} /></Kpi>
          <Kpi titulo="Potencial em 36 meses" fonte="medido"><Reais c={pot.potencial36Centavos} /></Kpi>
        </Grade>
        <Links itens={[{ rotulo: "Transição comercial", href: "/transicao-comercial" }, { rotulo: "Planos PaxCare", href: "/paxcare-planos" }, { rotulo: "Financeiro: cobrança", href: "/financeiro/cobranca" }, { rotulo: "Sites e projetos", href: "/ecossistema/sites" }]} />
      </>}

      {modulo === "paxmed" && <>
        <Grade>
          <Kpi titulo="Empresas cadastradas" fonte="medido">{num(m.empresasAtivas)}</Kpi>
          <Kpi titulo="Clientes ativos" fonte="medido">{num(m.clientesAtivos)}</Kpi>
          <Kpi titulo="Profissionais" fonte="medido">{num(m.profissionais)}</Kpi>
          <Kpi titulo="Locais de atendimento" fonte="medido">{num(m.locais)}</Kpi>
          <Kpi titulo="Protocolos" fonte="medido">{num(m.protocolos)}</Kpi>
          <Kpi titulo="Sessões" fonte="medido">{num(m.sessoes)}</Kpi>
          <Kpi titulo="Exames lidos" fonte="medido">{num(m.examesLidos)}</Kpi>
          <Kpi titulo="Contratos B2B ativos" fonte="medido">{m.contratosB2BAtivos}</Kpi>
          <Kpi titulo="Mensalidades potenciais (mês 1)" fonte="medido"><Reais c={pot.mensalidadesMes1Centavos} /></Kpi>
          <Kpi titulo="Licenças potenciais (total)" fonte="medido"><Reais c={pot.licencasTotalCentavos} /></Kpi>
          <Kpi titulo="Receita recorrente mensal" fonte="informado"><Reais c={i.corporate.mrrCentavos} /></Kpi>
          <Kpi titulo="Clínicas ativas na rede" fonte="informado">{i.corporate.clinicasAtivas}</Kpi>
        </Grade>
        <Tabela titulo="Empresas por tipo de unidade" cab={["Tipo", "Quantidade"]} linhas={m.empresasPorTipo.map((t) => [t.tipo, t.qtd])} />
        <Tabela titulo="Planos B2B do catálogo" cab={["Código", "Plano"]} linhas={m.planosB2B.map((x) => [x.codigo, x.nome])} />
        <Carteiras lista={i.carteira} />
        <Links itens={[{ rotulo: "Transição comercial", href: "/transicao-comercial" }, { rotulo: "Cadastro de empresas", href: "/cadastros/empresas" }, { rotulo: "Agenda", href: "/agenda" }, { rotulo: "Orçamentos", href: "/orcamentos" },
          ...(site("PAXMED") ? [{ rotulo: "Projeto no Lovable", href: site("PAXMED")!.url, externo: true }, { rotulo: "paxmed.com.br", href: site("PAXMED")!.dominio!, externo: true }] : [])]} />
      </>}

      {modulo === "paxcare" && <>
        <Grade>
          <Kpi titulo="Clientes ativos (base do app)" fonte="medido">{num(m.clientesAtivos)}</Kpi>
          <Kpi titulo="Assinaturas PaxCare" fonte="medido">{num(m.assinaturasPaxcare)}</Kpi>
          <Kpi titulo="Planos B2C no catálogo" fonte="medido">{m.planosB2C.length}</Kpi>
          <Kpi titulo="Cobranças Asaas registradas" fonte="medido">{num(m.cobrancasAsaas)}</Kpi>
          <Kpi titulo="Investidores PF e PJ" fonte="informado">{i.corporate.investidoresPF + i.corporate.investidoresPJ}</Kpi>
        </Grade>
        <Tabela titulo="Planos PaxCare B2C (valor-base mensal)" cab={["Plano", "Situação", "Mensalidade", "Desconto no excedente"]}
          linhas={m.planosB2C.map((x) => [<b key="n">{x.nome}</b>, x.status, <Reais key="p" c={x.precoCentavos} />, x.descontoPct === null ? "—" : `${String(x.descontoPct).replace(".", ",")}%`])} />
        <Links itens={[{ rotulo: "Planos PaxCare", href: "/paxcare-planos" }, { rotulo: "PaxCare direto (app)", href: "/area" }, { rotulo: "Vitrine PAXPHARMA", href: "/paxcare-vitrine" },
          ...(site("PAXCARE") ? [{ rotulo: "Projeto no Lovable", href: site("PAXCARE")!.url, externo: true }, { rotulo: "paxcare.com.br", href: site("PAXCARE")!.dominio!, externo: true }] : [])]} />
      </>}

      {modulo === "paxhome" && <>
        <Grade>
          <Kpi titulo="Profissionais cadastrados" fonte="medido">{num(m.profissionais)}</Kpi>
          <Kpi titulo="Sessões registradas" fonte="medido">{num(m.sessoes)}</Kpi>
          <Kpi titulo="Locais" fonte="medido">{num(m.locais)}</Kpi>
          <Kpi titulo="Protocolos" fonte="medido">{num(m.protocolos)}</Kpi>
        </Grade>
        <Links itens={[{ rotulo: "Agenda", href: "/agenda" }, { rotulo: "Cadastro de empresas", href: "/cadastros/empresas" }]} />
      </>}

      {(modulo === "paxprice" || modulo === "paxpharma") && <>
        <Grade>
          <Kpi titulo="Substâncias cadastradas" fonte="medido">{num(m.substancias)}</Kpi>
          <Kpi titulo="Orçamentos" fonte="medido">{num(m.orcamentos)}</Kpi>
          <Kpi titulo="Protocolos" fonte="medido">{num(m.protocolos)}</Kpi>
          <Kpi titulo="Itens de estoque" fonte="medido">{num(m.itensEstoque)}</Kpi>
        </Grade>
        <Links itens={[{ rotulo: "Orçamentos", href: "/orcamentos" }, { rotulo: "Compras", href: "/compras" }, { rotulo: "Vitrine PAXPHARMA", href: "/paxcare-vitrine" }]} />
      </>}

      {modulo === "paxlab" && <>
        <Grade>
          <Kpi titulo="Itens de estoque" fonte="medido">{num(m.itensEstoque)}</Kpi>
          <Kpi titulo="Substâncias" fonte="medido">{num(m.substancias)}</Kpi>
          <Kpi titulo="Notas fiscais" fonte="medido">{num(m.notasFiscais)}</Kpi>
        </Grade>
        <Links itens={[{ rotulo: "Compras", href: "/compras" }, { rotulo: "Vitrine", href: "/vitrine" }]} />
      </>}

      {modulo === "paxinvest" && <>
        <Grade>
          <Kpi titulo="Capital sob gestão" fonte="informado"><Reais c={i.corporate.aumCentavos} /></Kpi>
          <Kpi titulo="Clínicas investidoras" fonte="informado">{i.corporate.clinicasAtivas}</Kpi>
          <Kpi titulo="Investidores PF" fonte="informado">{i.corporate.investidoresPF}</Kpi>
          <Kpi titulo="Investidores PJ" fonte="informado">{i.corporate.investidoresPJ}</Kpi>
        </Grade>
        <Tabela titulo="Rentabilidade por prazo de permanência" cab={["Prazo", "Ao mês", "Ao ano"]}
          linhas={i.rentabilidade.map((r) => [`${r.prazoMeses} meses`, `${String(r.aoMesPct).replace(".", ",")}%`, `${String(r.aoAnoPct).replace(".", ",")}%`])} />
        <Carteiras lista={i.carteira} />
        <Links itens={[{ rotulo: "Visão Corporate", href: "/ecossistema/corporate" }, { rotulo: "Financeiro: cobrança", href: "/financeiro/cobranca" }]} />
      </>}

      {modulo === "paxong" && <>
        <Grade>
          <Kpi titulo="Fundo assistencial" fonte="informado"><Reais c={i.paxong.fundoCentavos} /></Kpi>
          <Kpi titulo="Atendimentos a preço de custo" fonte="informado">{i.paxong.atendimentos}</Kpi>
          <Kpi titulo="Implantes entregues" fonte="informado">{i.paxong.implantes}</Kpi>
          <Kpi titulo="Sessões de vitaminas e minerais" fonte="informado">{i.paxong.sessoesVitaminas}</Kpi>
          <Kpi titulo="Clínicas credenciadas" fonte="informado">{i.paxong.clinicasCredenciadas}</Kpi>
        </Grade>
        <Tabela titulo="Catálogo a preço de custo" cab={["Procedimento", "Valor"]} linhas={i.catalogoPrecoCusto.map((c) => [c.item, <Reais key="v" c={c.centavos} />])} />
        <Links itens={[{ rotulo: "Cadastro de empresas", href: "/cadastros/empresas" }, { rotulo: "Agenda", href: "/agenda" }]} />
      </>}

      {modulo === "b2g" && <>
        <Grade>
          <Kpi titulo="Reserva técnica B2G" fonte="informado"><Reais c={i.corporate.reservaB2gCentavos} /></Kpi>
          <Kpi titulo="Substâncias cadastradas" fonte="medido">{num(m.substancias)}</Kpi>
          <Kpi titulo="Itens de estoque" fonte="medido">{num(m.itensEstoque)}</Kpi>
        </Grade>
        <Links itens={[{ rotulo: "B2G: Governo", href: "/b2g" }, { rotulo: "Compras", href: "/compras" }]} />
      </>}

      {modulo === "sites" && <Tabela titulo={`Projetos do ecossistema (${d.sites.length})`} cab={["Projeto", "Situação", "Projeto no Lovable", "Domínio"]}
        linhas={d.sites.map((s) => [<b key="n">{s.nome}</b>, s.situacao, <a key="u" className="underline" href={s.url} target="_blank" rel="noopener noreferrer">Abrir</a>,
          s.dominio ? <a key="d" className="underline" href={s.dominio} target="_blank" rel="noopener noreferrer">{s.dominio.replace("https://", "")}</a> : "—"])} />}
    </div>
  );
}
