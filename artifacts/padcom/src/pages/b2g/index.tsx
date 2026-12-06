type Estado = "existe" | "nao_existe";
const ETAPAS = [
  ["1", "Produto sólido em clínicas privadas", "Em curso"],
  ["2", "Piloto municipal com programa criado por lei e orçamento", "Não iniciada"],
  ["3", "Laboratório injetável (licença sanitária e Anvisa)", "Não iniciada"],
  ["4", "Licitação aberta com especificação neutra", "Não iniciada"],
] as const;
const CAPACIDADES: [string, Estado][] = [
  ["Várias clínicas isoladas", "existe"],
  ["Estoque com reserva e mínimo", "existe"],
  ["Compras com aprovação e histórico", "existe"],
  ["Prontuário e prescrição", "existe"],
  ["Perfil de gestor público somente leitura", "nao_existe"],
  ["Relatório de estoque e consumo por unidade", "nao_existe"],
  ["Relatório de produção sem identificar cliente", "nao_existe"],
  ["Dado anonimizado para gestão", "nao_existe"],
  ["Contrato de operador e termo de uso público", "nao_existe"],
  ["Indicadores de resultado clínico", "nao_existe"],
];

export default function B2G() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 p-3 sm:p-6">
      <header className="panel-3d space-y-2 p-4">
        <h1 className="text-xl font-bold uppercase tracking-widest">B2G: venda para governo</h1>
        <p className="concave-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider" role="status">Tela parcial: apenas planejamento</p>
        <p className="text-sm">Esta tela só mostra o plano. Ainda não há dados de governo, gestor público nem relatórios. Texto completo em <code>docs/estrategia/B2G-PILOTO-MUNICIPAL.md</code>.</p>
      </header>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Etapas">
        <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">Etapas recomendadas</div>
        {ETAPAS.map(([n, t, s]) => (
          <div key={n} className="concave-3d flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0"><b>{n}.</b> {t}</span>
            <span className="w-28 shrink-0 text-center text-xs font-bold uppercase">{s}</span>
          </div>
        ))}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Capacidades">
        <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">O que já existe e o que falta</div>
        {CAPACIDADES.map(([t, e]) => (
          <div key={t} className="concave-3d flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0">{t}</span>
            <span className="w-28 shrink-0 text-center text-xs font-bold uppercase">{e === "existe" ? "Existe" : "Não existe"}</span>
          </div>
        ))}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Cuidados">
        <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">Antes de agir, consultar advogado</div>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Lei eleitoral: em ano de eleição, serviço gratuito só em programa já previsto em lei e orçamento.</li>
          <li>Conflito de interesse: separar quem vende o sistema de quem fornece o insumo.</li>
          <li>Dados de saúde: LGPD (Lei Geral de Proteção de Dados) e contrato de operador.</li>
        </ul>
      </section>
    </div>
  );
}
