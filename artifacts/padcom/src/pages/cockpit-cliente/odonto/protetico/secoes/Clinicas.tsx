// Clínicas parceiras: agrupadas pelas ordens recebidas (clínica de origem). Não há cadastro separado nesta etapa.
import { Users } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import { ValorOuBloqueio, Vazio, type SecaoProps } from "../proteticoUi";

export function Clinicas({ panorama: p, irPara }: SecaoProps) {
  return (
    <div className="flex flex-col gap-3" data-testid="secao-clinicas">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Quem envia trabalho</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Clínicas parceiras</h2>
        <p className="text-sm text-muted-foreground">Agrupadas pela clínica de origem de cada ordem. Cada clínica continua sendo uma empresa independente.</p></div>
      {p.clinicas.length === 0 ? <Vazio>Nenhuma clínica ainda: elas aparecem quando chega a primeira ordem.</Vazio> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {p.clinicas.map((c) => (
            <li key={c.nome} data-testid="cartao-clinica" className="panel-3d-sub flex flex-col gap-2 p-3 text-xs">
              <span className="concave-3d flex h-9 w-9 items-center justify-center text-primary"><Users className="h-4 w-4" /></span>
              <h3 className="text-sm font-black">{c.nome}</h3>
              <div className="flex justify-between"><span>Ordens</span><strong><Numeral>{c.ordens}</Numeral></strong></div>
              <div className="flex justify-between"><span>Em produção</span><strong><Numeral>{c.emProducao}</Numeral></strong></div>
              <div className="flex justify-between"><span>Prontas para envio</span><strong><Numeral>{c.prontas}</Numeral></strong></div>
              <div className="flex justify-between"><span>Valor das ordens</span><strong><ValorOuBloqueio centavos={c.valorCentavos} /></strong></div>
              <button type="button" className="btn-3d-soft mt-1 px-3 py-1.5 text-[11px] font-black uppercase" onClick={() => irPara("ordens", { filtro: { etapa: null, clinica: c.nome } })}>Ver ordens da clínica</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
