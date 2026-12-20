// Atalhos do DentalWorks no cockpit do laboratório: ocupam o lugar de até dois botões de avaliação. Configurável; nada é apagado.
// Desativar o atalho devolve o botão original. Os botões originais continuam intactos nas demais categorias.
import { useState } from "react";
import { Zap } from "lucide-react";
import { AVALIACOES, TIPOS_AVALIACAO } from "@workspace/avaliacoes-corporais";
import { salvarAtalhoProtetico, type AtalhoProtetico, type PanoramaProtetico } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, useAcao } from "../proteticoUi";

export const DESTINOS_ATALHO: { chave: string; rotulo: string }[] = [
  { chave: "producao_3d", rotulo: "Produção 3D (Caso e 3D)" },
  { chave: "fresadora", rotulo: "Fresadora" },
  { chave: "forno", rotulo: "Forno" },
  { chave: "estoque", rotulo: "Estoque e compras" },
];

function LinhaAtalho({ slot, atual, usado, somenteLeitura, empresaRef }: { slot: 1 | 2; atual: AtalhoProtetico | undefined; usado: string | null; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const livre = TIPOS_AVALIACAO.find((t) => t !== usado) ?? TIPOS_AVALIACAO[0];
  const [substitui, setSubstitui] = useState<string>(atual?.substitui ?? livre);
  const [destino, setDestino] = useState<string>(atual?.atalho ?? DESTINOS_ATALHO[slot - 1].chave);
  const [rotulo, setRotulo] = useState<string>(atual?.rotulo ?? DESTINOS_ATALHO[slot - 1].rotulo.split(" (")[0]);
  const [ativo, setAtivo] = useState<boolean>(atual?.ativo ?? true);
  const valido = rotulo.trim().length > 0 && rotulo.trim().length <= 24;
  return (
    <li data-testid={`atalho-slot-${slot}`} className="concave-3d grid grid-cols-1 gap-2 p-2.5 text-xs md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_auto_auto] md:items-end">
      <label className="text-[10px] font-black uppercase tracking-wider">Botão {slot} substitui
        <select data-testid={`atalho-substitui-${slot}`} className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={substitui} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setSubstitui(e.target.value)}>
          {TIPOS_AVALIACAO.map((t) => <option key={t} value={t}>{AVALIACOES[t].titulo}</option>)}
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
      <p className="text-xs text-muted-foreground">Dois botões do cockpit deste laboratório podem virar atalhos do DentalWorks. Desative o atalho para voltar ao botão original. Nada é apagado.</p>
      <ul className="flex flex-col gap-2" key={chaveForm}>
        <LinhaAtalho slot={1} atual={porSlot(1)} usado={porSlot(2)?.substitui ?? null} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
        <LinhaAtalho slot={2} atual={porSlot(2)} usado={porSlot(1)?.substitui ?? null} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
      </ul>
      {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
    </Cartao>
  );
}
