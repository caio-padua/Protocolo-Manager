import { useEffect, useState } from "react";
import { Link } from "wouter";
import { MessagesSquare } from "lucide-react";
import { ComunicacaoEmpresaAba } from "@/components/empresa/ComunicacaoEmpresaAba";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { ConsoleShell } from "./_shared";

// Menu Comunicação > Canais da clínica: a MESMA tela de canais do cadastro da empresa (mesmo componente, mesma rota de gravação).
// O número de cada canal é editável aqui e lá; o servidor é a fonte da verdade.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
interface Empresa { id: number; nome: string }

export default function CanaisClinica() {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [erro, setErro] = useState("");
  const [escolhida, setEscolhida] = useState<number | null>(null);

  async function carregar() {
    setErro("");
    try {
      const r = await fetch(`${BASE}/api/empresa-comunicacao/minhas-empresas`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar as empresas."); return; }
      const lista = (j.empresas ?? []) as Empresa[];
      setEmpresas(lista);
      setEscolhida((atual) => atual ?? lista[0]?.id ?? null);
    } catch { setErro("Sem conexão com o servidor. Tente novamente."); }
  }
  useEffect(() => { void carregar(); }, []);

  return (
    <ConsoleShell icon={MessagesSquare} title="Canais da clínica" subtitle="Número e nome de cada canal oficial da empresa. Clique no número para editar e use Salvar canal.">
      {erro && (
        <div className="space-y-3" data-testid="canais-erro">
          <p role="alert" className="concave-3d rounded-lg p-4 text-sm text-red-600">{erro}</p>
          <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>
        </div>
      )}
      {!erro && !empresas && <p role="status" className="concave-3d rounded-lg p-4 text-sm">Carregando as empresas…</p>}
      {!erro && empresas && empresas.length === 0 && (
        <p role="status" className="concave-3d rounded-lg p-4 text-sm" data-testid="canais-sem-empresa">Nenhuma empresa está vinculada ao seu acesso. Peça ao responsável para vincular você a uma empresa.</p>
      )}
      {!erro && empresas && empresas.length > 0 && escolhida !== null && (
        <>
          <div className="panel-3d-sub flex flex-wrap items-end justify-between gap-3 rounded-xl p-4">
            {empresas.length > 1 ? (
              <label className="block text-xs font-bold">Empresa
                <select value={escolhida} onChange={(e) => setEscolhida(Number(e.target.value))} data-testid="canais-empresa"
                  className="field-engraved mt-1 block min-h-[44px] min-w-[16rem] rounded-lg px-3 text-base">
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </label>
            ) : (
              <p className="m-0 text-sm font-bold" data-testid="canais-empresa-unica">{empresas[0]!.nome}</p>
            )}
            <Link href="/cadastros/empresas" className="text-[11px] font-bold underline" data-testid="canais-abrir-cadastro">Abrir cadastro da empresa (credenciais técnicas)</Link>
          </div>
          <ComunicacaoEmpresaAba key={escolhida} empresaId={escolhida} />
        </>
      )}
    </ConsoleShell>
  );
}
