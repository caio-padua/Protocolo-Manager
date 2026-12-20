// Fresadora: sala de máquinas. Status gravado no banco; "em produção" exige escolher o caso que está na máquina.
import { useState } from "react";
import { Wrench } from "lucide-react";
import { mudarStatusEquipamento, type Equipamento, type StatusEquipamento } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, Selo, Vazio, dataBr, osCodigo, seloDaEtapa, ultimaOrdem, useAcao, type SecaoProps } from "../proteticoUi";

const NOME_STATUS: Record<StatusEquipamento, string> = { disponivel: "Disponível", em_producao: "Em produção", manutencao: "Manutenção" };

function CartaoMaquina({ e, p, somenteLeitura, empresaRef }: { e: Equipamento } & Pick<SecaoProps, "somenteLeitura" | "empresaRef"> & { p: SecaoProps["panorama"] }) {
  const acao = useAcao(empresaRef);
  const [escolhido, setEscolhido] = useState("");
  const ultima = ultimaOrdem(p);
  // Casos ainda em produção e que não estão em outra máquina.
  const livres = p.casos.filter((c) => c.etapaOrdem < ultima && !p.equipamentos.some((o) => o.id !== e.id && o.casoId === c.id));
  const trocar = (s: StatusEquipamento, caso?: number) => void acao.rodar(() => mudarStatusEquipamento(e.id, s, caso));
  return (
    <li data-testid={`maquina-${e.id}`} data-status={e.status} className="concave-3d flex flex-col gap-2 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <span><strong className="block text-sm">{e.nome}</strong><small className="text-muted-foreground">{e.tipo === "fresadora" ? "Fresadora" : "Impressora 3D"}{e.observacao ? ` · ${e.observacao}` : ""}</small></span>
        <Selo tom={e.status === "disponivel" ? "ok" : e.status === "em_producao" ? "atencao" : "erro"}>{NOME_STATUS[e.status]}</Selo>
      </div>
      <p>Trabalho atual: <strong>{e.casoId ? osCodigo(e.casoId) : "nenhum"}</strong></p>
      <div className="flex flex-wrap items-end gap-1.5">
        <button type="button" className="btn-3d-soft px-2.5 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || e.status === "disponivel"} onClick={() => trocar("disponivel")}>Liberar</button>
        <button type="button" className="btn-3d-soft px-2.5 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || e.status === "manutencao"} onClick={() => trocar("manutencao")}>Manutenção</button>
        <select aria-label={`Caso para ${e.nome}`} data-testid={`caso-maquina-${e.id}`} className="field-engraved px-2 py-1.5 text-xs" value={escolhido} onChange={(ev) => setEscolhido(ev.target.value)} disabled={somenteLeitura || acao.ocupado}>
          <option value="">Escolher caso…</option>
          {livres.map((c) => <option key={c.id} value={c.id}>{osCodigo(c.id)} · {c.servico}</option>)}
        </select>
        <button type="button" data-testid={`produzir-${e.id}`} className="btn-3d px-2.5 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || !escolhido} onClick={() => trocar("em_producao", Number(escolhido))}>Pôr em produção</button>
      </div>
      <Aviso msg={acao.msg} />
    </li>
  );
}

export function Fresadora({ panorama: p, somenteLeitura, empresaRef, irPara }: SecaoProps) {
  const ultima = ultimaOrdem(p);
  const fila = p.casos.filter((c) => c.etapaOrdem < ultima).sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999"));
  return (
    <div className="flex flex-col gap-3" data-testid="secao-fresadora">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Sala de máquinas</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Fresadora</h2>
        <p className="text-sm text-muted-foreground">Equipamentos de usinagem e impressão. Os eventos são registrados aqui; não há ligação automática com a máquina.</p></div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Cartao titulo="Equipamentos" icone={<Wrench className="h-3.5 w-3.5" />}>
          {p.equipamentos.length === 0 ? <Vazio>Nenhum equipamento cadastrado.</Vazio> : (
            <ul className="flex flex-col gap-2">{p.equipamentos.map((e) => <CartaoMaquina key={e.id} e={e} p={p} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />)}</ul>
          )}
          {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
          <p className="text-[11px] text-muted-foreground">Fresas disponíveis, desgaste, falhas e manutenção: não registrados nesta etapa.</p>
        </Cartao>
        <Cartao titulo={`Fila de trabalhos (${fila.length})`} testid="fila-trabalhos">
          {fila.length === 0 ? <Vazio>Nenhum trabalho em produção.</Vazio> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <thead><tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground"><th className="p-1.5">Ordem</th><th className="p-1.5">Trabalho</th><th className="p-1.5">Etapa</th><th className="p-1.5">Prazo</th><th className="p-1.5">Máquina</th></tr></thead>
                <tbody>
                  {fila.map((c) => (
                    <tr key={c.id} className="border-t border-border/50">
                      <td className="p-1.5"><button type="button" className="font-black text-primary underline-offset-2 hover:underline" onClick={() => irPara("caso", { casoId: c.id })}>{osCodigo(c.id)}</button></td>
                      <td className="p-1.5">{c.servico}<small className="block text-muted-foreground">Dente {c.dente}</small></td>
                      <td className="p-1.5">{seloDaEtapa(p, c)}</td>
                      <td className="p-1.5 whitespace-nowrap">{dataBr(c.prazo)}</td>
                      <td className="p-1.5">{p.equipamentos.find((e) => e.casoId === c.id)?.nome ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Cartao>
      </div>
    </div>
  );
}
