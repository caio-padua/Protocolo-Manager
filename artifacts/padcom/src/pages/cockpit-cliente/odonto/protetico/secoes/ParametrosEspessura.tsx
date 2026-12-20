// Espessura mínima por material e indicação (nunca um valor único para todos). Edita ou desativa; nunca apaga.
import { useState } from "react";
import { Ruler } from "lucide-react";
import { Medida } from "@/components/numeral/Numeral";
import { salvarEspessuraMinima, type EspessuraMinima } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, Selo, Vazio, useAcao } from "../proteticoUi";

const paraNumero = (t: string): number => Number(t.trim().replace(",", "."));
const textoMm = (n: number): string => n.toFixed(2).replace(".", ",");

function Linha({ e, somenteLeitura, empresaRef }: { e: EspessuraMinima; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const [mm, setMm] = useState(textoMm(e.minimoMm));
  const n = paraNumero(mm);
  const valido = Number.isFinite(n) && n >= 0.05 && n <= 20;
  return (
    <tr data-testid={`espessura-${e.id}`} data-ativo={e.ativo} className="border-t border-border/50">
      <td className="p-1.5"><strong>{e.material}</strong></td>
      <td className="p-1.5">{e.indicacao}</td>
      <td className="p-1.5 text-right">{e.ativo ? <Medida valor={e.minimoMm} unidade="mm" casas={2} /> : <Selo>Desativado</Selo>}</td>
      <td className="p-1.5">
        <div className="flex items-center gap-1">
          <input aria-label={`Mínimo de ${e.material} em ${e.indicacao}`} data-testid={`espessura-valor-${e.id}`} inputMode="decimal" className="field-engraved w-16 px-1.5 py-1 text-xs" value={mm} disabled={somenteLeitura || acao.ocupado} onChange={(ev) => setMm(ev.target.value)} />
          <button type="button" data-testid={`espessura-salvar-${e.id}`} className="btn-3d-soft px-2 py-1 text-[10px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || !valido}
            onClick={() => void acao.rodar(() => salvarEspessuraMinima({ material: e.material, indicacao: e.indicacao, minimoMm: n, ativo: true }))}>Salvar</button>
          <button type="button" data-testid={`espessura-ativar-${e.id}`} className="btn-3d-soft px-2 py-1 text-[10px] font-black uppercase" disabled={somenteLeitura || acao.ocupado}
            onClick={() => void acao.rodar(() => salvarEspessuraMinima({ material: e.material, indicacao: e.indicacao, minimoMm: e.minimoMm, ativo: !e.ativo }))}>{e.ativo ? "Desativar" : "Reativar"}</button>
        </div>
        <Aviso msg={acao.msg} />
      </td>
    </tr>
  );
}

export function ParametrosEspessura({ espessuras, somenteLeitura, empresaRef }: { espessuras: EspessuraMinima[]; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const [material, setMaterial] = useState("");
  const [indicacao, setIndicacao] = useState("");
  const [mm, setMm] = useState("");
  const n = paraNumero(mm);
  const valido = material.trim() !== "" && indicacao.trim() !== "" && Number.isFinite(n) && n >= 0.05 && n <= 20;
  return (
    <Cartao titulo="Espessura mínima por material e indicação" icone={<Ruler className="h-3.5 w-3.5" />} testid="parametros-espessura">
      <p className="text-xs text-muted-foreground">O alerta de cada caso usa o mínimo do material e da indicação dele. Sem mínimo cadastrado, nenhum alerta é emitido.</p>
      {espessuras.length === 0 ? <Vazio>Nenhum mínimo cadastrado.</Vazio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-xs">
            <thead><tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground"><th className="p-1.5">Material</th><th className="p-1.5">Indicação</th><th className="p-1.5 text-right">Mínimo</th><th className="p-1.5">Ajustar</th></tr></thead>
            <tbody>{espessuras.map((e) => <Linha key={`${e.id}-${e.minimoMm}-${e.ativo}`} e={e} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />)}</tbody>
          </table>
        </div>
      )}
      <div className="concave-3d grid grid-cols-1 gap-2 p-2.5 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_96px_auto] sm:items-end">
        <label className="text-[10px] font-black uppercase tracking-wider">Material
          <input data-testid="espessura-novo-material" className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={material} maxLength={60} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setMaterial(e.target.value)} /></label>
        <label className="text-[10px] font-black uppercase tracking-wider">Indicação
          <input data-testid="espessura-novo-indicacao" className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={indicacao} maxLength={80} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setIndicacao(e.target.value)} /></label>
        <label className="text-[10px] font-black uppercase tracking-wider">Mínimo (mm)
          <input data-testid="espessura-novo-mm" inputMode="decimal" className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" value={mm} disabled={somenteLeitura || acao.ocupado} onChange={(e) => setMm(e.target.value)} /></label>
        <button type="button" data-testid="espessura-novo-salvar" className="btn-3d-soft px-3 py-1.5 text-[11px] font-black uppercase" disabled={somenteLeitura || acao.ocupado || !valido}
          onClick={async () => { if (await acao.rodar(() => salvarEspessuraMinima({ material: material.trim(), indicacao: indicacao.trim(), minimoMm: n }))) { setMaterial(""); setIndicacao(""); setMm(""); } }}>Adicionar</button>
        <div className="sm:col-span-4"><Aviso msg={acao.msg} /></div>
      </div>
      {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
    </Cartao>
  );
}
