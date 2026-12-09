import { useCallback, useEffect, useState, type ReactElement } from "react";
import { Lock, ShieldAlert, Megaphone, RefreshCw } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { PlacaTitulo } from "@/components/ui/placa-titulo";
import { SECOES_PAXMKT } from "./secoes";
import { PainelAgenda, PainelCaptacao, PainelCockpit, PainelCrm, PainelCredits, PainelFontes, PainelKaizen, PainelLicenca, PainelMarca, PainelTrafego } from "./paineis";
import { chamarPainel, type ModulosV1 } from "./api";
import { MODULOS_PAXMKT, decidirCentral, type EstadoCentral } from "@/lib/paxmkt-acesso";

// CENTRAL PAXMKT (etapa 2). Só mostra o que o servidor confirmou: licença da empresa selecionada.
// Nenhum módulo é operacional nesta etapa; nenhum número, cliente ou valor é exibido.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function consultar(caminho: string): Promise<{ status: number; json: unknown } | null> {
  try {
    const r = await fetch(`${BASE}/api/paxmkt/${caminho}`, { headers: collabAuthHeaders(), cache: "no-store" });
    return { status: r.status, json: await r.json().catch(() => null) };
  } catch {
    return null;
  }
}

// Seções com painel de dados já construído (contrato v1.1). A licença v1 (5 estados) decide se há dados; fonte ausente = vazio.
const PAINEL: Record<string, ReactElement> = {
  cockpit: <PainelCockpit />, campanhas: <PainelTrafego />, paxtraffic: <PainelTrafego />, paxlead: <PainelCaptacao />, paxcrm: <PainelCrm />, paxbrand: <PainelMarca />, credits: <PainelCredits />, licenca: <PainelLicenca />, kaizen: <PainelKaizen />, agenda: <PainelAgenda />, conectores: <PainelFontes />,
};
const V1_DO_MODULO: Record<string, keyof ModulosV1> = { paxtraffic: "traffic", paxlead: "lead", paxcrm: "crm", paxbrand: "brand" };

const Selo = ({ texto, cor, id }: { texto: string; cor: string; id: string }) => (
  <span data-testid={id} className="concave-3d inline-flex items-center justify-center rounded-[4px] min-w-[9.5rem] shrink-0 px-2 py-1 text-[9px] font-black uppercase tracking-widest whitespace-nowrap" style={{ color: cor }}>{texto}</span>
);

export default function PaxmktCentral() {
  const [estado, setEstado] = useState<EstadoCentral>({ tipo: "carregando" });
  const [secao, setSecao] = useState<string>(SECOES_PAXMKT[0].id);
  const [v1, setV1] = useState<ModulosV1 | null>(null);

  const carregar = useCallback(async () => {
    setEstado({ tipo: "carregando" });
    const licenca = await consultar("licenca");
    const entrada = licenca?.status === 200 && (licenca.json as { contratado?: unknown } | null)?.contratado === true ? await consultar("entrada") : null;
    const decidido = decidirCentral(licenca, entrada);
    setEstado(decidido);
    if (decidido.tipo === "liberado") {
      const m = await chamarPainel<ModulosV1>("GET", "modulos");
      if (m.ok) setV1(m.dados); else { setV1(null); setEstado({ tipo: "erro", mensagem: "Não foi possível confirmar a situação dos módulos. O acesso permanece bloqueado." }); }
    } else setV1(null);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const liberado = estado.tipo === "liberado";
  const secaoAtual = SECOES_PAXMKT.find((s) => s.id === secao);
  return (
    <div className="p-6 max-w-5xl mx-auto space-y-4" data-testid="paxmkt-central">
      <div className="panel-3d rounded-xl overflow-hidden">
        <div className="login-card-topbar px-5 py-4 flex items-center gap-3">
          {liberado ? <Megaphone className="w-6 h-6" style={{ color: "#C9A227" }} /> : <Lock className="w-6 h-6" style={{ color: "#C9A227" }} />}
          <div className="flex-1 min-w-0">
            <p className="text-accent text-[9px] font-black uppercase tracking-widest">Produto comercial</p>
            <h1 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAXMKT</h1>
          </div>
          {estado.tipo === "carregando" && <Selo id="paxmkt-estado-carregando" texto="Verificando" cor="#6b7280" />}
          {estado.tipo === "bloqueado" && <Selo id="paxmkt-estado-bloqueado" texto="Não contratado" cor="#8a6d2f" />}
          {estado.tipo === "erro" && <Selo id="paxmkt-estado-erro" texto="Bloqueado" cor="#9b2c2c" />}
          {liberado && <Selo id="paxmkt-estado-liberado" texto="Licença ativa" cor="#2f7d4f" />}
        </div>
        <div className="p-5 space-y-3 text-sm text-primary">
          {estado.tipo === "carregando" && <p data-testid="paxmkt-carregando" className="text-muted-foreground text-xs">Confirmando a licença desta empresa no servidor.</p>}
          {estado.tipo === "bloqueado" && (
            <p data-testid="paxmkt-bloqueado">O PAXMKT não está contratado para esta empresa. A licença é concedida pelo responsável da plataforma; esta tela não contrata nem cobra.</p>
          )}
          {estado.tipo === "erro" && (
            <div data-testid="paxmkt-erro" className="space-y-3">
              <p className="flex items-start gap-2"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" style={{ color: "#9b2c2c" }} />{estado.mensagem}</p>
              <button type="button" onClick={() => void carregar()} className="btn-3d inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-[11px] font-black uppercase tracking-widest">
                <RefreshCw className="w-4 h-4" />Tentar novamente
              </button>
            </div>
          )}
          {liberado && <p data-testid="paxmkt-liberado">Licença ativa para esta empresa. Os módulos abaixo ainda estão em construção e não operam.</p>}
        </div>
      </div>

      {liberado && (
        <div className="panel-3d-sub rounded-xl p-4 space-y-3" data-testid="paxmkt-secoes">
          <PlacaTitulo titulo="Central de crescimento" />
          <div role="tablist" aria-label="Seções do PAXMKT" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SECOES_PAXMKT.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={secao === s.id} onClick={() => setSecao(s.id)} data-testid={`paxmkt-aba-${s.id}`}
                className={`${secao === s.id ? "concave-3d" : "bevel-3d"} min-h-[44px] px-3 text-left text-[10px] font-black uppercase tracking-[0.18em] text-primary`}>
                <span className="block truncate">{s.nome}</span>
              </button>
            ))}
          </div>
          {secaoAtual && (() => {
            const mod = secaoAtual.modulo ? estado.modulos.find((x) => x.id === secaoAtual.modulo) : undefined;
            const semLicenca = secaoAtual.modulo !== null && !mod?.contratado;
            return (
              <div role="tabpanel" data-testid={`paxmkt-painel-${secaoAtual.id}`} className="panel-3d rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <PlacaTitulo titulo={secaoAtual.nome} />
                  <Selo id={`paxmkt-secao-estado-${secaoAtual.id}`} texto={semLicenca ? "Fora da licença" : PAINEL[secaoAtual.id] ? (V1_DO_MODULO[secaoAtual.modulo ?? ""] && v1?.[V1_DO_MODULO[secaoAtual.modulo ?? ""]] !== "ativo" ? "Módulo inativo" : "Dados reais") : "Indisponível"} cor={semLicenca ? "#8a6d2f" : PAINEL[secaoAtual.id] ? (V1_DO_MODULO[secaoAtual.modulo ?? ""] && v1?.[V1_DO_MODULO[secaoAtual.modulo ?? ""]] !== "ativo" ? "#8a6d2f" : "#2f7d4f") : "#6b7280"} />
                </div>
                <p className="text-sm text-primary">{secaoAtual.funcao}</p>
                {semLicenca || !PAINEL[secaoAtual.id] || (V1_DO_MODULO[secaoAtual.modulo ?? ""] && v1?.[V1_DO_MODULO[secaoAtual.modulo ?? ""]] !== "ativo") ? (
                  <>
                    <div className={`paxter-alert ${semLicenca || V1_DO_MODULO[secaoAtual.modulo ?? ""] ? "paxter-alert-amber" : ""} concave-3d rounded-lg p-3 text-xs`} role="status">
                      {semLicenca ? "Este módulo não está na licença desta empresa. Peça ao responsável da plataforma para incluí-lo."
                        : V1_DO_MODULO[secaoAtual.modulo ?? ""] && PAINEL[secaoAtual.id] ? "Este módulo ainda não está ativo (solicitado ou em implantação). Os dados aparecem quando a equipe PAXMKT ativar." : secaoAtual.dependencia}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="concave-3d rounded-lg p-3"><span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Dados</span><div className="mt-1 text-lg font-black text-primary">—</div></div>
                      <div className="concave-3d rounded-lg p-3"><span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fonte</span><div className="mt-1 text-lg font-black text-primary">Desconectada</div></div>
                    </div>
                  </>
                ) : PAINEL[secaoAtual.id]}
              </div>
            );
          })()}
        </div>
      )}

      {(estado.tipo === "bloqueado" || liberado) && (
        <div className="panel-3d-sub rounded-xl p-4 space-y-1" data-testid="paxmkt-modulos">
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">Módulos</p>
          {MODULOS_PAXMKT.map((m) => {
            const dado = liberado ? estado.modulos.find((x) => x.id === m.id) : undefined;
            return (
              <div key={m.id} data-testid={`paxmkt-modulo-${m.id}`} className="flex items-center gap-3 min-h-[52px]">
                <div className="flex-1 min-w-0">
                  <p className="text-primary text-xs font-black uppercase tracking-widest">{m.nome}</p>
                  <p className="text-muted-foreground text-[11px]">{m.funcao}</p>
                </div>
                <Selo id={`paxmkt-licenca-${m.id}`} texto={dado ? (dado.contratado ? "Na licença" : "Fora da licença") : "Bloqueado"} cor={dado?.contratado ? "#2f7d4f" : "#6b7280"} />
                <Selo id={`paxmkt-construcao-${m.id}`} texto="Em construção" cor="#6b7280" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
