// Ordens de serviço: lista completa com filtro por etapa e por clínica. O caso abre na seção "Caso e 3D".
import { useState } from "react";
import { PackageOpen, Search } from "lucide-react";
import { PAX_PROTETICO_ROTULO } from "../../odontoMapa";
import {
  CELULA_CLINICA, CELULA_ENTREGA, CELULA_ETAPA, CELULA_ORDEM, CELULA_TRABALHO, CELULA_VALOR, LINHA_ORDENS, TABELA_ORDENS, TBODY_ORDENS,
  Cartao, Selo, ValorDaLinha, Vazio, dataBr, descricaoDente, osCodigo, seloDaEtapa, trabalhoDoCaso, type SecaoProps } from "../proteticoUi";

const semAcento = (t: string): string => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function OrdensServico({ panorama: p, irPara, filtro, somenteLeitura, onReceber }: SecaoProps) {
  const [busca, setBusca] = useState("");
  const termo = semAcento(busca.trim());
  const acha = (c: (typeof p.casos)[number]): boolean =>
    termo === "" || semAcento([osCodigo(c.id), c.clienteRef, c.clinicaOrigemNome ?? "", c.servico, c.dente, c.material ?? "", c.cor ?? ""].join(" ")).includes(termo);
  const lista = p.casos.filter((c) => (filtro.etapa === null || c.etapaOrdem === filtro.etapa) && (filtro.clinica === null || (c.clinicaOrigemNome ?? "Sem clínica informada") === filtro.clinica) && acha(c));
  const conta = (ordem: number) => p.casos.filter((c) => c.etapaOrdem === ordem).length;
  const chip = (ativo: boolean) => `px-2.5 py-1 text-[11px] font-black uppercase ${ativo ? "concave-3d" : "btn-3d-soft"}`;
  return (
    <div className="flex flex-col gap-3" data-testid="secao-ordens">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">{p.rotulos.produto_nome ?? PAX_PROTETICO_ROTULO}</p>
          <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Ordens de serviço</h2>
          <p className="text-sm text-muted-foreground">Todas as ordens do laboratório, da chegada ao envio.</p></div>
        <button type="button" data-testid="receber-caso" className="btn-3d inline-flex items-center gap-1.5 px-3 py-2 text-[11px] font-black uppercase" onClick={onReceber} disabled={somenteLeitura}>
          <PackageOpen className="h-4 w-4" /> {p.rotulos.botao_recepcao ?? "Chegada do Caso"}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por etapa">
        <button type="button" className={chip(filtro.etapa === null)} onClick={() => irPara("ordens", { filtro: { etapa: null } })}>Todas ({p.casos.length})</button>
        {p.etapas.map((e) => (
          <button key={e.ordem} type="button" data-testid={`filtro-etapa-${e.ordem}`} className={chip(filtro.etapa === e.ordem)} onClick={() => irPara("ordens", { filtro: { etapa: e.ordem } })}>{e.rotulo} ({conta(e.ordem)})</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider">
        <Search className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Buscar</span>
        <input type="search" data-testid="busca-ordens" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Paciente, clínica ou número da ordem"
          className="field-engraved w-full max-w-md px-2 py-1.5 text-sm font-normal normal-case tracking-normal" />
      </label>
      {filtro.clinica && (
        <p className="text-xs">Clínica: <strong>{filtro.clinica}</strong>{" "}
          <button type="button" className="font-black uppercase text-primary underline-offset-2 hover:underline" onClick={() => irPara("ordens", { filtro: { clinica: null } })}>Limpar filtro</button></p>
      )}
      <Cartao titulo={`Ordens (${lista.length})`}>
        {lista.length === 0 ? <Vazio>Nenhuma ordem neste filtro.</Vazio> : (
          <div className="overflow-x-auto">
            <table className={`${TABELA_ORDENS} md:min-w-[640px]`} data-testid="tabela-ordens">
              <thead className="max-md:hidden"><tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <th className="p-1.5">Ordem</th><th className="p-1.5">Clínica / paciente</th><th className="p-1.5">Trabalho</th><th className="p-1.5">Etapa</th><th className="p-1.5">Entrega</th><th className="p-1.5 text-right">Valor</th>
              </tr></thead>
              <tbody className={TBODY_ORDENS}>
                {lista.map((c) => (
                  <tr key={c.id} className={LINHA_ORDENS}>
                    <td className={CELULA_ORDEM}><button type="button" data-testid={`abrir-${c.id}`} className="font-black text-primary underline-offset-2 hover:underline" onClick={() => irPara("caso", { casoId: c.id })}>{osCodigo(c.id)}</button></td>
                    <td className={CELULA_CLINICA}><strong className="block">{c.clinicaOrigemNome ?? "—"}</strong><small className="text-muted-foreground">{c.clienteRef}</small></td>
                    <td className={CELULA_TRABALHO}>{trabalhoDoCaso(c)}<small className="block text-muted-foreground">{descricaoDente(c.dente)}{c.material ? ` · ${c.material}` : ""}{c.cor ? ` · ${c.cor}` : ""}</small></td>
                    <td className={CELULA_ETAPA}>{seloDaEtapa(p, c)}{c.atrasado && <span className="ml-1"><Selo tom="erro">Atrasada</Selo></span>}{c.espessuraCritica && <span className="ml-1"><Selo tom="atencao">Fina</Selo></span>}</td>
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
  );
}
