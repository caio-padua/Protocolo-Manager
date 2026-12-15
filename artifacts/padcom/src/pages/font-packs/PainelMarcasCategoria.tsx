import { useEffect, useRef, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { carregarParametrosMarca, type ParametrosSalvos } from "@/lib/use-marca-categoria";
import { comporMarca } from "@/lib/marca-categoria-render";
import { PainelRecolhivel } from "@/components/ui/painel-recolhivel";

const ACABAMENTOS: Array<[string, string]> = [
  ["ouro-escovado-com-realce", "OURO ESCOVADO COM REALCE"],
  ["ouro-escovado-sem-realce", "OURO ESCOVADO SEM REALCE"],
  ["ouro-escovado", "OURO ESCOVADO"],
  ["ouro-polido", "OURO POLIDO"],
];
const campo = "min-h-10 w-full rounded-[6px] border border-border bg-background px-2 py-1 text-sm";

/** Painel horizontal: uma linha por categoria, com os parametros da marca PAX editaveis (salva no banco; so o CEO grava). */
export function PainelMarcasCategoria() {
  const [linhas, setLinhas] = useState<ParametrosSalvos[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ativa, setAtiva] = useState<string | null>(null);
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    carregarParametrosMarca(true).then((r) => setLinhas(r.categorias)).catch((e: Error) => setMsg({ ok: false, t: `Não consegui ler os parâmetros: ${e.message}` }));
  }, []);

  const mudar = (slug: string, p: Partial<ParametrosSalvos>) => setLinhas((l) => l.map((x) => (x.slug === slug ? { ...x, ...p } : x)));

  const previa = async (l: ParametrosSalvos) => {
    setMsg(null); setAtiva(l.slug);
    try {
      const { face } = await comporMarca(l);
      const c = tela.current!; c.width = face.width; c.height = face.height;
      const g = c.getContext("2d")!; g.fillStyle = "#0e1e3c"; g.fillRect(0, 0, c.width, c.height); g.drawImage(face, 0, 0);
    } catch (e) { setMsg({ ok: false, t: `Prévia falhou: ${(e as Error).message}` }); }
  };

  const salvar = async (l: ParametrosSalvos) => {
    setMsg(null);
    const r = await fetch(`${import.meta.env.BASE_URL}api/marca-categoria/${encodeURIComponent(l.slug)}`, {
      method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(l),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    setMsg(r.ok ? { ok: true, t: `Salvo: ${l.slug}. O menu passa a usar estes valores ao recarregar.` } : { ok: false, t: j.error ?? `Erro ${r.status}` });
    if (r.ok) carregarParametrosMarca(true).catch(() => undefined);
  };

  const [novo, setNovo] = useState({ slug: "", complemento: "" });
  const adicionar = () => {
    const slug = novo.slug.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(slug) || !novo.complemento.trim() || linhas.some((x) => x.slug === slug)) {
      setMsg({ ok: false, t: "Informe um código novo (minúsculas e hífen) e o complemento." }); return;
    }
    setLinhas((l) => [...l, { slug, complemento: novo.complemento.trim(), escalaPrefixo: 0.4779, escalaComplemento: 0.643, larguraMaxima: 940, acabamento: "ouro-escovado-com-realce" }]);
    setNovo({ slug: "", complemento: "" });
  };

  return (
    <PainelRecolhivel chave="marcas-categoria" titulo="Marcas por categoria (parâmetros)" testId="painel-marcas-categoria">
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Cada linha é uma categoria. Escalas entre 0,20 e 1,00 (padrão do Odonto: PAX 0,4779 e complemento 0,643). Só o CEO consegue salvar.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="bg-amber-100/70 text-left text-xs font-bold uppercase tracking-wider">
              <th className="p-2">Categoria</th><th className="p-2">Complemento</th><th className="p-2">Escala PAX</th>
              <th className="p-2">Escala complemento</th><th className="p-2">Largura máx. (px)</th><th className="p-2">Acabamento</th><th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.slug} className={`border-t border-border ${ativa === l.slug ? "bg-amber-50/60" : ""}`}>
                <td className="p-2 font-bold">{l.slug}</td>
                <td className="p-2"><input className={campo} maxLength={30} value={l.complemento} onChange={(e) => mudar(l.slug, { complemento: e.target.value })} /></td>
                <td className="p-2"><input className={campo} type="number" step="0.01" min="0.2" max="1" value={l.escalaPrefixo} onChange={(e) => mudar(l.slug, { escalaPrefixo: Number(e.target.value) })} /></td>
                <td className="p-2"><input className={campo} type="number" step="0.01" min="0.2" max="1" value={l.escalaComplemento} onChange={(e) => mudar(l.slug, { escalaComplemento: Number(e.target.value) })} /></td>
                <td className="p-2"><input className={campo} type="number" step="10" min="300" max="1000" value={l.larguraMaxima} onChange={(e) => mudar(l.slug, { larguraMaxima: Number(e.target.value) })} /></td>
                <td className="p-2">
                  <select className={campo} value={l.acabamento} onChange={(e) => mudar(l.slug, { acabamento: e.target.value })}>
                    {ACABAMENTOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                </td>
                <td className="p-2 whitespace-nowrap space-x-2">
                  <button type="button" className="btn-3d min-h-10 px-3 rounded-[6px] font-bold" onClick={() => previa(l)}>PRÉVIA</button>
                  <button type="button" className="btn-3d min-h-10 px-3 rounded-[6px] font-bold" onClick={() => salvar(l)}>SALVAR</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-bold uppercase">Nova categoria (código)
          <input className={campo} value={novo.slug} onChange={(e) => setNovo({ ...novo, slug: e.target.value })} placeholder="exemplo: veterinaria" />
        </label>
        <label className="text-xs font-bold uppercase">Complemento
          <input className={campo} maxLength={30} value={novo.complemento} onChange={(e) => setNovo({ ...novo, complemento: e.target.value })} placeholder="exemplo: Vet" />
        </label>
        <button type="button" className="btn-3d min-h-10 px-4 rounded-[6px] font-bold" onClick={adicionar}>ADICIONAR LINHA</button>
      </div>
      <div className="rounded-[10px] p-2 overflow-auto" style={{ background: "#0e1e3c" }}>
        <canvas ref={tela} aria-label="Prévia da marca da categoria" style={{ maxWidth: "100%", height: "auto" }} />
      </div>
      {msg && <p role="status" className={`text-sm font-bold ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.t}</p>}
    </div>
    </PainelRecolhivel>
  );
}
