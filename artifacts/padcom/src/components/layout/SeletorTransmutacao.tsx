import { useEffect, useMemo, useState } from "react";
import { Lock, Repeat } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { COLLAB_EVENT, collabAuthHeaders, getCollabToken } from "@/lib/collab-auth";
import {
  categoriasDaVisao,
  especialidadesDaVisao,
  filtrarClinicasDaVisao,
  normalizarBuscaVisao,
  type ClinicaVisao,
} from "@/lib/visoes-plataforma";
import { VitrineVisoes } from "./VitrineVisoes";
import { HOMOLOGACAO_PERMISSOES, PERFIS_SIMULADOS, definirPerfilSimulado } from "@/lib/transmutacao";

type Props = { perfilId: string; compacto: boolean; sessaoKey: number };

const perfisQueCorrespondem = (texto: string) => {
  const termos = normalizarBuscaVisao(texto).split(/\s+/).filter(Boolean);
  return PERFIS_SIMULADOS.filter((perfil) => {
    const alvo = normalizarBuscaVisao(perfil.rotulo);
    return termos.every((termo) => alvo.includes(termo));
  });
};

const focoVisivel = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const correspondeBusca = (texto: string, busca: string) => {
  const termos = normalizarBuscaVisao(busca).split(/\s+/).filter(Boolean);
  const alvo = normalizarBuscaVisao(texto);
  return termos.every((termo) => alvo.includes(termo));
};

/** Seletor visual exclusivo do CEO; clínica de referência nunca troca o contexto operacional. */
export function SeletorTransmutacao({ perfilId, compacto, sessaoKey }: Props) {
  const qc = useQueryClient();
  const simulando = perfilId !== "ceo";
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [clinicas, setClinicas] = useState<ClinicaVisao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [clinicaFocoId, setClinicaFocoId] = useState<number | null>(null);
  const [categoriaSlug, setCategoriaSlug] = useState<string | null>(null);
  const [especialidadeKey, setEspecialidadeKey] = useState<string | null>(null);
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
    setCategoriaSlug(null);
    setEspecialidadeKey(null);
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

  const categorias = useMemo(() => categoriasDaVisao(clinicas), [clinicas]);
  const especialidades = useMemo(
    () => especialidadesDaVisao(clinicas, categoriaSlug),
    [clinicas, categoriaSlug],
  );
  const categoriasVisiveis = useMemo(
    () => categorias.filter((categoria) => correspondeBusca(`${categoria.nome} ${categoria.slug}`, busca)),
    [categorias, busca],
  );
  const especialidadesVisiveis = useMemo(
    () => especialidades.filter((especialidade) =>
      correspondeBusca(`${especialidade.nome} ${especialidade.categoriaNome}`, busca),
    ),
    [especialidades, busca],
  );
  const clinicasFiltradas = useMemo(
    () => filtrarClinicasDaVisao(clinicas, busca, categoriaSlug, especialidadeKey),
    [clinicas, busca, categoriaSlug, especialidadeKey],
  );
  const perfisVisiveis = useMemo(() => perfisQueCorrespondem(busca), [busca]);
  const clinicasAtivas = clinicasFiltradas.filter((clinica) => clinica.ativa);
  const clinicasInativas = clinicasFiltradas.filter((clinica) => !clinica.ativa);
  const clinicaFoco = clinicas.find((clinica) => clinica.id === clinicaFocoId) ?? null;

  function trocarPerfil(id: string) {
    qc.clear();
    definirPerfilSimulado(id);
    setAberto(false);
  }

  function abrir() {
    setBusca("");
    setCategoriaSlug(null);
    setEspecialidadeKey(null);
    setClinicas([]);
    setCarregando(true);
    setErro(null);
    setAberto(true);
  }

  const controle = (
    <button
      type="button"
      aria-label={`${clinicaFoco ? `Abrir Visões da Plataforma. Referência visual: ${clinicaFoco.nome}` : "Abrir Visões da Plataforma"}${simulando ? ". Há um perfil visual simulado" : ""}`}
      title={clinicaFoco ? `Visões da Plataforma — referência visual: ${clinicaFoco.nome}` : "Visões da Plataforma"}
      onClick={abrir}
      className={`flex h-8 items-center rounded-[5px] border border-sidebar-primary/35 bg-sidebar-accent/60 text-sidebar-foreground shadow-[inset_0_1px_3px_rgba(0,0,0,.28)] transition-colors hover:border-sidebar-primary/70 hover:text-sidebar-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-primary ${
        compacto ? "w-8 justify-center" : "w-full gap-2 px-2.5 text-left"
      }`}
    >
      <Repeat className={`h-3.5 w-3.5 shrink-0 ${simulando || clinicaFoco ? "text-sidebar-primary" : "text-sidebar-foreground/60"}`} />
      {!compacto && (
        <span className="min-w-0 truncate text-[12px]">
          {clinicaFoco ? `Referência: ${clinicaFoco.nome}` : "Visões da Plataforma"}
        </span>
      )}
    </button>
  );

  return (
    <>
      <div
        className={compacto ? "flex justify-center px-2 pb-2" : "px-4 pb-2"}
        data-testid="seletor-transmutacao"
      >
        {controle}
        {simulando && !compacto && (
          <p role="status" data-testid="aviso-simulacao" className="mt-1 flex gap-1 text-[10px] leading-snug text-amber-300">
            <Lock className="mt-px h-3 w-3 shrink-0" />
            <span>
              Simulação visual; o servidor mantém a autorização real.
              {HOMOLOGACAO_PERMISSOES ? " Telas fora do perfil ficam marcadas para homologação." : ""}
            </span>
          </p>
        )}
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="panel-3d max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[1080px] gap-3 overflow-y-auto p-4 sm:p-5">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="bevel-3d inline-flex w-fit px-3 py-1.5 text-sm font-semibold uppercase tracking-wide">
              Visões da Plataforma
            </DialogTitle>
            <DialogDescription>
              Perfil e clínica são referências visuais independentes. Nenhuma escolha altera identidade, autorização ou clínica operacional.
            </DialogDescription>
          </DialogHeader>

          <label className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Buscar clínica, categoria, especialidade ou perfil
            </span>
            <input
              autoFocus
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Digite para filtrar sem acentos"
              aria-label="Buscar clínica, categoria, especialidade ou perfil"
              className="field-engraved h-10 w-full px-3 text-sm"
              data-testid="visoes-busca"
            />
          </label>

          {carregando && (
            <div role="status" data-testid="clinicas-carregando" className="concave-3d px-3 py-2 text-sm">
              Carregando clínicas autorizadas…
            </div>
          )}
          {erro && (
            <div role="alert" className="panel-3d-sub space-y-2 p-3 text-sm">
              <p>{erro}</p>
              <div className="flex gap-2">
              <button type="button" className={`${focoVisivel} btn-3d-soft min-h-10 px-3 text-sm`} onClick={() => setAberto(false)}>Fechar</button>
              <button
                type="button"
                className={`${focoVisivel} btn-3d min-h-10 px-3 text-sm`}
                onClick={() => { setErro(null); setTentativas((n) => n + 1); }}
              >
                Tentar novamente
              </button>
              </div>
            </div>
          )}

          {!carregando && !erro && (
            <div className="grid min-w-0 grid-cols-1 gap-3">
              <VitrineVisoes
                categorias={categoriasVisiveis}
                categoriaSlug={categoriaSlug}
                onCategoria={(slug) => { setCategoriaSlug(slug); setEspecialidadeKey(null); }}
                especialidades={especialidadesVisiveis}
                especialidadeKey={especialidadeKey}
                onEspecialidade={(slugCategoria, key) => { setCategoriaSlug(slugCategoria); setEspecialidadeKey(key); }}
                clinicasAtivas={clinicasAtivas}
                clinicasInativas={clinicasInativas}
                clinicaFocoId={clinicaFocoId}
                onClinica={setClinicaFocoId}
                mostrarClinicas={categoriaSlug !== null || busca.trim() !== ""}
                totalCategoriasCadastradas={categorias.length}
                totalClinicasCadastradas={clinicas.length}
              />

              <section className="concave-3d min-w-0 space-y-2 p-3" aria-labelledby="visoes-perfis">
                <h2 id="visoes-perfis" className="bevel-3d inline-flex px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">Perfil visual</h2>
                <p className="text-[11px] leading-snug text-muted-foreground">
                  A simulação altera apenas a apresentação do menu; o servidor mantém as permissões reais.
                </p>
                <div className="flex flex-wrap gap-2">
                  {perfisVisiveis.map((perfil) => (
                    <button
                      key={perfil.id}
                      type="button"
                      aria-pressed={perfilId === perfil.id}
                      onClick={() => trocarPerfil(perfil.id)}
                      className={`${focoVisivel} visoes-opcao min-h-10 px-3 py-1.5 text-left text-xs transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${perfilId === perfil.id ? "concave-3d ring-2 ring-accent" : "bevel-3d"}`}
                      data-testid={`perfil-visual-${perfil.id}`}
                    >
                      {perfil.rotulo}
                    </button>
                  ))}
                  {perfisVisiveis.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">Nenhum perfil corresponde à busca.</p>}
                </div>
              </section>
            </div>
          )}

          <div className="concave-3d space-y-1 px-3 py-2 text-xs" role="status" data-testid="aviso-referencia-clinica">
            <p>
              {carregando
                ? "Carregando clínicas…"
                : clinicaFoco
                  ? `Clínica de referência: ${clinicaFoco.nome}.`
                  : "Nenhuma clínica de referência selecionada."}
              {" "}Isso não troca a clínica operacional da sessão nem altera dados de outros módulos.
            </p>
            {clinicaFoco && !clinicaFoco.ativa && (
              <p className="font-semibold text-amber-700 dark:text-amber-300">Clínica inativa: consulta visual somente; não representa contexto operacional.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </>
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
