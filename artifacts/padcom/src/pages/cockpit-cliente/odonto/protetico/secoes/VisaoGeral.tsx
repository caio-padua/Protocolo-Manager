// Visão geral do laboratório: indicadores, esteira, ordens em destaque, equipamentos e estoque. Tudo vem do servidor (nada calculado aqui).
import type { ReactElement } from "react";
import { AlertTriangle, CircleDollarSign, ClipboardList, Clock, Flame, PackageOpen, Wrench } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import {
  CELULA_CLINICA, CELULA_ENTREGA, CELULA_ETAPA, CELULA_ORDEM, CELULA_TRABALHO, CELULA_VALOR, LINHA_ORDENS, TABELA_ORDENS, TBODY_ORDENS,
  Cartao, Selo, ValorDaLinha, ValorOuBloqueio, Vazio, dataBr, descricaoDente, osCodigo, seloDaEtapa, trabalhoDoCaso, ultimaOrdem, type SecaoProps } from "../proteticoUi";

const saudacao = (): string => {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia." : h < 18 ? "Boa tarde." : "Boa noite.";
};
const dataLonga = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

export function VisaoGeral({ panorama: p, irPara }: SecaoProps) {
  const ind = p.indicadores;
  const ultima = ultimaOrdem(p);
  const maiorEtapa = Math.max(1, ...p.etapas.map((e) => p.casos.filter((c) => c.etapaOrdem === e.ordem).length));
  // Alertas primeiro; depois as ordens ainda em produção, da movimentação mais recente para a mais antiga; empate pelo prazo.
  const destaque = [...p.casos]
    .sort((a, b) => Number(b.comAlerta) - Number(a.comAlerta) || Number(a.etapaOrdem >= ultima) - Number(b.etapaOrdem >= ultima)
      || (b.atualizadoEm ?? "").localeCompare(a.atualizadoEm ?? "") || (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"))
    .slice(0, 5);
  const fresadorasOcupadas = p.equipamentos.filter((e) => e.tipo === "fresadora" && e.status === "em_producao").length;
  const fresadoras = p.equipamentos.filter((e) => e.tipo === "fresadora").length;
  const fornoRodando = p.forno.filter((l) => l.minutosRestantes !== null && l.minutosRestantes > 0).length;
  const estoqueEssencial = [...p.estoque].sort((a, b) => Number(b.abaixoDoMinimo) - Number(a.abaixoDoMinimo) || a.quantidade / (a.minimo || 1) - b.quantidade / (b.minimo || 1)).slice(0, 4);

  const kpis: { rotulo: string; icone: ReactElement; valor: ReactElement; nota: string; alerta?: boolean }[] = [
    { rotulo: "Ordens em produção", icone: <ClipboardList className="h-4 w-4" />, valor: <Numeral>{ind.ordensEmProducao}</Numeral>, nota: "em diferentes etapas" },
    { rotulo: "Entregas de hoje", icone: <Clock className="h-4 w-4" />, valor: <Numeral>{ind.entregasHoje}</Numeral>, nota: "pedidos com prazo hoje" },
    { rotulo: "Ordens com alerta", icone: <AlertTriangle className="h-4 w-4" />, valor: <Numeral>{ind.ordensComAlerta}</Numeral>, nota: "atraso ou espessura abaixo do mínimo do material", alerta: ind.ordensComAlerta > 0 },
    { rotulo: "Itens para repor", icone: <PackageOpen className="h-4 w-4" />, valor: ind.itensParaRepor === null ? <ValorOuBloqueio centavos={null} /> : <Numeral>{ind.itensParaRepor}</Numeral>, nota: "abaixo do estoque mínimo", alerta: (ind.itensParaRepor ?? 0) > 0 },
    { rotulo: "Valor em produção", icone: <CircleDollarSign className="h-4 w-4" />, valor: <ValorOuBloqueio centavos={ind.valorEmProducaoCentavos} />, nota: "ordens ainda no laboratório" },
  ];

  return (
    <div className="flex flex-col gap-4" data-testid="secao-visao-geral">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Seu laboratório, sob controle</p>
          <h2 className="text-3xl font-extrabold leading-tight" style={{ fontFamily: "var(--app-font-display)" }}>{saudacao()}</h2>
          <p className="text-sm text-muted-foreground">Acompanhe a produção e cuide de cada detalhe, do pedido à entrega.</p>
        </div>
        <p className="text-right text-xs text-muted-foreground"><strong className="block text-sm text-foreground first-letter:uppercase">{dataLonga(p.hoje)}</strong>{p.empresaNome}</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5" data-testid="kpis">
        {kpis.map((k) => (
          <div key={k.rotulo} className="screen-3d flex flex-col gap-1 p-3" data-alerta={k.alerta ? "true" : "false"}>
            <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">{k.rotulo}<span className="text-primary">{k.icone}</span></div>
            <b className={`text-2xl leading-none ${k.alerta ? "text-red-600" : ""}`}>{k.valor}</b>
            <small className="text-[11px] text-muted-foreground">{k.nota}</small>
          </div>
        ))}
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="panel-3d-hero flex flex-wrap items-center justify-between gap-3 p-4" style={{ background: "linear-gradient(135deg,#17263b,#10203a 70%)", color: "#e8dcc0" }}>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#d9c39b]">Caso e visualizador 3D</p>
              <h3 className="text-xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Precisão em cada detalhe.</h3>
              <p className="max-w-md text-xs text-[#cbd2d8]">Revise os casos, confira a espessura e mantenha a produção em movimento.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-3d px-3 py-2 text-[11px] font-black uppercase" onClick={() => irPara("caso")}>Abrir caso e 3D</button>
              <button type="button" className="btn-3d-soft px-3 py-2 text-[11px] font-black uppercase" onClick={() => irPara("ordens", { filtro: { etapa: null, clinica: null } })}>Ver ordens de serviço</button>
            </div>
          </div>

          <Cartao titulo="Esteira de produção" testid="esteira-resumo"
            acao={<button type="button" className="text-[11px] font-black uppercase text-primary underline-offset-2 hover:underline" onClick={() => irPara("ordens", { filtro: { etapa: null, clinica: null } })}>Ver todas as ordens</button>}>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
              {p.etapas.map((e) => {
                const n = p.casos.filter((c) => c.etapaOrdem === e.ordem).length;
                return (
                  <li key={e.ordem}>
                    <button type="button" data-testid={`etapa-${e.ordem}`} className="concave-3d flex h-full w-full flex-col gap-1 p-2 text-left"
                      onClick={() => irPara("ordens", { filtro: { etapa: e.ordem, clinica: null } })}>
                      <span className="text-[10px] font-black uppercase leading-tight text-muted-foreground">{e.rotulo}</span>
                      <strong className="text-xl leading-none"><Numeral>{n}</Numeral></strong>
                      <i className="block h-1 bg-primary/70" style={{ width: `${Math.max(8, (n / maiorEtapa) * 100)}%` }} />
                    </button>
                  </li>
                );
              })}
            </ol>
          </Cartao>

          <Cartao titulo="Ordens em destaque" testid="ordens-destaque"
            acao={<button type="button" className="text-[11px] font-black uppercase text-primary underline-offset-2 hover:underline" onClick={() => irPara("ordens")}>Ver todas</button>}>
            {destaque.length === 0 ? <Vazio>Nenhuma ordem ainda. Use o botão de recebimento para registrar a primeira.</Vazio> : (
              <div className="overflow-x-auto">
                <table className={`${TABELA_ORDENS} md:min-w-[560px]`}>
                  <thead className="max-md:hidden"><tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                    <th className="p-1.5">Ordem</th><th className="p-1.5">Clínica / paciente</th><th className="p-1.5">Trabalho</th><th className="p-1.5">Etapa</th><th className="p-1.5">Entrega</th><th className="p-1.5 text-right">Valor</th>
                  </tr></thead>
                  <tbody className={TBODY_ORDENS}>
                    {destaque.map((c) => (
                      <tr key={c.id} className={LINHA_ORDENS}>
                        <td className={CELULA_ORDEM}><button type="button" className="font-black text-primary underline-offset-2 hover:underline" onClick={() => irPara("caso", { casoId: c.id })}>{osCodigo(c.id)}</button></td>
                        <td className={CELULA_CLINICA}><strong className="block">{c.clinicaOrigemNome ?? "—"}</strong><small className="text-muted-foreground">{c.clienteRef}</small></td>
                        <td className={CELULA_TRABALHO}>{trabalhoDoCaso(c)}<small className="block text-muted-foreground">{descricaoDente(c.dente)}{c.material ? ` · ${c.material}` : ""}</small></td>
                        <td className={CELULA_ETAPA}>{seloDaEtapa(p, c)}{c.atrasado && <span className="ml-1"><Selo tom="erro">Atrasada</Selo></span>}</td>
                        <td className={CELULA_ENTREGA}>{dataBr(c.prazo)}</td>
                        <td className={CELULA_VALOR}><ValorDaLinha caso={c} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Cartao>
        </div>

        <div className="flex flex-col gap-3">
          <Cartao titulo="Equipamentos" icone={<Wrench className="h-3.5 w-3.5" />} testid="equipamentos-resumo"
            acao={<button type="button" className="text-[11px] font-black uppercase text-primary underline-offset-2 hover:underline" onClick={() => irPara("fresadora")}>Gerenciar</button>}>
            <p className="text-[11px] text-muted-foreground">Fresadoras ocupadas: <strong className="text-foreground"><Numeral>{fresadorasOcupadas}</Numeral> de <Numeral>{fresadoras}</Numeral></strong></p>
            <ul className="flex flex-col gap-1.5">
              {p.equipamentos.map((e) => (
                <li key={e.id} className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                  <span><strong className="block">{e.nome}</strong><small className="text-muted-foreground">{e.casoId ? osCodigo(e.casoId) : e.observacao ?? "Sem trabalho"}</small></span>
                  <Selo tom={e.status === "em_producao" ? "atencao" : e.status === "disponivel" ? "ok" : "erro"}>{e.status === "em_producao" ? "Em produção" : e.status === "disponivel" ? "Disponível" : "Manutenção"}</Selo>
                </li>
              ))}
              <li className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                <span className="flex items-center gap-1.5"><Flame className="h-3.5 w-3.5" /><strong>Forno</strong></span>
                <Selo tom={fornoRodando > 0 ? "atencao" : "neutro"}>{fornoRodando > 0 ? `${fornoRodando} em andamento` : "Parado"}</Selo>
              </li>
            </ul>
          </Cartao>

          <Cartao titulo="Estoque essencial" icone={<PackageOpen className="h-3.5 w-3.5" />} testid="estoque-resumo"
            acao={<button type="button" className="text-[11px] font-black uppercase text-primary underline-offset-2 hover:underline" onClick={() => irPara("estoque")}>Ver estoque</button>}>
            {estoqueEssencial.length === 0 ? <Vazio>Nenhum material cadastrado.</Vazio> : (
              <ul className="flex flex-col gap-1.5">
                {estoqueEssencial.map((i) => (
                  <li key={i.id} data-baixo={i.abaixoDoMinimo} className="concave-3d flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                    <span>{i.item}{i.cor && i.cor !== "—" ? ` ${i.cor}` : ""}</span>
                    <strong className={i.abaixoDoMinimo ? "text-red-600" : ""}><Numeral>{i.quantidade.toLocaleString("pt-BR")}</Numeral> {i.unidade}</strong>
                  </li>
                ))}
              </ul>
            )}
            {ind.itensParaRepor !== null && ind.itensParaRepor > 0 && (
              <p role="status" className="paxter-alert paxter-alert-amber flex items-center gap-2 px-2.5 py-2 text-[11px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {ind.itensParaRepor} {ind.itensParaRepor === 1 ? "material abaixo do mínimo" : "materiais abaixo do mínimo"}.
              </p>
            )}
          </Cartao>
        </div>
      </div>
    </div>
  );
}
