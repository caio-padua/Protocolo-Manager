import { useState } from "react";
import { apiJson } from "@/lib/api-fetch";

type Resultado = { prontoParaTeste: boolean; homologado: false; verificacoes: { item: string; estado: string; detalhe: string; acaoHumana: string | null }[] };
const DEPARTAMENTOS = [["atendimento","Atendimento"],["financeiro","Financeiro"],["ouvidoria","Ouvidoria"],
  ["documentos","Documentos"],["agendamento","Agendamento"],["administrativo","Administrativo"]] as const;

export function ZohoCamProntidao() {
  const [departamento,setDepartamento] = useState("atendimento");
  const [resultado,setResultado] = useState<Resultado | null>(null);
  const [ocupado,setOcupado] = useState(false);
  const [erro,setErro] = useState<string | null>(null);
  const [leitura,setLeitura] = useState<string | null>(null);
  async function lerEntradas() {
    setOcupado(true);setErro(null);setLeitura(null);
    try {
      await apiJson("/central-atendimento/zoho/sincronizar",{method:"POST",body:JSON.stringify({departamento})});
      setLeitura("Consulta concluída; confira as entradas e pendências na Caixa de e-mail. Envio automático permaneceu desligado.");
    } catch {setErro("Leitura bloqueada ou incompleta; confira o supervisor real e as verificações institucionais.");}
    finally{setOcupado(false);}
  }
  async function verificar() {
    setOcupado(true); setErro(null); setResultado(null);setLeitura(null);
    try { setResultado(await apiJson<Resultado>(`/central-atendimento/zoho/prontidao?departamento=${departamento}`)); }
    catch { setErro("Não foi possível conferir o Zoho; funcionamento institucional não comprovado."); }
    finally { setOcupado(false); }
  }
  return <section className="concave-3d space-y-3 p-3" data-testid="cam-zoho-prontidao">
    <h3 className="font-semibold">E-mail institucional — Zoho, não Gmail</h3>
    <p className="text-xs">Envio automático desligado; nenhuma mensagem será enviada por esta verificação.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1 text-xs"><span className="block">Departamento institucional</span>
        <select className="field-engraved px-3 py-2" value={departamento} disabled={ocupado} onChange={e => {setDepartamento(e.target.value);setResultado(null);setErro(null);setLeitura(null);}}>
          {DEPARTAMENTOS.map(([codigo,nome]) => <option key={codigo} value={codigo}>{nome}</option>)}
        </select>
      </label>
      <button className="btn-3d-soft px-3 py-2" disabled={ocupado} onClick={() => void verificar()}>Verificar Zoho sem enviar</button>
      <button className="btn-3d-soft px-3 py-2" disabled={ocupado || !resultado?.prontoParaTeste} onClick={() => void lerEntradas()}>Ler entradas autorizadas do Zoho</button>
    </div>
    <p className="text-sm" role="status">{ocupado ? "Conferindo a configuração institucional." : resultado
      ? resultado.prontoParaTeste ? "Configuração permite um teste supervisionado; envio e entrega ainda não homologados." : "BLOQUEADO: faltam verificações institucionais."
      : "Domínio, registros de recebimento, organização, caixa ou alias e autorização ainda precisam ser comprovados."}</p>
    {erro && <p role="alert">{erro}</p>}
    {leitura && <p role="status">{leitura}</p>}
    {resultado && <div className="overflow-x-auto"><table className="w-full text-left text-xs">
      <thead><tr><th>Verificação</th><th>Estado</th><th>Evidência</th><th>O que falta</th></tr></thead>
      <tbody>{resultado.verificacoes.map(v => <tr key={v.item} className="border-t align-top">
        <td className="p-2">{v.item}</td><td className="p-2">{v.estado === "ok" ? "PASSOU" : v.estado === "falha" ? "FALHOU" : "BLOQUEADO"}</td>
        <td className="p-2">{v.detalhe}</td><td className="p-2">{v.acaoHumana ?? "—"}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
