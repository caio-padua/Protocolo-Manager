// Atalhos do DentalWorks no cockpit do laboratório: ocupam o lugar dos botões clínicos que um protético não usa (seis avaliações e o Pulso Diário). Configurável; nada é apagado.
// Desativar o atalho devolve o botão original. Os botões originais continuam intactos nas demais categorias.
import { useState } from "react";
import { Zap } from "lucide-react";
import { AVALIACOES, TIPOS_AVALIACAO } from "@workspace/avaliacoes-corporais";
import { salvarAtalhoProtetico, type AtalhoProtetico, type PanoramaProtetico } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, useAcao } from "../proteticoUi";
import { SUBSTITUI_PULSO } from "../atalhosContexto";

export const DESTINOS_ATALHO: { chave: string; rotulo: string }[] = [
  { chave: "producao_3d", rotulo: "Produção 3D (Caso e 3D)" },
  { chave: "fresadora", rotulo: "Fresadora" },
  { chave: "forno", rotulo: "Forno" },
  { chave: "estoque", rotulo: "Estoque e compras" },
  { chave: "ordens", rotulo: "Ordens de serviço" },
  { chave: "clinicas", rotulo: "Clínicas" },
  { chave: "financeiro", rotulo: "Financeiro" },
  { chave: "visao_geral", rotulo: "Visão geral" },
  { chave: "modulos", rotulo: "Módulos" },
];

/** Botões do cartão do cliente que um atalho pode substituir (o Pulso Diário leva junto o botão Diretriz). */
export const BOTOES_SUBSTITUIVEIS: { chave: string; rotulo: string }[] = [
  ...TIPOS_AVALIACAO.map((t) => ({ chave: t as string, rotulo: AVALIACOES[t].titulo })),
  { chave: SUBSTITUI_PULSO, rotulo: "Pulso Diário (com Diretriz)" },
];
export const POSICOES_ATALHO = BOTOES_SUBSTITUIVEIS.length;

function LinhaAtalho({ slot, atual, usados, somenteLeitura, empresaRef }: { slot: number; atual: AtalhoProtetico | undefined; usados: readonly string[]; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const livre = BOTOES_SUBSTITUIVEIS.find((b) => !usados.includes(b.chave))?.chave ?? BOTOES_SUBSTITUIVEIS[0].chave;
  const [substitui, setSubstitui] = useState<string>(atual?.substitui ?? livre);
  const [destino, setDestino] = useState<string>(atual?.atalho ?? DESTINOS_ATALHO[(slot - 1) % DESTINOS_ATALHO.length].chave);
  const [rotulo, setRotulo] = useState<string>(atual?.rotulo ?? DESTINOS_ATALHO[(slot - 1) % DESTINOS_ATALHO.length].rotulo.split(" (")[0]);
  const [ativo, setAtivo] = useState<boolean>(atual?.ativo ?? true);
  const valido = rotulo.trim().length > 0 && rotulo.trim().length <= 24;
  return (
    <li data-testid={`atalho-slot-${slot}`} className="concave-3d grid grid-cols-1 gap-2 p-2.5 text-xs md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_auto_auto] md:items-end">
      <label className="text-[10px] font-black uppercase tracking-wider">Botão {slot} substitui
        <select data-testid={`atalho-substitui-${slot}`} className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={substitui} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setSubstitui(e.target.value)}>
          {BOTOES_SUBSTITUIVEIS.map((b) => <option key={b.chave} value={b.chave}>{b.rotulo}</option>)}
        </select>
      </label>
      <label className="text-[10px] font-black uppercase tracking-wider">Abre
        <select data-testid={`atalho-destino-${slot}`} className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={destino} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setDestino(e.target.value)}>
          {DESTINOS_ATALHO.map((d) => <option key={d.chave} value={d.chave}>{d.rotulo}</option>)}
        </select>
      </label>
      <label className="text-[10px] font-black uppercase tracking-wider">Nome no botão (até 24)
        <input data-testid={`atalho-rotulo-${slot}`} maxLength={24} className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={rotulo} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setRotulo(e.target.value)} />
      </label>
      <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
        <input data-testid={`atalho-ativo-${slot}`} type="checkbox" checked={ativo} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setAtivo(e.target.checked)} /> Ativo
      </label>
      <button type="button" data-testid={`atalho-salvar-${slot}`} className="btn-3d-soft px-3 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || !valido}
        onClick={() => void acao.rodar(() => salvarAtalhoProtetico(slot, { substitui, atalho: destino, rotulo: rotulo.trim(), ativo }))}>Salvar</button>
      <div className="md:col-span-5"><Aviso msg={acao.msg} /></div>
    </li>
  );
}

export function EditorAtalhos({ panorama: p, somenteLeitura, empresaRef }: { panorama: PanoramaProtetico; somenteLeitura: boolean; empresaRef: number | null }) {
  const porSlot = (n: number) => p.atalhos.find((a) => a.slot === n);
  const chaveForm = JSON.stringify(p.atalhos.map((a) => [a.slot, a.substitui, a.atalho, a.rotulo, a.ativo]));
  return (
    <Cartao titulo="Atalhos no cockpit" icone={<Zap className="h-3.5 w-3.5" />} testid="editor-atalhos">
      <p className="text-xs text-muted-foreground">Os botões clínicos que um protético não usa podem virar atalhos do DentalWorks. Resumo, Mensagens e Imagens ficam como estão. Desative o atalho para voltar ao botão original. Nada é apagado.</p>
      <ul className="flex flex-col gap-2" key={chaveForm}>
        {Array.from({ length: POSICOES_ATALHO }, (_, i) => i + 1).map((n) => (
          <LinhaAtalho key={n} slot={n} atual={porSlot(n)} usados={p.atalhos.filter((a) => a.slot !== n && a.ativo).map((a) => a.substitui)} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
        ))}
      </ul>
      {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
    </Cartao>
  );
}
