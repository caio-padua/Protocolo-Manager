import { PressaoTexto } from "@/components/PressaoTexto";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Client } from "@workspace/api-client-react";
import {
  Camera, ChevronDown, Image, Lock,
  MessageCircle, Stethoscope, UserRound,
} from "lucide-react";
import { AVALIACOES, TIPOS_AVALIACAO } from "@workspace/avaliacoes-corporais";
import type { TipoAvaliacao } from "@workspace/avaliacoes-corporais";
import { FotosModal } from "./fotos/FotosModal";
import { useContextoOdontologico } from "@/lib/categoria-contexto";
import { ODONTO_IMAGENS } from "./odonto/odontoMapa";
import { SUBSTITUI_PULSO, VISUAL_ATALHO, useAtalhosProtetico, type AtalhosProtetico } from "./odonto/protetico/atalhosContexto";
import type { AtalhoProtetico } from "./odonto/protetico/proteticoApi";
import { FotosClinicas } from "./odonto/fotos/FotosClinicas";
import { OdontoIndisponivel } from "./odonto/OdontoIndisponivel";
import { useFotosCorpo } from "./fotos/api";
import { AvaliacaoModal } from "./avaliacoes/AvaliacaoModal";
import { ICONES_AVALIACAO } from "./avaliacoes/icones";
import { dataBr, useMedicoes } from "./avaliacoes/api";
import { BASE } from "@/pages/comunicacao/_shared";
import { tituloProprio } from "@/lib/utils";
import { ClinicalCertificateStatus } from "@/components/ClinicalCertificateStatus";
import { ehNivelCliente, nivelLegado, rotuloNivel } from "@/lib/nivel-cliente";
import { PulsoDiarioBotao, type Janela } from "./PulsoDiarioCompacto";
import { PulsoDiarioModal } from "./PulsoDiarioModal";
import { NomeClienteResponsivo } from "./NomeClienteResponsivo";
import { formatarNascimento, idadeCompleta } from "./idadeCliente";

type Pulso = {
  data: string;
  periodo: string;
  pressaoSistolica: number | null;
  pressaoDiastolica: number | null;
  energia: number | null;
};

function formatarCpf(cpf?: string | null) {
  if (!cpf) return "—";
  const digitos = cpf.replace(/\D/g, "");
  return digitos.length === 11
    ? digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    : cpf;
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "";
  return (partes.length === 1
    ? partes[0].slice(0, 2)
    : `${partes[0][0]}${partes[partes.length - 1][0]}`).toUpperCase();
}

function ResumoRegistrado({ clientId }: { clientId: number }) {
  const { data, isLoading, isError, refetch } = useQuery<Pulso[]>({
    queryKey: ["pulso-diario", clientId],
    queryFn: async ({ signal }) => {
      const resposta = await fetch(`${BASE}/api/pulso-diario/${clientId}?dias=14`, { signal });
      if (!resposta.ok) throw new Error("Falha ao carregar o acompanhamento.");
      return resposta.json();
    },
    retry: false,
  });
  if (isLoading) return <p role="status">Carregando o acompanhamento…</p>;
  if (isError) return (
    <div role="alert">
      <p>Não foi possível consultar o acompanhamento.</p>
      <button type="button" className="cc-inline-action" onClick={() => void refetch()}>Tentar novamente</button>
    </div>
  );
  const ultimo = [...(data ?? [])].sort((a, b) =>
    b.data.localeCompare(a.data) ||
    (["manha", "tarde", "noite"].indexOf(b.periodo) - ["manha", "tarde", "noite"].indexOf(a.periodo)),
  )[0];
  if (!ultimo) return <p>Nenhum registro de acompanhamento encontrado.</p>;
  const pressao = ultimo.pressaoSistolica != null || ultimo.pressaoDiastolica != null
    ? `${ultimo.pressaoSistolica ?? "—"} / ${ultimo.pressaoDiastolica ?? "—"}`
    : "Não informada";
  return (
    <div className="cc-summary-data">
      <div><span>Último registro</span><strong>{formatarNascimento(ultimo.data) ?? ultimo.data}</strong></div>
      <div><span>Período</span><strong>{({ manha: "Manhã", tarde: "Tarde", noite: "Noite" } as Record<string, string>)[ultimo.periodo] ?? ultimo.periodo}</strong></div>
      <div><span>Pressão registrada</span><strong>{pressao.includes(" / ") ? <PressaoTexto texto={pressao} numeral={false} /> : pressao}</strong></div>
      <div><span>Energia registrada</span><strong>{ultimo.energia == null ? "Não informada" : `${ultimo.energia}/10`}</strong></div>
    </div>
  );
}

interface ClientIdentityProps {
  client: Client;
  onMensagens: () => void;
}

/** Atalho do PAX DentalWorks no lugar de um botão clínico. Cadeado e motivo quando o módulo não está liberado. */
function BotaoAtalhoDentalWorks({ atalho, contexto, largo = false }: { atalho: AtalhoProtetico; contexto: AtalhosProtetico; largo?: boolean }) {
  const visual = VISUAL_ATALHO[atalho.atalho];
  const Icone = visual?.Icone ?? Stethoscope;
  const motivo = atalho.motivo === "sem_permissao" ? "Sem permissão" : "Não contratado";
  return (
    <button type="button" className="cc-context-button" data-testid={`atalho-dentalworks-${atalho.atalho}`} data-largo={largo ? "true" : undefined}
      data-bloqueado={atalho.liberado ? undefined : "true"} data-substitui={atalho.substitui} onClick={() => contexto.abrir(atalho)}
      title={atalho.liberado ? `Abre ${atalho.rotulo} no PAX DentalWorks` : `${atalho.rotulo}: ${motivo}`}>
      <Icone size={15} aria-hidden="true" />
      <span><strong>{atalho.rotulo.toUpperCase()}</strong><small>{atalho.liberado ? (visual?.apoio ?? "PAX DentalWorks") : motivo}</small></span>
      {atalho.liberado ? null : <Lock size={13} aria-label="Bloqueado" />}
    </button>
  );
}

export default function ClientIdentity({ client, onMensagens }: ClientIdentityProps) {
  const [janelaPulso, setJanelaPulso] = useState<Janela>("diretriz");
  const [aberto, setAberto] = useState<"resumo" | "imagem" | "pulso" | null>(null);
  const idade = idadeCompleta(client.birthDate);
  // Dado ausente (resposta sem o campo) aparece como traco, nunca como valor inventado
  const classif = client.classificacao ?? "—";
  const planoNome = rotuloNivel(client.plano);
  const planoAnterior = nivelLegado(client.plano);
  const planoTitulo = planoAnterior !== null
    ? `Nível anterior preservado: ${planoAnterior}. Escolha o nível novo no cadastro.`
    : `Plano ${planoNome}`;
  const planoMarca = ehNivelCliente(client.plano) ? client.plano : planoAnterior !== null ? "pendente" : undefined;
  const campos = [
    { label: "CPF", value: formatarCpf(client.cpf) },
    { label: "NASCIMENTO", value: formatarNascimento(client.birthDate) ?? "—" },
    { label: "TELEFONE", value: client.phone || "—" },
    { label: "E-MAIL", value: client.email || "—" },
    { label: "ENDEREÇO", value: client.address || "Não informado", address: true },
  ];
  const medicoes = useMedicoes(client.id);
  const [avaliacaoAberta, setAvaliacaoAberta] = useState<TipoAvaliacao | null>(null);
  const [escuro, setEscuro] = useState(false);
  const abrirAvaliacao = (tipo: TipoAvaliacao) => {
    // O modal fica fora do cockpit (portal): leva o tema escolhido no botao claro/escuro
    setEscuro(Boolean(document.querySelector(".cc-shell.dark")));
    setAvaliacaoAberta(tipo);
  };
  const [pulsoAberto, setPulsoAberto] = useState(false);
  const abrirPulso = () => {
    setEscuro(Boolean(document.querySelector(".cc-shell.dark")));
    setPulsoAberto(true);
  };
  const odontologia = useContextoOdontologico();
  // Laboratório: os botões clínicos que um protético não usa cedem o lugar a atalhos do PAX DentalWorks (sem provedor = nada muda).
  const atalhosLab = useAtalhosProtetico();
  const atalhoPulso = atalhosLab?.atalhos.find((a) => a.substitui === SUBSTITUI_PULSO);
  const [imagemOdonto, setImagemOdonto] = useState<string | null>(null);
  const fotos = useFotosCorpo(client.id);
  const [fotosAberto, setFotosAberto] = useState(false);
  const abrirFotos = () => {
    setEscuro(Boolean(document.querySelector(".cc-shell.dark")));
    setFotosAberto(true);
  };
  const resumoFotos = fotos.isLoading ? "Carregando fotos de evolução…"
    : fotos.isError ? "Não foi possível carregar as fotos de evolução."
    : !(fotos.data?.series.length) ? "O cliente ainda não enviou fotos de evolução."
    : `${fotos.data.series.reduce((n, s) => n + Object.values(s.fotos).filter(Boolean).length, 0)} fotos em ${fotos.data.series.length} ${fotos.data.series.length === 1 ? "data" : "datas"} (última: ${dataBr(fotos.data.series[fotos.data.series.length - 1].data)}).`;
  const resumoAvaliacao = (tipo: TipoAvaliacao) => {
    if (medicoes.isLoading) return "Carregando…";
    if (medicoes.isError) return "Erro ao carregar";
    const lista = (medicoes.data ?? []).filter((m) => m.tipo === tipo);
    if (!lista.length) return "Sem medições";
    return `${lista.length} ${lista.length === 1 ? "medição" : "medições"} · ${dataBr(lista[lista.length - 1].data)}`;
  };

  const contextoBloco = (
      <div className="cc-context">
        <div className="cc-context-grid" role="group" aria-label="Informações do cliente">
          <button type="button" className="cc-context-button" data-active={aberto === "resumo"}
            aria-expanded={aberto === "resumo"} aria-controls="cc-resumo-cliente"
            onClick={() => setAberto((atual) => atual === "resumo" ? null : "resumo")}>
            <Stethoscope size={15} aria-hidden="true" />
            <span><strong>RESUMO</strong><small>Acompanhamento</small></span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          <button type="button" className="cc-context-button" onClick={onMensagens}>
            <MessageCircle size={15} aria-hidden="true" />
            <span><strong>MENSAGENS</strong><small>Abrir Telegram</small></span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          <button type="button" className="cc-context-button" data-active={aberto === "imagem"}
            aria-expanded={aberto === "imagem"} aria-controls="cc-imagem-cliente"
            onClick={() => setAberto((atual) => atual === "imagem" ? null : "imagem")}>
            <Image size={15} aria-hidden="true" />
            <span><strong>IMAGENS</strong><small>Foto do cadastro</small></span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          {/* Odontologia: o Cockpit encaixa aqui o andar extra (3 colunas), entre o 1º e o 2º andar. */}
          {odontologia && <div id="cc-odonto-slot" className="cc-odonto-slot" />}
          {TIPOS_AVALIACAO.map((tipo) => {
            const atalho = atalhosLab?.atalhos.find((a) => a.substitui === tipo);
            if (atalho && atalhosLab) return <BotaoAtalhoDentalWorks key={tipo} atalho={atalho} contexto={atalhosLab} />;
            const Icone = ICONES_AVALIACAO[tipo];
            return (
              <button key={tipo} type="button" className="cc-context-button" onClick={() => abrirAvaliacao(tipo)}
                title={AVALIACOES[tipo].descricao}>
                <Icone size={15} aria-hidden="true" />
                <span><strong>{AVALIACOES[tipo].titulo.toUpperCase()}</strong><small>{resumoAvaliacao(tipo)}</small></span>
              </button>
            );
          })}
          {atalhoPulso && atalhosLab ? (
            // Laboratório: o par Pulso Diário e Diretriz cede o lugar a um único atalho largo, na mesma posição.
            <div className="cc-pulso-wrap" style={{ gridTemplateColumns: "minmax(0,1fr)" }}><BotaoAtalhoDentalWorks atalho={atalhoPulso} contexto={atalhosLab} largo /></div>
          ) : (
            <PulsoDiarioBotao clientId={client.id} aberto={pulsoAberto}
              onToggle={abrirPulso}
              janela={janelaPulso} onJanela={setJanelaPulso} />
          )}
        </div>
        {aberto === "resumo" && (
          <div id="cc-resumo-cliente" className="cc-context-content">
            <ResumoRegistrado clientId={client.id} />
          </div>
        )}
        {aberto === "imagem" && (
          <div id="cc-imagem-cliente" className="cc-context-content cc-photo-content">
            {client.photoUrl
              ? <img src={client.photoUrl} alt={`Foto cadastrada de ${client.name}`} />
              : <Camera size={23} aria-hidden="true" />}
            <div className={odontologia && imagemOdonto === "fotos-clinicas" ? "cc-photo-larga" : undefined}>
              <strong>Foto do cadastro</strong>
              <p>{client.photoUrl ? "Imagem de identificação do cliente." : "Nenhuma foto de cadastro informada."}</p>
              <p>{resumoFotos}</p>
              <button type="button" className="btn-3d-soft mt-2 inline-flex min-h-9 items-center gap-1.5 px-3 text-[10px] font-black uppercase tracking-widest"
                onClick={abrirFotos}>
                <Camera size={14} aria-hidden="true" /> Fotos de evolução
              </button>
              {odontologia && (
                <div className="cc-odonto-imagens" data-testid="odonto-imagens">
                  <div className="cc-odonto-imagens-lista" role="group" aria-label="Imagens odontológicas">
                    {ODONTO_IMAGENS.map((entrada) => (
                      <button key={entrada.id} type="button" className="cc-odonto-sub" data-testid={`odonto-imagem-${entrada.id}`}
                        data-active={imagemOdonto === entrada.id} aria-pressed={imagemOdonto === entrada.id}
                        onClick={() => setImagemOdonto((atual) => atual === entrada.id ? null : entrada.id)}>
                        {entrada.rotulo}
                      </button>
                    ))}
                  </div>
                  {imagemOdonto === "fotos-clinicas" && <FotosClinicas clientId={client.id} clienteNome={tituloProprio(client.name)} />}
                  {ODONTO_IMAGENS.filter((entrada) => entrada.id === imagemOdonto && entrada.id !== "fotos-clinicas").map((entrada) => (
                    <OdontoIndisponivel key={entrada.id} titulo={entrada.rotulo} pendente={entrada.pendente} />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
  );

  return (
    <section className="cc-identity" aria-label="Identificação do cliente">
      <div className="cc-profile">
        <div className="cc-portrait">
          {client.photoUrl ? (
            <img src={client.photoUrl} alt="" />
          ) : (
            <span aria-hidden="true">{iniciais(client.name) || <UserRound size={26} />}</span>
          )}
        </div>
        <div className="cc-grade-plan" aria-label={`Classificação ${classif}, plano ${planoNome}`}>
          <span title={`Classificação ${classif}`}>{classif}</span>
          <span title={planoTitulo} data-plano={planoMarca}>{planoNome}</span>
        </div>
        <ClinicalCertificateStatus selo />
      </div>

      <div className="cc-identity-information">
        <div className="cc-client-code">CÓDIGO CLIENTE: {client.id}</div>
        <NomeClienteResponsivo nome={tituloProprio(client.name)} />
        <div className="cc-age">{idade ?? "Data de nascimento não informada ou inválida"}</div>
        <dl className="cc-client-details">
          {campos.map((campo) => (
            <div key={campo.label} className={campo.address ? "cc-detail cc-detail-address" : "cc-detail"}>
              <dt>{campo.label}</dt>
              <dd title={campo.value}>{campo.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {contextoBloco}
      <PulsoDiarioModal clientId={client.id} clienteNome={tituloProprio(client.name)} aberto={pulsoAberto} janela={janelaPulso}
        onJanela={setJanelaPulso} escuro={escuro} onClose={() => setPulsoAberto(false)} />
      <FotosModal clientId={client.id} clienteNome={tituloProprio(client.name)} aberto={fotosAberto} escuro={escuro}
        onClose={() => setFotosAberto(false)} />
      <AvaliacaoModal clientId={client.id} clienteNome={tituloProprio(client.name)} nascimento={client.birthDate} tipo={avaliacaoAberta}
        medicoes={medicoes.data ?? []} escuro={escuro} onClose={() => setAvaliacaoAberta(null)} />
    </section>
  );
}
