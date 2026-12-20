import { useEffect, useMemo, useRef, useState } from "react";
import { Lock, Repeat } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { COLLAB_EVENT, collabAuthHeaders, getCollabToken } from "@/lib/collab-auth";
import { filtrarClinicasDaVisao, normalizarBuscaVisao, type ClinicaVisao } from "@/lib/visoes-plataforma";
import { VitrineVisoes } from "./VitrineVisoes";
import { PERFIS_SIMULADOS, definirPerfilSimulado } from "@/lib/transmutacao";

type Props = { perfilId: string; compacto: boolean; sessaoKey: number; onCategoriaReferencia?: (slug: string | null, especialidades: string[], empresaId?: number | null) => void };

// Palavras que o Dr. Caio usa na fala e que não aparecem no rótulo do perfil.
const SINONIMOS: Record<string, string> = {
  enfermagem: "enfermeira enfermeiro tecnico aplicacao",
  recepcao: "recepcionista atendente secretaria",
  financeiro: "financeiro administrativo contas caixa",
  associado: "medico medica doutor doutora",
  "admin-padua": "medico medica doutor doutora administrador",
  empresario: "dono proprietario administrador empresario",
  kleber: "medico doutor administrador",
};

const perfisQueCorrespondem = (texto: string) => {
  const termos = normalizarBuscaVisao(texto).split(/\s+/).filter(Boolean);
  const achados = PERFIS_SIMULADOS.filter((perfil) => {
    const alvo = normalizarBuscaVisao(`${perfil.rotulo} ${SINONIMOS[perfil.id] ?? ""}`);
    return termos.every((termo) => alvo.includes(termo));
  });
  // Texto que nao fala de colaborador (ex.: nome de clinica) nao esconde a lista.
  return achados.length > 0 ? achados : PERFIS_SIMULADOS;
};

const focoVisivel = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** Seletor visual exclusivo do CEO; clínica de referência nunca troca o contexto operacional. */
export function SeletorTransmutacao({ perfilId, compacto, sessaoKey, onCategoriaReferencia }: Props) {
  const qc = useQueryClient();
  const simulando = perfilId !== "ceo";
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [clinicas, setClinicas] = useState<ClinicaVisao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [clinicaFocoId, setClinicaFocoId] = useState<number | null>(null);
  const [tentativas, setTentativas] = useState(0);

  // Renovação de sessão do mesmo usuário também descarta a referência anterior.
  const [tokenSessao, setTokenSessao] = useState<string | null>(() => getCollabToken());
  useEffect(() => {
    const atualizar = () => setTokenSessao(getCollabToken());
    window.addEventListener(COLLAB_EVENT, atualizar);
    return () => window.removeEventListener(COLLAB_EVENT, atualizar);
  }, []);

  useEffect(() => {
    setClinicas([]);
    setErro(null);
    setClinicaFocoId(null);
    setBusca("");
  }, [sessaoKey, tokenSessao]);

  useEffect(() => {
    if (!aberto) return;
    const controller = new AbortController();
    setCarregando(true);
    setErro(null);
    fetch("/api/ceo/visoes/clinicas", {
      headers: collabAuthHeaders(),
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`A consulta foi recusada pelo servidor (${res.status}).`);
        const data = await res.json() as { clinicas?: ClinicaVisao[] };
        if (!Array.isArray(data.clinicas)) throw new Error("A resposta de clínicas veio em formato inválido.");
        if (!controller.signal.aborted) {
          setClinicas(data.clinicas);
          setClinicaFocoId((atual) =>
            atual !== null && data.clinicas!.some((clinica) => clinica.id === atual) ? atual : null,
          );
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setClinicas([]);
        setClinicaFocoId(null);
        setErro(cause instanceof Error ? cause.message : "Não foi possível carregar as clínicas.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setCarregando(false);
      });
    return () => controller.abort();
  }, [aberto, sessaoKey, tokenSessao, tentativas]);

  const perfisVisiveis = useMemo(() => perfisQueCorrespondem(busca), [busca]);
  const clinicaFoco = clinicas.find((clinica) => clinica.id === clinicaFocoId) ?? null;

  function trocarPerfil(id: string) {
    qc.clear();
    definirPerfilSimulado(id);
    setAberto(false);
  }

  function abrir() {
    if (aberto) return;
    setCarregando(true);
    setErro(null);
    setAberto(true);
  }

  const raiz = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  // A marca do canto superior acompanha a categoria da clínica escolhida como referência.
  const categoriaReferencia = clinicaFoco?.categorias[0]?.slug ?? null;
  const especialidadesChave = (clinicaFoco?.categorias[0]?.especialidades ?? []).map((e) => e.slug).join("|");
  useEffect(() => {
    onCategoriaReferencia?.(categoriaReferencia, especialidadesChave ? especialidadesChave.split("|") : [], clinicaFoco?.id ?? null);
  }, [categoriaReferencia, especialidadesChave, onCategoriaReferencia, clinicaFoco?.id]);

  const perfilAtivo = simulando ? PERFIS_SIMULADOS.find((perfil) => perfil.id === perfilId) ?? null : null;
  const partesVisao: string[] = [];
  if (perfilAtivo) partesVisao.push(perfilAtivo.rotulo);
  if (clinicaFoco) partesVisao.push(`Referência: ${clinicaFoco.nome}`);
  // Sem perfil simulado e sem clínica de referência = o CEO opera com autonomia total.
  const modoCeo = partesVisao.length === 0;
  if (modoCeo) partesVisao.push("CEO");
  const visaoAtiva = true;
  const rotuloCampo = partesVisao.join(" · ");
  const rotuloAria = `${clinicaFoco ? `Visões da Plataforma. Referência visual: ${clinicaFoco.nome}` : modoCeo ? "Visões da Plataforma. Visão atual: CEO" : "Visões da Plataforma"}${perfilAtivo ? `. Perfil visual simulado: ${perfilAtivo.rotulo}` : ""}`;

  const lingueta = aberto && (
    <div
      id="visoes-lingueta"
      data-testid="visoes-lingueta"
      className={`absolute z-[70] max-h-[22rem] overflow-y-auto rounded-[5px] border border-sidebar-primary/40 bg-sidebar py-1 shadow-[0_10px_24px_rgba(0,0,0,.55)] ${
        compacto ? "left-full top-0 ml-2 w-64" : "inset-x-4 top-[calc(100%-2px)]"
      }`}
    >
      {carregando && (
        <div role="status" data-testid="clinicas-carregando" className="px-3 py-2 text-[11px] text-sidebar-foreground/60">
          Carregando clínicas autorizadas…
        </div>
      )}
      {erro && (
        <div role="alert" className="space-y-2 px-3 py-2 text-[11px] text-sidebar-foreground/80">
          <p>{erro}</p>
          <div className="flex gap-2">
            <button type="button" className={`${focoVisivel} btn-3d-soft min-h-10 px-3 text-xs`} onClick={() => setAberto(false)}>Fechar</button>
            <button type="button" className={`${focoVisivel} btn-3d min-h-10 px-3 text-xs`} onClick={() => { setErro(null); setTentativas((n) => n + 1); }}>
              Tentar novamente
            </button>
          </div>
        </div>
      )}
      {!carregando && !erro && (
        <div className="px-1.5">
          <button
            type="button"
            data-testid="visao-ceo"
            aria-pressed={modoCeo}
            onClick={() => { setClinicaFocoId(null); setBusca(""); if (simulando) trocarPerfil("ceo"); else setAberto(false); }}
            className={`${focoVisivel} mb-1 flex min-h-10 w-full items-center rounded-sm px-2 py-1 text-left text-[12.5px] font-semibold sm:min-h-8 hover:bg-white/5 ${
              modoCeo ? "bg-[#c9a24a]/15 text-[#e8c46a] outline outline-1 outline-[#c9a24a]" : "text-[#e6ebf7]"
            }`}
          >
            CEO · autonomia total
          </button>
          <VitrineVisoes clinicas={clinicas} busca={busca} clinicaFocoId={clinicaFocoId} onClinica={setClinicaFocoId} onConfirmar={() => { setBusca(""); setAberto(false); }} />
          <div className="mt-1 border-t border-sidebar-primary/20 px-1.5 pb-1 pt-2">
            <p className="px-1 pb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/45">Como o colaborador enxerga o sistema</p>
            {perfisVisiveis.map((perfil) => (
              <button
                key={perfil.id}
                type="button"
                aria-pressed={perfilId === perfil.id}
                onClick={() => trocarPerfil(perfil.id)}
                data-testid={`perfil-visual-${perfil.id}`}
                className={`${focoVisivel} flex min-h-10 w-full items-center rounded-sm px-2 py-1 text-left text-[12px] sm:min-h-8 hover:bg-white/5 ${
                  perfilId === perfil.id ? "bg-[#c9a24a]/15 text-[#e8c46a] outline outline-1 outline-[#c9a24a]" : "text-sidebar-foreground/80"
                }`}
              >
                {perfil.rotulo}
              </button>
            ))}
                      </div>
          {clinicaFoco && !clinicaFoco.ativa && (
            <div className="px-2.5 pb-1 pt-1 text-[10px] font-semibold leading-snug text-amber-300" role="status" data-testid="aviso-referencia-clinica">
              Clínica inativa: consulta visual somente.
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={raiz}
      className={`relative ${compacto ? "flex justify-center px-2 pb-2" : "px-4 pb-2"}`}
      data-testid="seletor-transmutacao"
    >
      {compacto ? (
        <button
          type="button"
          aria-label={rotuloAria}
          title={rotuloCampo}
          onClick={() => (aberto ? setAberto(false) : abrir())}
          className="flex h-8 w-8 items-center justify-center rounded-[5px] border border-sidebar-primary/25 bg-sidebar-accent/40 text-sidebar-foreground/60 transition-colors hover:text-sidebar-primary"
        >
          <Repeat className={`h-4 w-4 ${simulando || clinicaFoco ? "text-sidebar-primary" : ""}`} />
        </button>
      ) : (
        <div title={rotuloCampo} data-testid="visao-ativa" data-ativa={visaoAtiva ? "sim" : "nao"} className={`flex h-8 items-center gap-2 rounded-[5px] border ${visaoAtiva ? "border-[#c9a24a] bg-[#c9a24a]/15" : "border-sidebar-primary/25 bg-black/20"} px-2.5 shadow-[inset_0_1px_3px_rgba(0,0,0,.45)] focus-within:border-sidebar-primary/60`}>
          <Repeat className={`h-3.5 w-3.5 shrink-0 ${simulando || clinicaFoco ? "text-sidebar-primary" : "text-sidebar-primary/70"}`} />
          <input
            ref={campo}
            value={busca}
            onChange={(e) => { setBusca(e.target.value); abrir(); }}
            onFocus={abrir}
            onClick={abrir}
            onKeyDown={(e) => {
              if (e.key === "Enter" && busca.trim() !== "") {
                const achada = filtrarClinicasDaVisao(clinicas, busca, null, null)[0];
                if (achada) { e.preventDefault(); setClinicaFocoId(achada.id); setBusca(""); setAberto(false); campo.current?.blur(); }
                return;
              }
              if (e.key === "Escape") { setBusca(""); setAberto(false); campo.current?.blur(); } }}
            placeholder={rotuloCampo}
            aria-label={rotuloAria}
            role="combobox"
            aria-expanded={aberto}
            aria-controls="visoes-lingueta"
            autoComplete="off"
            data-testid="visoes-busca"
            className={`min-w-0 flex-1 truncate bg-transparent text-[12px] focus:outline-none ${visaoAtiva ? "font-semibold text-[#e8c46a] placeholder:text-[#e8c46a]" : "text-sidebar-foreground placeholder:text-sidebar-foreground/60"}`}
          />
        </div>
      )}
      {lingueta}
    </div>
  );
}

/** Item de menu bloqueado na simulação: acinzentado, riscado, com cadeado e sem clique. */
export function ItemTravado({ nome, Icon, compacto, motivo }: { nome: string; Icon: React.ComponentType<{ className?: string }>; compacto: boolean; motivo?: string }) {
  return (
    <div
      aria-disabled="true"
      data-testid={motivo ? "item-desabilitado" : "item-travado"}
      title={`${nome} — ${motivo ?? "acesso restrito neste perfil"}`}
      className={`flex items-center ${compacto ? "justify-center" : "gap-3"} px-3 py-2 rounded-[5px] border border-transparent opacity-45 cursor-not-allowed select-none text-sidebar-foreground/70`}
    >
      <Icon className="w-[18px] h-[18px] shrink-0" />
      {!compacto && (
        <>
          <span className="min-w-0 flex-1 truncate text-[13px] tracking-wide line-through">{nome}</span>
          <Lock className="w-3.5 h-3.5 shrink-0" aria-label="acesso restrito" />
        </>
      )}
    </div>
  );
}
