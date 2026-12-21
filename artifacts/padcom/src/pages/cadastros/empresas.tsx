import { useState, useMemo, useEffect, useRef } from "react";
import { ceoApi } from "@/lib/ceo-api";
import { semAcento, compararEmpresas, ehInstitutoPadua } from "./locais/locais-modo";
import "./locais/locais.css";
import "./empresas-cartao.css";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Paxmed2bEmpresa } from "@/components/receituario/Paxmed2bEmpresa";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Loader2, Minus, Plus, FileText, Upload, Download, ExternalLink, X, FolderSearch, Check, AlertCircle,
  Users, Building2, Tags, MapPin, Fingerprint, Landmark, Receipt, ShieldCheck, Compass, UserCog, Stethoscope, Plug, FileSignature, CalendarDays, MapPinned, Store, MessagesSquare,
} from "lucide-react";
import { AbasRolaveis, type AbaItem } from "@/components/AbasRolaveis";
import { PlacaSecao } from "@/components/ui/placa-secao";
import { PlacaTitulo } from "@/components/ui/placa-titulo";
import { SanfonaVertical } from "@/components/ui/sanfona-vertical";
import { toast } from "sonner";
import { useToast } from "@/hooks/use-toast";
import SemanticCodeManager from "./SemanticCodeManager";
import { LocaisDaEmpresa } from "./LocaisDaEmpresa";
import { ClassificacaoEmpresa, ResumoClassificacao } from "./ClassificacaoEmpresa";
import { gravarSegmentos, type ItemSegmento } from "./SegmentosEmpresa";
import { ChaveOuro } from "@/components/ui/chave-ouro";
import { BarraGrupo } from "@/components/ui/barra-grupo";
import { JanelaDado } from "@/components/ui/janela-dado";
import { LocaisExternosAba } from "@/components/empresa/LocaisExternosAba";
import { VitrinePaxMemberAba } from "@/components/empresa/VitrinePaxMemberAba";
import { ComunicacaoEmpresaAba } from "@/components/empresa/ComunicacaoEmpresaAba";
import { ResponsavelEmpresaAba } from "@/components/empresa/ResponsavelEmpresaAba";
import { CertificadoEmpresaCampo } from "@/components/empresa/CertificadoEmpresaCampo";
import { EquipeEmpresaAba, EquipeResumoJanela } from "@/components/empresa/EquipeEmpresa";

const apiBase = import.meta.env.VITE_API_URL || "/api";

// ── Tipos ──────────────────────────────────────────────────────────────────────
interface Empresa {
  id: number; iheId: number | null;
  nome: string; nomeFantasia: string | null; razaoSocial: string | null;
  nick: string | null; cnpj: string | null;
  tipo: string; tipoUnidade: string | null; classificacaoAssistencial: string | null; grauComplexidade: string | null; status: string; ativa: boolean;
  donoNome: string | null; slug: string | null; areaUrl: string | null; timezone: string | null;
  endereco: string | null; numero: string | null; complemento: string | null;
  cep: string | null; bairro: string | null;
  cidade: string | null; estado: string | null; zona: string | null;
  cnae: string | null; cnaeDescricao: string | null; regimeTributario: string | null;
  naturezaJuridica: string | null; inscricaoEstadual: string | null; inscricaoMunicipal: string | null; nire?: string | null;
  dataAbertura: string | null; capitalSocial: number | string | null;
  optanteSimples: boolean | null;
  responsavelLegalNome: string | null; responsavelLegalCpf: string | null;
  contadorNome: string | null; contadorCrc: string | null;
  contadorEmail: string | null; contadorTelefone: string | null;
  enderecoFiscal: string | null; complementoFiscal: string | null; cepFiscal: string | null;
  bairroFiscal: string | null; cidadeFiscal: string | null; estadoFiscal: string | null; codigoIbge: string | null;
  nfeAmbiente: string | null; nfeSerie: string | null; nfeProximoNumero: number | null;
  nfeCodigoServico: string | null; nfeAliquotaIss: number | string | null;
  nfeCodigoIss: string | null; nfeDiscriminacaoPadrao: string | null;
  certTipo: string | null; certValidade: string | null; certStatus: string | null;
  zapsignToken: string | null; zapsignEmail: string | null;
  waNumero: string | null; waPhoneNumberId: string | null;
  waBusinessAccountId: string | null; waToken: string | null;
  twilioAccountSid: string | null; twilioAuthToken: string | null; twilioNumero: string | null;
  telegramBotToken: string | null; telegramChatId: string | null; telegramBotUsername: string | null;
  zohoEmail: string | null; zohoStatus: string | null;
  telefone: string | null; emailGeral: string | null; emailAgenda: string | null;
  emailEnfermagem: string | null; emailFinanceiro: string | null;
  googleCalendarId: string | null; googleDriveFolderId: string | null;
  modulosAtivos: Record<string, boolean>;
  tipoContrato: string | null; fatMetaMensal: number | null;
  referenciaPlanilha?: {
    numeroEmpresa?: number | null;
    empresaMae?: string | null;
    acaoSugerida?: string | null;
    codigoSemantico?: string | null;
    cepInformado?: string | null;
  } | null;
}

interface Cargo {
  id: number; cargo: string; indice: string | null; codigoCompleto: string | null;
  modalidade: string | null; slaDefault: string | null; descricaoFuncao: string | null;
  podeAcessarFinanceiro: boolean; podeEditarProtocolos: boolean; podeAprovarDespesas: boolean;
  podeAuditarCards: boolean; podeVerOuvidoria: boolean; podeSupervisionar: boolean;
  ativa: boolean;
}

interface Colaborador {
  id: number; nomeCompleto: string; cpf: string | null;
  emailFuncional: string | null; telefone: string | null;
  statusAtivo: boolean; dataAdmissao: string | null; dataDemissao: string | null;
  cargoNome: string | null; cargoModalidade: string | null;
}

// ── Schema do formulário ───────────────────────────────────────────────────────
const REGIMES_TRIBUTARIOS = ["simples_nacional", "mei", "lucro_presumido", "lucro_real"] as const;

const formSchema = z.object({
  // Identificação básica
  nome:            z.string().min(2, "Nome obrigatório"),
  nomeFantasia:    z.string().optional(),
  razaoSocial:     z.string().optional(),
  nick:            z.string().optional(),
  cnpj:            z.string().optional(),
  tipo:            z.string(),
  tipoUnidade:     z.string().optional(),
  classificacaoAssistencial: z.string().optional(),
  grauComplexidade: z.string().optional(),
  status:          z.string(),
  ativa:           z.boolean(),
  donoNome:        z.string().optional(),
  slug:            z.string().regex(/^[a-z0-9-]*$/, "Slug: apenas letras minúsculas, números e hífens").optional(),
  areaUrl:         z.string().optional(),
  timezone:        z.string().optional(),
  // Dados fiscais / jurídicos
  cnae:            z.string().regex(/^\d{2}\.\d{2}-\d\/\d{2}$/, "Informe o CNAE completo no padrão 00.00-0/00"),
  cnaeDescricao:   z.string().optional(),
  naturezaJuridica:   z.string().optional(),
  regimeTributario: z.string().min(1, "Selecione o regime tributário")
    .refine((value) => REGIMES_TRIBUTARIOS.includes(value as typeof REGIMES_TRIBUTARIOS[number]), "Selecione uma das quatro opções"),
  inscricaoEstadual:  z.string().optional(),
  inscricaoMunicipal: z.string().optional(),
  nire: z.string().optional(),
  dataAbertura:    z.string().optional(),
  capitalSocial:   z.string().optional(),
  optanteSimples:  z.boolean().optional(),
  // Responsável + Contador
  responsavelLegalNome: z.string().optional(),
  responsavelLegalCpf:  z.string().optional(),
  contadorNome:    z.string().optional(),
  contadorCrc:     z.string().optional(),
  contadorEmail:   z.string().optional(),
  contadorTelefone: z.string().optional(),
  // Endereço comercial
  endereco:        z.string().optional(),
  numero:          z.string().optional(),
  cep:             z.string().optional(),
  zona:            z.string().optional(),
  bairro:          z.string().optional(),
  cidade:          z.string().optional(),
  estado:          z.string().optional(),
  // Endereço fiscal
  complemento:     z.string().optional(),
  enderecoFiscal:  z.string().optional(),
  complementoFiscal: z.string().optional(),
  cepFiscal:       z.string().optional(),
  bairroFiscal:    z.string().optional(),
  cidadeFiscal:    z.string().optional(),
  estadoFiscal:    z.string().optional(),
  codigoIbge:      z.string().optional(),
  // Contatos
  telefone:        z.string().optional(),
  emailGeral:      z.string().optional(),
  emailAgenda:     z.string().optional(),
  emailEnfermagem: z.string().optional(),
  emailFinanceiro: z.string().optional(),
  // NF-e
  nfeAmbiente:     z.string().optional(),
  nfeSerie:        z.string().optional(),
  nfeProximoNumero: z.coerce.number().optional(),
  nfeCodigoServico: z.string().optional(),
  nfeAliquotaIss:  z.string().optional(),
  nfeCodigoIss:    z.string().optional(),
  nfeDiscriminacaoPadrao: z.string().optional(),
  // Certificado digital
  certTipo:        z.string().optional(),
  certValidade:    z.string().optional(),
  certStatus:      z.string().optional(),
  // ZapSign
  zapsignToken:    z.string().optional(),
  zapsignEmail:    z.string().optional(),
  // WhatsApp
  waNumero:        z.string().optional(),
  waPhoneNumberId: z.string().optional(),
  waBusinessAccountId: z.string().optional(),
  waToken:         z.string().optional(),
  // Twilio por empresa
  twilioAccountSid: z.string().optional(),
  twilioAuthToken:  z.string().optional(),
  twilioNumero:     z.string().optional(),
  // Telegram
  telegramBotToken:    z.string().optional(),
  telegramChatId:      z.string().optional(),
  telegramBotUsername: z.string().optional(),
  // Zoho / e-mail
  zohoEmail:       z.string().optional(),
  zohoStatus:      z.string().optional(),
  // Google
  googleCalendarId:    z.string().optional(),
  googleDriveFolderId: z.string().optional(),
});
type FormValues = z.infer<typeof formSchema>;

const EMPTY: FormValues = {
  nome: "", nomeFantasia: "", razaoSocial: "", nick: "", cnpj: "", tipo: "clinic",
  tipoUnidade: "", classificacaoAssistencial: "", grauComplexidade: "", status: "ATIVO", ativa: true,
  donoNome: "", slug: "", areaUrl: "", timezone: "America/Sao_Paulo",
  cnae: "", cnaeDescricao: "", naturezaJuridica: "Ltda",
  regimeTributario: "", inscricaoEstadual: "",
  inscricaoMunicipal: "", nire: "", dataAbertura: "", capitalSocial: "", optanteSimples: true,
  responsavelLegalNome: "", responsavelLegalCpf: "",
  contadorNome: "", contadorCrc: "", contadorEmail: "", contadorTelefone: "",
  endereco: "", numero: "", complemento: "", cep: "", zona: "", bairro: "", cidade: "", estado: "",
  enderecoFiscal: "", complementoFiscal: "", cepFiscal: "", bairroFiscal: "", cidadeFiscal: "", estadoFiscal: "", codigoIbge: "",
  telefone: "", emailGeral: "", emailAgenda: "", emailEnfermagem: "", emailFinanceiro: "",
  nfeAmbiente: "homologacao", nfeSerie: "1", nfeProximoNumero: 1,
  nfeCodigoServico: "", nfeAliquotaIss: "", nfeCodigoIss: "", nfeDiscriminacaoPadrao: "",
  certTipo: "a1", certValidade: "", certStatus: "ausente",
  zapsignToken: "", zapsignEmail: "",
  waNumero: "", waPhoneNumberId: "", waBusinessAccountId: "", waToken: "",
  twilioAccountSid: "", twilioAuthToken: "", twilioNumero: "",
  telegramBotToken: "", telegramChatId: "", telegramBotUsername: "",
  zohoEmail: "", zohoStatus: "sugerido",
  googleCalendarId: "", googleDriveFolderId: "",
};

const ABAS_VALIDAS = ["ident", "classificacao", "marca-documento", "fiscal", "end", "referencias", "nfe", "certificado", "integ", "contratos", "locais-externos", "resp-empresarial", "resp-medico", "equipe", "vitrine-pax-member", "comunicacao"];

// ── Labels de referência ───────────────────────────────────────────────────────
const TIPO_LABELS: Record<string, string> = {
  clinic: "Clínica",
  genesis_seed: "Genesis (Template-Mestre)",
  telemedicina: "Telemedicina",
  enfermagem: "Enfermagem",
};
const TIPO_UNIDADE_LABELS: Record<string, string> = {
  CLINICA: "Clínica",
  CLINICA_OPERACIONAL: "Clínica",
  CLINICA_PARCEIRA: "Clínica",
  LABORATORIO: "Laboratório",
  LABORATORIO_MESTRE: "Laboratório",
  OUTRO: "Outro",
};
const CONTRATO_LABELS: Record<string, string> = {
  por_demanda: "Por Demanda — histórico",
  full: "Mensalidade Fixa — histórico",
  pacote: "Pacote — histórico",
};

function normalizarTipoUnidade(valor: string | null | undefined): string {
  if (valor === "CLINICA_OPERACIONAL" || valor === "CLINICA_PARCEIRA") return "CLINICA";
  if (valor === "LABORATORIO_MESTRE") return "LABORATORIO";
  return valor || "";
}

function formatarCnae(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, 7);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}.${digitos.slice(2)}`;
  if (digitos.length === 5) return `${digitos.slice(0, 2)}.${digitos.slice(2, 4)}-${digitos[4]}`;
  return `${digitos.slice(0, 2)}.${digitos.slice(2, 4)}-${digitos[4]}/${digitos.slice(5)}`;
}

function formatarCnaeExistente(valor: string): string {
  return valor.replace(/\D/g, "").length === 7 ? formatarCnae(valor) : valor;
}
const STATUS_COLOR: Record<string, string> = {
  ATIVO: "text-emerald-600", SUSPENSO: "text-amber-600", CANCELADO: "text-red-600",
};

// ── Divisor de seção ───────────────────────────────────────────────────────────
function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="h-px bg-primary/20 flex-1" />
      <span className="text-[9px] font-black uppercase tracking-[0.2em] text-primary/60 shrink-0">{label}</span>
      <div className="h-px bg-primary/20 flex-1" />
    </div>
  );
}

// ── Badge de permissão ─────────────────────────────────────────────────────────
function PermBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-[3px] ${ok ? "bg-emerald-500/15 text-emerald-700" : "bg-muted text-muted-foreground/40"}`}>
      {label}
    </span>
  );
}

// ── Abas do cadastro da empresa (Padrão 36): grupos = assunto, ordem de preenchimento ──────────
const ABAS_EMPRESA: AbaItem[] = [
  { value: "ident", label: "Dados", Icon: Building2 },
  { value: "classificacao", label: "Classificação", Icon: Tags },
  { value: "end", label: "Endereço", Icon: MapPin },
  { value: "marca-documento", label: "Identidade", Icon: Fingerprint },
  { value: "fiscal", label: "Fiscal e CNAE", Icon: Landmark },
  { value: "nfe", label: "Notas fiscais", Icon: Receipt },
  { value: "certificado", label: "Certificado digital", Icon: ShieldCheck },
  { value: "referencias", label: "Origem", Icon: Compass },
  { value: "resp-empresarial", label: "Responsável empresarial", Icon: UserCog },
  { value: "resp-medico", label: "Responsável técnico", Icon: Stethoscope },
  { value: "equipe", label: "Equipe", Icon: Users },
  { value: "comunicacao", label: "Comunicação", Icon: MessagesSquare },
  { value: "integ", label: "Integrações", Icon: Plug },
  { value: "contratos", label: "Contratos", Icon: FileSignature },
  { value: "locais-atendimento", label: "Agendas", Icon: CalendarDays },
  { value: "locais-externos", label: "Local externo", Icon: MapPinned },
  { value: "vitrine-pax-member", label: "Vitrine PAX Member", Icon: Store },
];

// ── Seções do cadastro (Padrões 37 e 40): título em placa Saliente de largura fixa, sem símbolo e sem contador ──────
interface SecaoDef { titulo: string; dica?: string }
const SECOES: Record<string, SecaoDef> = {
  identificacao: { titulo: "Identificação" },
  contatos: { titulo: "Contatos" },
  classificacao: { titulo: "Classificação" },
  historico: { titulo: "Dados comerciais históricos", dica: "somente consulta" },
  juridicos: { titulo: "Dados jurídicos" },
  responsavel: { titulo: "Responsável legal" },
  contador: { titulo: "Contador" },
  endComercial: { titulo: "Endereço comercial" },
  endFiscal: { titulo: "Endereço fiscal", dica: "para a NF-e; pode ser igual ao comercial" },
  nfe: { titulo: "Nota fiscal eletrônica", dica: "NFS-e / NF-e" },
  certificado: { titulo: "Certificado digital", dica: "A1 / A3" },
  zapsign: { titulo: "ZapSign", dica: "assinatura digital" },
  whatsapp: { titulo: "WhatsApp Business", dica: "API da Meta" },
  twilio: { titulo: "Twilio", dica: "SMS / WhatsApp sandbox" },
  telegram: { titulo: "Telegram" },
  zoho: { titulo: "Zoho", dica: "e-mail da empresa" },
  google: { titulo: "Google" },
};

/** Título de seção em placa de largura fixa (Padrão 40). */
function SecaoEmpresa({ id }: { id: keyof typeof SECOES | string }) {
  const def = SECOES[id];
  return <PlacaSecao titulo={def.titulo} dica={def.dica} />;
}

/** Trilho de abas: só o nome escrito; a aba escolhida fica afundada (insert bevel). */
function TrilhoEmpresa({ ativa, onChange }: { ativa: string; onChange: (v: string) => void }) {
  return <AbasRolaveis abas={ABAS_EMPRESA} ativa={ativa} onChange={onChange} testidPrefixo="empresa-aba" />;
}

// ── Card da empresa ────────────────────────────────────────────────────────────
/** Logotipo REAL da empresa numa janelinha de vidro. Sem símbolo real (o de exemplo não vale), mostra um ícone neutro. */
/** Iniciais do nome (sem a palavra "Instituto"), usadas enquanto a empresa não tem logotipo real. */
function iniciais(nome: string): string {
  const palavras = nome.split(/\s+/).filter((p) => p && p.toLowerCase() !== "instituto");
  return (palavras.length ? palavras : nome.split(/\s+/)).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}
/**
 * Só busca os dados extras de um cartão (logotipo, responsável) quando ele entra na tela.
 * Antes, abrir a lista disparava cerca de 280 chamadas de uma vez (2 por empresa), estourava o limite do servidor (erro 429)
 * e fazia as abas do cadastro falharem logo depois. Uma vez visível, continua marcado como visível.
 */
function useVisivel<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [visivel, setVisivel] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (visivel || !el) return;
    const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisivel(true); o.disconnect(); } }, { rootMargin: "150px" });
    o.observe(el);
    return () => o.disconnect();
  }, [visivel]);
  return [ref, visivel];
}

function LogoEmpresa({ empresaId, nome, ativo = true }: { empresaId: number; nome: string; ativo?: boolean }) {
  const { data: url } = useQuery<string | null>({
    queryKey: ["empresa-simbolo", empresaId],
    enabled: ativo,
    retry: false,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/paxmed-2b/empresas-simbolos/${empresaId}`, { headers: collabAuthHeaders() });
      return r.ok ? URL.createObjectURL(await r.blob()) : null;
    },
  });
  return (
    <div className="vidro-logo" data-testid={`empresa-logo-${empresaId}`} data-com-logo={url ? "sim" : "nao"}>
      {url ? <img src={url} alt={`Logotipo de ${nome}`} /> : <span className="iniciais" title="Logotipo ainda não cadastrado">{iniciais(nome)}</span>}
    </div>
  );
}

// Nome do Responsável empresarial vindo do cadastro novo (abas de responsáveis); sem acesso do dono da plataforma, não mostra nada.
function useResponsavelEmpresarial(empresaId: number, ativo = true): string | null {
  const [nome, setNome] = useState<string | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    ceoApi<{ responsavelEmpresarial: { nome: string } | null }>(`/ceo/empresas/${empresaId}/responsaveis`)
      .then(d => { if (vivo) setNome(d.responsavelEmpresarial?.nome ?? null); })
      .catch(() => { if (vivo) setNome(null); });
    return () => { vivo = false; };
  }, [empresaId, ativo]);
  return nome;
}

function EmpresaCard({ empresa, onEdit, onToggleAtiva, onOpen }: {
  empresa: Empresa;
  onEdit: () => void;
  onToggleAtiva: (ativa: boolean) => void;
  onOpen: () => void;
}) {
  // O Instituto Pádua é a empresa de acesso do sistema: desativá-lo derrubaria o login (regra também no servidor).
  const protegida = ehInstitutoPadua(empresa.nome) && empresa.ativa;
  const [cartaoRef, visivel] = useVisivel<HTMLDivElement>();
  const respEmpresarial = useResponsavelEmpresarial(empresa.id, visivel);
  return (
    <div ref={cartaoRef} className={`panel-3d relative overflow-hidden flex flex-col cursor-default ${protegida ? "panel-3d-active" : ""} ${empresa.ativa ? "" : "opacity-60"}`} data-testid={`empresa-card-${empresa.id}`}>
      {/* Faixa lateral: genesis=dourado, ativa=teal, inativa=amber */}
      <div className={`absolute left-0 top-0 bottom-0 w-[4px] rounded-l-[6px] ${
        empresa.tipo === "genesis_seed" ? "bg-amber-400" :
        empresa.ativa ? "bg-primary" : "bg-amber-500"
      }`} />

      <div className="pl-4 pr-3 pt-3 pb-3 flex flex-col gap-2.5 flex-1">
        {/* Nome em janela Côncava (insert bevel) + logotipo em vidro à direita */}
        <div className="flex items-stretch gap-3">
          <div className="concave-3d flex min-h-[4.75rem] min-w-0 flex-1 flex-col justify-center px-3 py-2">
            <h3 className="font-black text-[15px] uppercase tracking-tight leading-tight">{empresa.nome}</h3>
            {empresa.nomeFantasia && (
              <p className="mt-1 truncate text-[10px] text-muted-foreground">{empresa.nomeFantasia}</p>
            )}
          </div>
          <LogoEmpresa empresaId={empresa.id} nome={empresa.nome} ativo={visivel} />
        </div>

        {/* Cada dado na sua janelinha: rótulo escrito + valor, alinhados numa linha vertical imaginária */}
        <div className="flex flex-1 flex-col gap-1.5">
          {empresa.tipo === "genesis_seed" && <JanelaDado rotulo="Papel">Espelho do Instituto Pádua</JanelaDado>}
          {empresa.cnpj && <JanelaDado rotulo="CNPJ" mono>{empresa.cnpj}</JanelaDado>}
          {(empresa.cidade || empresa.estado) && (
            <JanelaDado rotulo="Endereço">{[empresa.bairro, empresa.cidade, empresa.estado].filter(Boolean).join(" · ")}</JanelaDado>
          )}
          {empresa.telefone && <JanelaDado rotulo="Telefone">{empresa.telefone}</JanelaDado>}
          {empresa.emailGeral && <JanelaDado rotulo="E-mail">{empresa.emailGeral}</JanelaDado>}
          {respEmpresarial && <JanelaDado rotulo="Responsável">{respEmpresarial}</JanelaDado>}
          {empresa.tipoContrato && (
            <JanelaDado rotulo="Contrato">{CONTRATO_LABELS[empresa.tipoContrato] ?? empresa.tipoContrato}</JanelaDado>
          )}
        </div>

        {/* Botões */}
        <div className="flex gap-1.5 pt-0.5">
          <button type="button" onClick={onOpen}
            className="bevel-3d flex-1 py-1.5 text-[10px] font-black uppercase tracking-widest transition-colors">
            Ver equipe
          </button>
          <button type="button" onClick={onEdit} aria-label={`Editar empresa ${empresa.nome}`} title="Editar empresa" data-testid={`empresa-editar-${empresa.id}`}
            className="bevel-3d px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition-colors">
            Editar
          </button>
          {empresa.tipo !== "genesis_seed" && empresa.status !== "ARQUIVADA" && (
            <label className={`bevel-3d px-3 py-1.5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest ${protegida ? "cursor-not-allowed" : "cursor-pointer"}`}
              title={protegida ? "Empresa de acesso do sistema: não pode ser desativada" : undefined}>
              {empresa.ativa ? "Ativa" : "Inativa"}
              <ChaveOuro checked={empresa.ativa} onCheckedChange={onToggleAtiva} disabled={protegida} data-testid={`empresa-ativa-${empresa.id}`}
                aria-label={protegida ? `Empresa ${empresa.nome} protegida: não pode ser desativada` : `${empresa.ativa ? "Desativar" : "Ativar"} empresa ${empresa.nome}`} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Painel lateral de equipe ───────────────────────────────────────────────────
function PainelEquipe({ empresa, onClose }: { empresa: Empresa; onClose: () => void }) {
  const respEmpresarial = useResponsavelEmpresarial(empresa.id);
  const [tab, setTab] = useState<"cargos" | "colaboradores">("colaboradores");
  const [expandedCargo, setExpandedCargo] = useState<number | null>(null);

  const { data: cargos = [], isLoading: loadCargos } = useQuery<Cargo[]>({
    queryKey: ["cargos", empresa.id],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresa.id}/cargos`, { headers: collabAuthHeaders() });
      return r.json();
    },
  });

  const { data: colaboradores = [], isLoading: loadColab } = useQuery<Colaborador[]>({
    queryKey: ["colaboradores", empresa.id],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresa.id}/colaboradores`, { headers: collabAuthHeaders() });
      return r.json();
    },
  });

  return (
    <div className="flex flex-col h-full">
      {/* Cabeçalho do painel */}
      <div className="bevel-3d p-3 mb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">
              {TIPO_LABELS[empresa.tipo] ?? empresa.tipo}
              {empresa.tipoUnidade ? ` · ${TIPO_UNIDADE_LABELS[empresa.tipoUnidade] ?? empresa.tipoUnidade}` : ""}
            </p>
            <h2 className="font-black text-base uppercase mt-0.5">{empresa.nome}</h2>
            {empresa.cnpj && <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{empresa.cnpj}</p>}
          </div>
          <button type="button" onClick={onClose}
            className="text-[9px] font-black uppercase tracking-widest text-muted-foreground hover:text-foreground px-2 py-1 bevel-3d">
            Fechar
          </button>
        </div>
        {respEmpresarial && (
          <p className="text-[11px] text-primary font-semibold mt-1.5">Responsável: {respEmpresarial}</p>
        )}
        {empresa.tipoContrato && (
          <p className="text-[9px] text-muted-foreground/60 uppercase font-bold mt-0.5">
            Modelo histórico: {CONTRATO_LABELS[empresa.tipoContrato] ?? empresa.tipoContrato}
          </p>
        )}
      </div>

      {/* Abas */}
      <div className="flex gap-1 mb-3">
        {(["colaboradores", "cargos"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)}
            className={`flex-1 py-1.5 text-[9px] font-black uppercase tracking-widest rounded-[4px] transition-colors
              ${tab === t ? "concave-3d text-primary" : "bevel-3d text-muted-foreground hover:text-foreground"}`}>
            {t === "colaboradores"
              ? `Colaboradores (${colaboradores.length})`
              : `Cargos (${cargos.length})`}
          </button>
        ))}
      </div>

      {/* Conteúdo */}
      <div className="flex-1 overflow-y-auto space-y-2">
        {tab === "colaboradores" && (
          loadColab ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
          ) : colaboradores.length === 0 ? (
            <div className="concave-3d text-center py-8 text-muted-foreground text-sm">Nenhum colaborador cadastrado.</div>
          ) : (
            colaboradores.map((c) => (
              <div key={c.id} className="panel-3d px-3 py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`paxter-led ${c.statusAtivo ? "paxter-led-breathe paxter-led-green" : "paxter-led-amber"}`} />
                    <p className="font-bold text-[12px] truncate">{c.nomeCompleto}</p>
                  </div>
                  {c.cargoNome && (
                    <p className="text-[10px] text-primary font-semibold mt-0.5">
                      {c.cargoNome}
                      {c.cargoModalidade && <span className="text-muted-foreground font-normal"> · {c.cargoModalidade}</span>}
                    </p>
                  )}
                  {c.emailFuncional && (
                    <p className="text-[10px] text-muted-foreground truncate">{c.emailFuncional}</p>
                  )}
                  {c.dataAdmissao && (
                    <p className="text-[9px] text-muted-foreground/60 mt-0.5">
                      Desde {new Date(c.dataAdmissao).toLocaleDateString("pt-BR")}
                    </p>
                  )}
                </div>
              </div>
            ))
          )
        )}

        {tab === "cargos" && (
          loadCargos ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
          ) : cargos.length === 0 ? (
            <div className="concave-3d text-center py-8 text-muted-foreground text-sm">Nenhum cargo cadastrado.</div>
          ) : (
            cargos.map((ca) => (
              <div key={ca.id} className="panel-3d overflow-hidden">
                <button type="button"
                  onClick={() => setExpandedCargo(expandedCargo === ca.id ? null : ca.id)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-primary/5 transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="min-w-0 text-left">
                      <p className="font-bold text-[12px] truncate">{ca.cargo}</p>
                      <p className="text-[9px] text-muted-foreground">
                        {ca.codigoCompleto} {ca.modalidade && `· ${ca.modalidade}`}
                        {ca.slaDefault && ` · SLA: ${ca.slaDefault}`}
                      </p>
                    </div>
                  </div>
                  {expandedCargo === ca.id
                    ? <Minus className="w-4 h-4 shrink-0 text-primary" strokeWidth={3} />
                    : <Plus className="w-4 h-4 shrink-0 text-primary" strokeWidth={3} />}
                </button>

                {expandedCargo === ca.id && (
                  <div className="concave-3d mx-3 mb-3 p-2.5 space-y-2">
                    {ca.descricaoFuncao && (
                      <p className="text-[11px] text-muted-foreground">{ca.descricaoFuncao}</p>
                    )}
                    <div className="flex flex-wrap gap-1 pt-1">
                      <PermBadge ok={ca.podeAcessarFinanceiro} label="pode_acessar_financeiro" />
                      <PermBadge ok={ca.podeEditarProtocolos}  label="pode_editar_protocolos" />
                      <PermBadge ok={ca.podeAprovarDespesas}   label="pode_aprovar_despesas" />
                      <PermBadge ok={ca.podeAuditarCards}      label="pode_auditar_cards" />
                      <PermBadge ok={ca.podeVerOuvidoria}      label="pode_ver_ouvidoria" />
                      <PermBadge ok={ca.podeSupervisionar}     label="pode_supervisionar_outros" />
                    </div>
                  </div>
                )}
              </div>
            ))
          )
        )}
      </div>
    </div>
  );
}

// ── Tipos de documento (contratos da empresa) ─────────────────────────────────
const DOC_TIPO_LABELS: Record<string, string> = {
  contrato_social:  "Contrato Social",
  cartao_cnpj:      "Cartão do CNPJ (Receita)",
  inscricao_municipal: "Inscrição Municipal (CCM)",
  capa_constituicao:        "Capa de Constituição (Redesim)",
  declaracao_licenciamento: "Declaração de Licenciamento",
  declaracao_desimpedimento:"Declaração de Desimpedimento",
  declaracao_enquadramento: "Declaração de Enquadramento (EPP)",
  termo_licenca:    "Documento de Licença Legado",
  acordo:           "Acordo Operacional",
  ata:              "Ata de Reunião",
  procuracao:       "Procuração",
  outro:            "Outro",
};

// Capa de cada documento: ícone e faixa por tipo. O "perfil" (dados-chave) vem das linhas "Rótulo: valor" da observação.
const DOC_CAPA: Record<string, { Icone: typeof FileText; faixa: string }> = {
  contrato_social:           { Icone: FileSignature, faixa: "#0f2a4a" },
  cartao_cnpj:               { Icone: Building2,     faixa: "#1d4e7a" },
  inscricao_municipal:       { Icone: Landmark,      faixa: "#7a4a1d" },
  capa_constituicao:         { Icone: Landmark,      faixa: "#3a3f6b" },
  declaracao_licenciamento:  { Icone: ShieldCheck,   faixa: "#2f6b57" },
  declaracao_desimpedimento: { Icone: ShieldCheck,   faixa: "#6b4a2f" },
  declaracao_enquadramento:  { Icone: Receipt,       faixa: "#5a3a6b" },
};

function CapaDocumento({ tipo }: { tipo: string }) {
  const { Icone, faixa } = DOC_CAPA[tipo] ?? { Icone: FileText, faixa: "#3b4656" };
  return (
    <div className="concave-3d shrink-0 overflow-hidden rounded-[6px]" style={{ width: 64, height: 88 }} aria-hidden>
      <div className="flex h-full flex-col items-center justify-between py-2"
        style={{ background: `linear-gradient(160deg, ${faixa}, #0b1626)` }}>
        <div style={{ height: 4, width: "100%", background: "linear-gradient(90deg,#b8902f,#f1d98a,#b8902f)" }} />
        <Icone className="h-6 w-6" style={{ color: "#f1d98a" }} />
        <span className="px-1 text-center text-[7px] font-black uppercase leading-tight tracking-wider" style={{ color: "#f1d98a" }}>
          {(DOC_TIPO_LABELS[tipo] ?? "Documento").split(" (")[0]}
        </span>
      </div>
    </div>
  );
}

function perfilDe(obs: string | null): { linhas: [string, string][]; texto: string[] } {
  const linhas: [string, string][] = [];
  const texto: string[] = [];
  for (const l of (obs ?? "").split("\n").map((x) => x.trim()).filter(Boolean)) {
    const i = l.indexOf(": ");
    if (i > 0 && i < 32) linhas.push([l.slice(0, i), l.slice(i + 2)]);
    else texto.push(l);
  }
  return { linhas, texto };
}

interface EmpresaContrato {
  id: number;
  empresaId: number;
  nome: string;
  tipo: string;
  tamanhoBytes: number | null;
  mimeType: string | null;
  driveFileId: string | null;
  driveUrl: string | null;
  observacao: string | null;
  criadoEm: string;
  temArquivo?: boolean;
}

// ── Sub-componente: lista e upload de contratos ────────────────────────────────
function ContratosList({ empresaId }: { empresaId: number }) {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [tipo, setTipo] = useState("contrato_social");
  const [obs, setObs] = useState("");

  const { data: contratos = [], isLoading } = useQuery<EmpresaContrato[]>({
    queryKey: ["empresa-contratos", empresaId],
    queryFn: async () => {
      if (!empresaId) return [];
      const r = await fetch(`${apiBase}/empresas/${empresaId}/contratos`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Erro ao carregar contratos");
      return r.json();
    },
    enabled: !!empresaId,
  });

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !empresaId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("tipo", tipo);
      if (obs) fd.append("observacao", obs);
      const r = await fetch(`${apiBase}/empresas/${empresaId}/contratos`, {
        method: "POST",
        headers: collabAuthHeaders(),
        body: fd,
      });
      if (!r.ok) throw new Error("Erro no upload");
      toast.success("Documento enviado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["empresa-contratos", empresaId] });
      setObs("");
      e.target.value = "";
    } catch {
      toast.error("Falha ao enviar documento.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(c: EmpresaContrato) {
    const r = await fetch(`${apiBase}/empresas/${empresaId}/contratos/${c.id}/arquivo`, { headers: collabAuthHeaders() });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      toast.error(j.error || "Não foi possível baixar o documento.");
      return;
    }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = c.nome; a.click();
    URL.revokeObjectURL(url);
    toast.success("Cópia baixada. O original continua guardado no sistema.");
  }

  async function handleDelete(docId: number, nome: string) {
    if (!confirm(`Arquivar "${nome}"? Ele sai da lista, mas a cópia continua guardada no sistema.`)) return;
    await fetch(`${apiBase}/empresas/${empresaId}/contratos/${docId}`, {
      method: "DELETE",
      headers: collabAuthHeaders(),
    });
    queryClient.invalidateQueries({ queryKey: ["empresa-contratos", empresaId] });
    toast.success("Documento arquivado.");
  }

  function fmtSize(bytes: number | null) {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <div className="space-y-5">
      {/* Painel de upload */}
      <div className="panel-3d p-4 space-y-3">
        <p className="text-[10px] font-black uppercase tracking-wider text-primary mb-2">Adicionar Documento</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="lbl block mb-1">Tipo de Documento</label>
            <div className="concave-3d p-1">
              <Select value={tipo} onValueChange={setTipo}>
                <SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DOC_TIPO_LABELS).map(([v, l]) => (
                    <SelectItem key={v} value={v}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="lbl block mb-1">Observação (opcional)</label>
            <Input value={obs} onChange={(e) => setObs(e.target.value)}
              placeholder="Ex: Última alteração 2024, 3ª via..." className="field-engraved text-[11px]" />
          </div>
        </div>
        <label className={`bevel-3d flex items-center gap-2 px-4 py-2 cursor-pointer w-fit text-[11px] font-black uppercase tracking-wider ${uploading ? "opacity-50 pointer-events-none" : ""}`}>
          {uploading
            ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando...</>
            : <><Upload className="w-3.5 h-3.5" /> Selecionar Arquivo</>}
          <input type="file" className="hidden" onChange={handleUpload} disabled={uploading}
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.zip,.xml" />
        </label>
        <p className="text-[9px] text-muted-foreground/60">
          PDF, DOC, DOCX, imagem ou ZIP — até 100 MB. O arquivo fica guardado no sistema (baixar é só uma cópia) e também vai ao Google Drive, se a empresa tiver pasta.
        </p>
      </div>

      {/* Lista de documentos */}
      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : contratos.length === 0 ? (
        <div className="concave-3d p-6 text-center text-[11px] text-muted-foreground">
          Nenhum documento cadastrado. Clique em "Selecionar Arquivo" para adicionar o primeiro.
        </div>
      ) : (
        <div className="space-y-2">
          {contratos.map((c) => (
            <div key={c.id} className="panel-3d p-3 flex items-start gap-3">
              <CapaDocumento tipo={c.tipo} />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-black text-foreground truncate">{c.nome}</p>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="bevel-3d text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 text-primary">
                    {DOC_TIPO_LABELS[c.tipo] ?? c.tipo}
                  </span>
                  {c.tamanhoBytes && (
                    <span className="text-[9px] text-muted-foreground">{fmtSize(c.tamanhoBytes)}</span>
                  )}
                  <span className="text-[9px] text-muted-foreground">
                    {new Date(c.criadoEm).toLocaleDateString("pt-BR")}
                  </span>
                  {c.driveUrl && (
                    <span className="text-[9px] text-emerald-600 font-bold">Drive ✓</span>
                  )}
                </div>
                {(() => {
                  const { linhas, texto } = perfilDe(c.observacao);
                  return (
                    <>
                      {linhas.length > 0 && (
                        <dl className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-[auto_1fr]">
                          {linhas.map(([k, v], i) => (
                            <div key={i} className="contents">
                              <dt className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">{k}</dt>
                              <dd className="text-[10px] text-foreground">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {texto.map((t, i) => <p key={i} className="text-[9px] text-muted-foreground/70 mt-0.5">{t}</p>)}
                    </>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {c.temArquivo && (
                  <button type="button" onClick={() => void handleDownload(c)}
                    className="bevel-3d p-1.5 text-primary hover:text-primary/80" title="Baixar uma cópia">
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
                {c.driveUrl && (
                  <a href={c.driveUrl} target="_blank" rel="noopener noreferrer"
                    className="bevel-3d p-1.5 text-primary hover:text-primary/80" title="Abrir no Drive">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button type="button" onClick={() => handleDelete(c.id, c.nome)}
                  className="bevel-3d p-1.5 text-destructive hover:text-destructive/80" title="Arquivar">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Modal: Importar Contratos do Google Drive ──────────────────────────────────
interface DriveArquivo {
  driveFileId: string;
  name: string;
  mimeType: string;
  size: number | null;
  parentFolder: string | null;
  driveUrl: string;
  suggestedEmpresaId: number | null;
}
interface EmpresaSimples { id: number; nome: string; }

function DriveImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [folderUrl, setFolderUrl] = useState("https://drive.google.com/drive/folders/17yRHZ4wa6PhjfvYrgsXygNK_th1S72Wf");
  const [scanning, setScanning] = useState(false);
  const [arquivos, setArquivos] = useState<DriveArquivo[]>([]);
  const [empresasOpts, setEmpresasOpts] = useState<EmpresaSimples[]>([]);
  const [empresaMap, setEmpresaMap] = useState<Record<string, number | "">>({});
  const [tipoMap, setTipoMap] = useState<Record<string, string>>({});
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function extractFolderId(url: string): string {
    const m = url.match(/folders\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : url.trim();
  }

  async function handleScan() {
    setErro(null);
    setScanning(true);
    setArquivos([]);
    setSelecionados(new Set());
    try {
      const folderId = extractFolderId(folderUrl);
      const r = await fetch(`${apiBase}/empresas/drive-scan?folderId=${encodeURIComponent(folderId)}`, {
        headers: collabAuthHeaders(),
      });
      if (!r.ok) { const e = await r.json(); throw new Error(e.error ?? "Erro ao escanear"); }
      const data = await r.json();
      setArquivos(data.arquivos);
      setEmpresasOpts(data.empresas);
      // pré-preenche os mapas com a sugestão automática
      const em: Record<string, number | ""> = {};
      const tm: Record<string, string> = {};
      const sel = new Set<string>();
      for (const a of data.arquivos as DriveArquivo[]) {
        em[a.driveFileId] = a.suggestedEmpresaId ?? "";
        tm[a.driveFileId] = "contrato_social";
        if (a.suggestedEmpresaId) sel.add(a.driveFileId);
      }
      setEmpresaMap(em);
      setTipoMap(tm);
      setSelecionados(sel);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setScanning(false);
    }
  }

  async function handleImport() {
    setImporting(true);
    try {
      const itens = arquivos
        .filter(a => selecionados.has(a.driveFileId) && empresaMap[a.driveFileId])
        .map(a => ({
          driveFileId: a.driveFileId,
          empresaId: Number(empresaMap[a.driveFileId]),
          tipo: tipoMap[a.driveFileId] ?? "contrato_social",
          nome: a.name,
          mimeType: a.mimeType,
          size: a.size,
          driveUrl: a.driveUrl,
        }));
      if (!itens.length) { toast.error("Selecione ao menos um arquivo com empresa definida."); return; }
      const r = await fetch(`${apiBase}/empresas/drive-import`, {
        method: "POST",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ itens }),
      });
      if (!r.ok) throw new Error("Erro ao importar");
      const data = await r.json();
      toast.success(`${data.inseridos} documento(s) vinculado(s) com sucesso!`);
      queryClient.invalidateQueries({ queryKey: ["empresa-contratos"] });
      onClose();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setImporting(false);
    }
  }

  function toggleSel(id: string) {
    setSelecionados(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  function fmtSize(b: number | null) {
    if (!b) return "";
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  const prontos = arquivos.filter(a => selecionados.has(a.driveFileId) && empresaMap[a.driveFileId]).length;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 py-4 border-b border-border/40 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-[13px] font-black uppercase tracking-wider">
            <FolderSearch className="w-4 h-4 text-primary" />
            Importar Contratos do Google Drive
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Input da URL */}
          <div className="panel-3d p-4 space-y-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-primary">Pasta no Drive</p>
            <div className="flex gap-2">
              <Input value={folderUrl} onChange={e => setFolderUrl(e.target.value)}
                placeholder="URL ou ID da pasta do Google Drive"
                className="field-engraved text-[11px] font-mono flex-1" />
              <button type="button" onClick={handleScan} disabled={scanning || !folderUrl}
                className="bevel-3d px-4 py-2 text-[11px] font-black uppercase tracking-wider disabled:opacity-50 flex items-center gap-2 shrink-0">
                {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderSearch className="w-3.5 h-3.5" />}
                {scanning ? "Escaneando..." : "Escanear"}
              </button>
            </div>
            <p className="text-[9px] text-muted-foreground/60">
              O sistema lista os arquivos da pasta (e subpastas de 1 nível), tenta casar cada arquivo com uma empresa pelo nome e pré-seleciona os que reconheceu.
            </p>
          </div>

          {/* Erro */}
          {erro && (
            <div className="concave-3d p-3 flex items-center gap-2 text-[11px] text-destructive">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {erro}
            </div>
          )}

          {/* Tabela de resultados */}
          {arquivos.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-black uppercase tracking-wider text-primary">
                  {arquivos.length} arquivo(s) encontrado(s) — {prontos} prontos para importar
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setSelecionados(new Set(arquivos.map(a => a.driveFileId)))}
                    className="bevel-3d px-2 py-1 text-[9px] font-black uppercase tracking-wider">Selecionar Todos</button>
                  <button type="button" onClick={() => setSelecionados(new Set())}
                    className="bevel-3d px-2 py-1 text-[9px] font-black uppercase tracking-wider">Limpar</button>
                </div>
              </div>

              <div className="concave-3d overflow-x-auto">
                <table className="w-full text-[10px]">
                  <thead>
                    <tr className="border-b border-border/30">
                      <th className="py-2 px-2 text-left w-6"></th>
                      <th className="py-2 px-2 text-left font-black uppercase tracking-wider text-primary">Arquivo</th>
                      <th className="py-2 px-2 text-left font-black uppercase tracking-wider text-primary">Empresa</th>
                      <th className="py-2 px-2 text-left font-black uppercase tracking-wider text-primary">Tipo de Doc</th>
                      <th className="py-2 px-2 text-left font-black uppercase tracking-wider text-primary">Tamanho</th>
                      <th className="py-2 px-2 w-6"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {arquivos.map(a => (
                      <tr key={a.driveFileId} className={`border-b border-border/20 ${selecionados.has(a.driveFileId) ? "bg-primary/5" : ""}`}>
                        <td className="py-1.5 px-2">
                          <button type="button" onClick={() => toggleSel(a.driveFileId)}
                            className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${selecionados.has(a.driveFileId) ? "bg-primary border-primary" : "border-border/60"}`}>
                            {selecionados.has(a.driveFileId) && <Check className="w-2.5 h-2.5 text-white" />}
                          </button>
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="max-w-[200px]">
                            <p className="font-bold truncate" title={a.name}>{a.name}</p>
                            {a.parentFolder && <p className="text-muted-foreground/60 truncate">📁 {a.parentFolder}</p>}
                          </div>
                        </td>
                        <td className="py-1.5 px-2 min-w-[160px]">
                          <div className="concave-3d p-0.5">
                            <select value={empresaMap[a.driveFileId] ?? ""}
                              onChange={e => setEmpresaMap(prev => ({ ...prev, [a.driveFileId]: e.target.value ? Number(e.target.value) : "" }))}
                              className="bg-transparent text-[10px] w-full px-1 py-0.5 outline-none">
                              <option value="">— não importar —</option>
                              {empresasOpts.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
                            </select>
                          </div>
                        </td>
                        <td className="py-1.5 px-2 min-w-[140px]">
                          <div className="concave-3d p-0.5">
                            <select value={tipoMap[a.driveFileId] ?? "contrato_social"}
                              onChange={e => setTipoMap(prev => ({ ...prev, [a.driveFileId]: e.target.value }))}
                              className="bg-transparent text-[10px] w-full px-1 py-0.5 outline-none">
                              {Object.entries(DOC_TIPO_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-muted-foreground/70">{fmtSize(a.size)}</td>
                        <td className="py-1.5 px-2">
                          <a href={a.driveUrl} target="_blank" rel="noopener noreferrer"
                            className="text-primary hover:text-primary/70" title="Abrir no Drive">
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-3 border-t border-border/40 shrink-0 flex justify-end gap-2">
          <Button type="button" className="btn-3d-soft" onClick={onClose}>Cancelar</Button>
          {prontos > 0 && (
            <Button type="button" className="btn-3d px-6" onClick={handleImport} disabled={importing}>
              {importing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
              Importar {prontos} documento{prontos !== 1 ? "s" : ""}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Página principal ───────────────────────────────────────────────────────────
export default function CadastroEmpresas() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen]   = useState(false);
  const [activeFormTab, setActiveFormTab] = useState("ident");
  const [identidadeAlterada, setIdentidadeAlterada] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [painelEmpresa, setPainelEmpresa] = useState<Empresa | null>(null);
  // Por enquanto as inativas continuam visíveis (no fim do próprio grupo); o interruptor do topo as esconde.
  const [mostrarInativas, setMostrarInativas] = useState(true);
  // Sanfona por cidade: grupos fechados (lembrados neste navegador) para olhar as cidades de baixo sem rolar.
  const [fechados, setFechados] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("padcom.empresas.gruposFechados") || "[]") as string[]); } catch { return new Set(); }
  });
  const alternarGrupo = (chave: string) => setFechados((atual) => {
    const novo = new Set(atual);
    if (!novo.delete(chave)) novo.add(chave);
    return novo;
  });
  useEffect(() => { localStorage.setItem("padcom.empresas.gruposFechados", JSON.stringify([...fechados])); }, [fechados]);
  const [driveImportOpen, setDriveImportOpen] = useState(false);

  const { data: empresas = [], isLoading, isError, refetch } = useQuery<Empresa[]>({
    queryKey: ["empresas"],
    retry: false,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Erro ao carregar empresas");
      return r.json();
    },
  });

  // Empresa sendo editada no formulário (deriva de editingId + lista carregada)
  const selectedEmpresa = editingId ? (empresas.find((e) => e.id === editingId) ?? null) : null;

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY });

  // Segmentos da empresa: null = não mexeu (nada é enviado); lista = enviar ao salvar a empresa.
  const [segmentosAlterados, setSegmentosAlterados] = useState<ItemSegmento[] | null>(null);
  const saveMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const url = editingId ? `${apiBase}/empresas/${editingId}` : `${apiBase}/empresas`;
      const r = await fetch(url, {
        method: editingId ? "PUT" : "POST",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(values),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Erro ao salvar empresa.");
      if (segmentosAlterados) {
        const idSalvo = editingId ?? (d as { id?: number }).id;
        if (!idSalvo) throw new Error("Empresa salva, mas não foi possível identificar o cadastro para gravar os segmentos.");
        try { await gravarSegmentos(idSalvo, segmentosAlterados); }
        catch (e) { throw new Error(`Empresa salva, mas os segmentos não foram gravados: ${(e as Error).message}`); }
        queryClient.invalidateQueries({ queryKey: ["empresa-segmentos", idSalvo] });
      }
      return d;
    },
    onSuccess: () => {
      setSegmentosAlterados(null);
      queryClient.invalidateQueries({ queryKey: ["empresas"] });
      toast.success(editingId ? "Empresa atualizada!" : "Empresa cadastrada!");
      setFormOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Interruptor ativar/desativar (reversível). Excluir/arquivar empresa não é oferecido nesta tela por enquanto.
  const { toast: aviso } = useToast();
  const ativaMutation = useMutation({
    mutationFn: async ({ id, ativa }: { id: number; ativa: boolean }) => {
      const r = await fetch(`${apiBase}/empresas/${id}`, {
        method: "PUT",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ ativa }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível alterar a empresa.");
      return d;
    },
    onSuccess: (_d, { ativa }) => {
      queryClient.invalidateQueries({ queryKey: ["empresas"] });
      aviso({ title: ativa ? "Empresa ativada." : "Empresa desativada. Nada foi apagado." });
    },
    onError: (e: Error) => aviso({ title: e.message, variant: "destructive" }),
  });
  const alternarAtiva = (e: Empresa, ativa: boolean) => {
    if (!ativa && !window.confirm(`Desativar "${e.nome}"? Ela sai das listas ativas e das escolhas. Nada é apagado e você pode reativar.`)) return;
    ativaMutation.mutate({ id: e.id, ativa });
  };

  const openNew = () => {
    setEditingId(null);
    setIdentidadeAlterada(false);
    form.reset(EMPTY);
    setActiveFormTab("ident");
    setSegmentosAlterados(null);
    setFormOpen(true);
  };
  const openEdit = (e: Empresa) => {
    setEditingId(e.id);
    setIdentidadeAlterada(false);
    form.reset({
      nome: e.nome, nomeFantasia: e.nomeFantasia || "", razaoSocial: e.razaoSocial || "",
      nick: e.nick || "", cnpj: e.cnpj || "",
      tipo: e.tipo, tipoUnidade: normalizarTipoUnidade(e.tipoUnidade),
      classificacaoAssistencial: e.classificacaoAssistencial || "", grauComplexidade: e.grauComplexidade || "",
      status: e.status, ativa: e.ativa,
      donoNome: e.donoNome || "", slug: e.slug || "", areaUrl: e.areaUrl || "", timezone: e.timezone || "America/Sao_Paulo",
      cnae: e.cnae ? formatarCnaeExistente(e.cnae) : "", cnaeDescricao: e.cnaeDescricao || "",
      naturezaJuridica: e.naturezaJuridica || "Ltda",
      regimeTributario: e.regimeTributario || "",
      inscricaoEstadual: e.inscricaoEstadual || "", inscricaoMunicipal: e.inscricaoMunicipal || "", nire: e.nire || "",
      dataAbertura: e.dataAbertura || "", capitalSocial: e.capitalSocial?.toString() || "",
      optanteSimples: e.optanteSimples ?? true,
      responsavelLegalNome: e.responsavelLegalNome || "", responsavelLegalCpf: e.responsavelLegalCpf || "",
      contadorNome: e.contadorNome || "", contadorCrc: e.contadorCrc || "",
      contadorEmail: e.contadorEmail || "", contadorTelefone: e.contadorTelefone || "",
      endereco: e.endereco || "", numero: e.numero || "",
      complemento: e.complemento || "", cep: e.cep || "",
      bairro: e.bairro || "", cidade: e.cidade || "", estado: e.estado || "", zona: e.zona || "",
      enderecoFiscal: e.enderecoFiscal || "", complementoFiscal: (e as any).complementoFiscal || "", cepFiscal: e.cepFiscal || "",
      bairroFiscal: e.bairroFiscal || "", cidadeFiscal: e.cidadeFiscal || "",
      estadoFiscal: e.estadoFiscal || "", codigoIbge: e.codigoIbge || "",
      telefone: e.telefone || "", emailGeral: e.emailGeral || "",
      emailAgenda: e.emailAgenda || "", emailEnfermagem: e.emailEnfermagem || "",
      emailFinanceiro: e.emailFinanceiro || "",
      nfeAmbiente: e.nfeAmbiente || "homologacao", nfeSerie: e.nfeSerie || "1",
      nfeProximoNumero: e.nfeProximoNumero ?? 1,
      nfeCodigoServico: e.nfeCodigoServico || "", nfeAliquotaIss: e.nfeAliquotaIss?.toString() || "",
      nfeCodigoIss: e.nfeCodigoIss || "", nfeDiscriminacaoPadrao: e.nfeDiscriminacaoPadrao || "",
      certTipo: e.certTipo || "a1", certValidade: e.certValidade || "",
      certStatus: e.certStatus || "ausente",
      zapsignToken: e.zapsignToken || "", zapsignEmail: e.zapsignEmail || "",
      waNumero: e.waNumero || "", waPhoneNumberId: e.waPhoneNumberId || "",
      waBusinessAccountId: e.waBusinessAccountId || "", waToken: e.waToken || "",
      twilioAccountSid: e.twilioAccountSid || "", twilioAuthToken: e.twilioAuthToken || "",
      twilioNumero: e.twilioNumero || "",
      telegramBotToken: e.telegramBotToken || "", telegramChatId: e.telegramChatId || "",
      telegramBotUsername: e.telegramBotUsername || "",
      zohoEmail: e.zohoEmail || "", zohoStatus: e.zohoStatus || "sugerido",
      googleCalendarId: e.googleCalendarId || "", googleDriveFolderId: e.googleDriveFolderId || "",
    });
    setActiveFormTab("ident");
    setSegmentosAlterados(null);
    setFormOpen(true);
  };
  const handleFormOpen = (open: boolean) => {
    if (!open && (form.formState.isDirty || identidadeAlterada) &&
      !window.confirm("Há alterações não salvas. Fechar descartará essas alterações. Continuar?")) return;
    setFormOpen(open);
  };
  const changeFormTab = (value: string) => {
    if (activeFormTab === "marca-documento" && value !== activeFormTab && identidadeAlterada) {
      if (!window.confirm("Mudar de seção descartará as alterações não salvas da identidade. Continuar?")) return;
      setIdentidadeAlterada(false);
    }
    setActiveFormTab(value);
  };

  // ── Agrupamento geográfico normalizado ("São Paulo" = "Sao Paulo") ──────────
  // Grupo do Instituto Padua primeiro; demais em ordem alfabética determinística.
  const grupos = useMemo(() => {
    // Inativas ficam no MESMO grupo de cidade (e de zona), só que no fim dele; o interruptor do topo as esconde.
    const visiveis = mostrarInativas ? empresas : empresas.filter((e) => e.ativa);
    const map = new Map<string, { rotulo: string; lista: Empresa[] }>();
    for (const e of visiveis) {
      const cidade = e.cidade?.trim() || "";
      const uf = e.estado?.trim().toUpperCase() || "";
      const chave = `${semAcento(cidade)}|${uf}`;
      const rotulo = cidade && uf ? `${cidade} · ${uf}` : cidade ? cidade : uf ? `Estado: ${uf}` : "Sem Localização";
      const atual = map.get(chave);
      if (!atual) map.set(chave, { rotulo, lista: [e] });
      else {
        atual.lista.push(e);
        // Prefere a grafia acentuada como rótulo visível (São Paulo > Sao Paulo).
        if (rotulo.normalize("NFD").length > atual.rotulo.normalize("NFD").length) atual.rotulo = rotulo;
      }
    }
    const ativasPrimeiro = (a: Empresa, b: Empresa) => Number(b.ativa) - Number(a.ativa) || compararEmpresas(a, b);
    const entradas = [...map.entries()].map(([chave, g]) => ({ chave, rotulo: g.rotulo, lista: [...g.lista].sort(ativasPrimeiro) }));
    return entradas.sort((a, b) => {
      const pa = a.lista.some((e) => ehInstitutoPadua(e.nome)) ? 0 : 1;
      const pb = b.lista.some((e) => ehInstitutoPadua(e.nome)) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const sa = a.chave === "|" ? 1 : 0; const sb = b.chave === "|" ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return a.rotulo.localeCompare(b.rotulo, "pt-BR", { sensitivity: "base" });
    });
  }, [empresas, mostrarInativas]);

  const [codigosAberto, setCodigosAberto] = useState(false);
  const todasAbertas = grupos.every((g) => !fechados.has(g.chave));

  // ── Navegação profunda: /cadastros/empresas?empresa=ID&aba=marca-documento ──
  const deepLinkTratado = useRef(false);
  useEffect(() => {
    if (deepLinkTratado.current || isLoading || isError) return;
    const params = new URLSearchParams(window.location.search);
    const alvo = params.get("empresa");
    if (!alvo) return;
    deepLinkTratado.current = true;
    const empresa = empresas.find((e) => String(e.id) === alvo);
    if (!empresa) { toast.error("A empresa solicitada não foi encontrada."); return; }
    openEdit(empresa);
    const aba = params.get("aba");
    if (aba && ABAS_VALIDAS.includes(aba)) setActiveFormTab(aba);
  }, [empresas, isLoading, isError]);


  return (
    <div className="flex h-full gap-4">
      {/* Coluna principal */}
      <div className="flex flex-col gap-4 flex-1 min-w-0">

        {/* Cabeçalho: só título e ações, nenhum número */}
        <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight uppercase">EMPRESAS CLÍNICAS INDEPENDENTES</h1>
            <p className="text-muted-foreground text-[10px] font-bold uppercase tracking-widest mt-0.5">Cadastros clínicos</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a href={`${import.meta.env.BASE_URL}cadastros/notas-fiscais-nacional`} data-testid="empresas-notas-fiscais" className="bevel-3d inline-flex items-center px-3 py-1.5 text-[10px] font-black uppercase tracking-widest">Notas fiscais</a>
              <label className="bevel-3d inline-flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest">
                Mostrar inativas
                <ChaveOuro checked={mostrarInativas} onCheckedChange={setMostrarInativas} data-testid="empresas-mostrar-inativas"
                  aria-label="Mostrar empresas inativas na lista" />
              </label>
              <button type="button" data-testid="empresas-alternar-todos"
                onClick={() => setFechados(todasAbertas ? new Set(grupos.map((g) => g.chave)) : new Set())}
                className="bevel-3d px-3 py-1.5 text-[10px] font-black uppercase tracking-widest">
                {todasAbertas ? "Recolher todas as cidades" : "Abrir todas as cidades"}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:flex lg:shrink-0">
            <Button onClick={() => setDriveImportOpen(true)} className="btn-3d-soft min-w-0 px-2 sm:px-4 text-[10px] sm:text-xs">
              IMPORTAR DO DRIVE
            </Button>
            <Button onClick={openNew} className="btn-3d min-w-0 px-2 sm:px-5 text-[10px] sm:text-xs">
              NOVA EMPRESA
            </Button>
          </div>
        </div>

        {/* Grade de cards — agrupamento geográfico data-bound */}
        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : isError ? (
          <div role="alert" className="concave-3d text-center py-10 text-sm">
            <p>Não foi possível carregar as empresas. Verifique sua sessão e tente novamente.</p>
            <Button type="button" className="btn-3d-soft mt-4" onClick={() => void refetch()}>Tentar novamente</Button>
          </div>
        ) : empresas.length === 0 ? (
          <div className="concave-3d text-center py-16 text-muted-foreground text-sm">
            Nenhuma empresa cadastrada. Clique em NOVA EMPRESA.
          </div>
        ) : (
          <div className="space-y-8">
            {grupos.map(({ chave: grupoChave, rotulo: cidadeKey, lista }) => (
              <div key={grupoChave} data-testid={`empresas-grupo-${grupoChave}`}>
                <BarraGrupo titulo={cidadeKey} aberto={!fechados.has(grupoChave)} onAlternar={() => alternarGrupo(grupoChave)}
                  testId="empresas-grupo-rotulo" testIdControle={`empresas-grupo-toggle-${grupoChave}`} />
                <SanfonaVertical aberta={!fechados.has(grupoChave)} testId={`empresas-grupo-corpo-${grupoChave}`}>
                  <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 xl:grid-cols-3">
                    {lista.map((e) => (
                      <EmpresaCard key={e.id} empresa={e}
                        onEdit={() => openEdit(e)} onToggleAtiva={(v) => alternarAtiva(e, v)}
                        onOpen={() => setPainelEmpresa(e)} />
                    ))}
                  </div>
                </SanfonaVertical>
              </div>
            ))}
          </div>
        )}

        {/* Códigos internos: fica no fim da lista, fechado, com explicação escrita */}
        <div className="space-y-2 pt-2" data-testid="empresas-codigos">
          <BarraGrupo titulo="Códigos das empresas" aberto={codigosAberto} onAlternar={() => setCodigosAberto((v) => !v)} testIdControle="empresas-codigos-toggle" />
          <p className="text-[11px] text-muted-foreground">Códigos internos que identificam cada empresa e cada local nos registros do sistema. Clique na barra para abrir ou fechar.</p>
          <SanfonaVertical aberta={codigosAberto}>
            <div className="panel-3d-sub p-4"><SemanticCodeManager /></div>
          </SanfonaVertical>
        </div>
      </div>

      {/* Resumo visual da equipe (janelinha); o detalhe completo é a aba Equipe do cadastro */}
      <EquipeResumoJanela empresa={painelEmpresa} onFechar={() => setPainelEmpresa(null)}
        onAbrirCompleta={() => { const e = painelEmpresa; setPainelEmpresa(null); if (e) { openEdit(e); setActiveFormTab("equipe"); } }} />

      {/* Modal: Importar do Drive */}
      <DriveImportModal open={driveImportOpen} onClose={() => setDriveImportOpen(false)} />

      {/* Dialog — Formulário criar/editar com abas */}
      <Dialog open={formOpen} onOpenChange={handleFormOpen}>
        <DialogContent className="pax-dialogo-fixo pax-dialogo-cheio top-2 translate-y-0 w-[calc(100vw-1rem)] max-w-[96rem] p-0 gap-0" data-testid="empresa-dialogo">
          <DialogHeader className="px-6 py-3 pr-12 border-b border-border/40 shrink-0 flex-row items-center gap-3 space-y-0">
            <DialogTitle className="bevel-3d inline-flex h-7 shrink-0 items-center px-3 text-[11px] font-black uppercase tracking-[0.18em] text-primary">
              {editingId ? "Editar empresa" : "Nova empresa"}
            </DialogTitle>
            {selectedEmpresa && (
              <p className="min-w-0 truncate text-[13px] font-black uppercase tracking-tight" data-testid="empresa-dialogo-identificacao">
                {selectedEmpresa.nome}
                {selectedEmpresa.cnpj && <span className="ml-3 hidden font-mono text-[11px] font-semibold text-muted-foreground md:inline">{selectedEmpresa.cnpj}</span>}
              </p>
            )}
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => {
              if (identidadeAlterada && !window.confirm("Salvar a empresa fechará esta janela e descartará as alterações não salvas da identidade. Continuar?")) return;
              saveMutation.mutate(v);
            }, (errors) => {
              if (errors.nome || errors.slug) changeFormTab("ident");
              else if (errors.cnae || errors.regimeTributario) changeFormTab("fiscal");
              else if (errors.nfeProximoNumero) changeFormTab("nfe");
              toast.error("Confira os campos destacados antes de salvar a empresa.");
            })} className="flex flex-col flex-1 min-h-0">
              <Tabs value={activeFormTab} onValueChange={changeFormTab} className="flex flex-col flex-1 min-h-0">

                {/* Trilho de abas: uma linha, altura fixa (Padrão 36) */}
                <div className="mx-4 sm:mx-6 mt-3 shrink-0">
                  <TrilhoEmpresa ativa={activeFormTab} onChange={changeFormTab} />
                </div>

                <TabsContent value="marca-documento" className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para configurar a identidade.</p>
                  ) : import.meta.env.DEV ? (
                    <Paxmed2bEmpresa key={editingId} empresaId={editingId} onDirtyChange={setIdentidadeAlterada} />
                  ) : (
                    <p className="concave-3d p-4 text-xs">A personalização dos documentos ainda está em teste e não está disponível nesta versão.</p>
                  )}
                </TabsContent>

                {/* ── ABA: CLASSIFICAÇÃO (Padrão 38): escolher clicando, nunca digitar ─────────── */}
                <TabsContent value="classificacao" className="flex-1 overflow-y-auto px-4 py-3 mt-0">
                  <ClassificacaoEmpresa
                    control={form.control}
                    espelho={selectedEmpresa?.tipo === "genesis_seed"}
                    empresaId={editingId}
                    segmentos={segmentosAlterados}
                    onSegmentos={setSegmentosAlterados}
                    onEscolher={(campo, valor, extras) => {
                      form.setValue(campo, valor, { shouldDirty: true });
                      if (extras?.cnaeDescricao) form.setValue("cnaeDescricao", extras.cnaeDescricao, { shouldDirty: true });
                    }}
                  />
                </TabsContent>

                {/* ── ABA: DADOS ────────────────────────────────────────────────── */}
                <TabsContent value="ident" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <SecaoEmpresa id="identificacao" />
                    <FormField control={form.control} name="nome" render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel className="lbl">Nome no Sistema *</FormLabel>
                        <FormControl><Input placeholder="Ex: Instituto Padua" {...field} className="field-engraved" /></FormControl>
                        <p className="text-[9px] text-muted-foreground">Nome principal exibido nos cadastros internos.</p>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nomeFantasia" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Nome Fantasia</FormLabel>
                        <FormControl><Input placeholder="Nome de divulgação da empresa" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="razaoSocial" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Razão Social</FormLabel>
                        <FormControl><Input placeholder="Nome jurídico completo (para NF-e e contratos)" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nick" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Apelido Interno</FormLabel>
                        <FormControl><Input placeholder="Como a equipe chama" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="cnpj" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CNPJ</FormLabel>
                        <FormControl><Input placeholder="00.000.000/0001-00" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <ResumoClassificacao control={form.control} espelho={selectedEmpresa?.tipo === "genesis_seed"} onAbrir={() => changeFormTab("classificacao")} />
                    <FormField control={form.control} name="status" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Status</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="ATIVO">Ativo</SelectItem>
                              <SelectItem value="SUSPENSO">Suspenso</SelectItem>
                              <SelectItem value="CANCELADO">Cancelado</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                    {/* "Responsável Principal" (donoNome) saiu da aba Dados: quem responde pela clínica vem das abas Responsável empresarial e Responsável médico. A coluna no banco e o valor gravado são preservados. */}
                    <FormField control={form.control} name="slug" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Slug (URL interna)</FormLabel>
                        <FormControl><Input placeholder="instituto-padua" {...field} onChange={(e) => field.onChange(e.target.value.toLowerCase())} className="field-engraved font-mono text-[11px]" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="areaUrl" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">URL da Área do Paciente</FormLabel>
                        <FormControl><Input placeholder="https://app.institutopadua.com.br" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                        <p className="text-[9px] text-muted-foreground mt-0.5">
                          URL base da área do paciente para este tenant (ex: enviada no Guia Digital).
                        </p>
                      </FormItem>
                    )} />
                    <SecaoEmpresa id="contatos" />
                    <FormField control={form.control} name="telefone" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Telefone / WhatsApp</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="emailGeral" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail Geral</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="emailAgenda" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail Agenda</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="emailEnfermagem" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail Enfermagem</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="emailFinanceiro" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail Financeiro</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <SecaoEmpresa id="historico" />
                    <div className="concave-3d space-y-2 p-3 text-[11px]">
                      <p className="text-muted-foreground">
                        Informações antigas preservadas apenas para consulta. Esta tela não cria cobranças
                        e não permite alterar esses valores.
                      </p>
                      <p>
                        Modelo registrado:{" "}
                        <strong>{selectedEmpresa?.tipoContrato
                          ? CONTRATO_LABELS[selectedEmpresa.tipoContrato] ?? selectedEmpresa.tipoContrato
                          : "Sem registro"}</strong>
                      </p>
                      <p>
                        Meta histórica de faturamento:{" "}
                        <strong>{selectedEmpresa?.fatMetaMensal == null
                          ? "Sem registro"
                          : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(selectedEmpresa.fatMetaMensal)}</strong>
                      </p>
                    </div>
                  </div>
                </TabsContent>

                {/* ── ABA 2: JURÍDICO & FISCAL ───────────────────────────────────── */}
                <TabsContent value="fiscal" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <SecaoEmpresa id="juridicos" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="naturezaJuridica" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Natureza Jurídica</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || ""}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="Ltda">Ltda</SelectItem>
                              <SelectItem value="SA">S/A</SelectItem>
                              <SelectItem value="MEI">MEI</SelectItem>
                              <SelectItem value="EIRELI">EIRELI</SelectItem>
                              <SelectItem value="Associação">Associação</SelectItem>
                              <SelectItem value="Fundação">Fundação</SelectItem>
                              <SelectItem value="SLU">SLU (Soc. Limitada Unipessoal)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="regimeTributario" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Regime Tributário</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || ""}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="simples_nacional">Simples Nacional</SelectItem>
                              <SelectItem value="lucro_presumido">Lucro Presumido</SelectItem>
                              <SelectItem value="lucro_real">Lucro Real</SelectItem>
                              <SelectItem value="mei">MEI</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="cnae" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CNAE Principal</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value || ""}
                            onChange={(event) => field.onChange(formatarCnae(event.target.value))}
                            placeholder="86.30-5/01"
                            inputMode="numeric"
                            maxLength={10}
                            className="field-engraved font-mono"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="cnaeDescricao" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Descrição do CNAE</FormLabel>
                        <FormControl><Input placeholder="Atividades de atenção ambulatorial..." {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="inscricaoEstadual" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Inscrição Estadual (IE)</FormLabel>
                        <FormControl><Input placeholder="isento ou número" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="inscricaoMunicipal" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Inscrição Municipal (IM / CCM)</FormLabel>
                        <FormControl><Input placeholder="número" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nire" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">NIRE (Junta Comercial)</FormLabel>
                        <FormControl><Input placeholder="número" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="dataAbertura" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Data de Abertura</FormLabel>
                        <FormControl><Input type="date" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="capitalSocial" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Capital Social (R$)</FormLabel>
                        <FormControl><Input placeholder="1.000,00" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                  <SecaoEmpresa id="responsavel" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="responsavelLegalNome" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Nome do Sócio / Representante Legal</FormLabel>
                        <FormControl><Input placeholder="Nome Completo" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="responsavelLegalCpf" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CPF do Responsável Legal</FormLabel>
                        <FormControl><Input placeholder="000.000.000-00" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                  <SecaoEmpresa id="contador" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="contadorNome" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Nome do Contador</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="contadorCrc" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CRC do Contador</FormLabel>
                        <FormControl><Input placeholder="CRC SP-123456/O-1" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="contadorEmail" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail do Contador</FormLabel>
                        <FormControl><Input type="email" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="contadorTelefone" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Telefone do Contador</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                </TabsContent>

                {/* ── ABA 3: ENDEREÇOS ───────────────────────────────────────────── */}
                <TabsContent value="end" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <SecaoEmpresa id="endComercial" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <FormField control={form.control} name="cep" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CEP</FormLabel>
                        <FormControl><Input placeholder="00000-000" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="endereco" render={({ field }) => (
                      <FormItem className="sm:col-span-2 xl:col-span-2">
                        <FormLabel className="lbl">Logradouro</FormLabel>
                        <FormControl><Input placeholder="Rua, avenida, praça..." {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="numero" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Número</FormLabel>
                        <FormControl><Input placeholder="Número do imóvel" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="complemento" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Complemento</FormLabel>
                        <FormControl><Input placeholder="Sala 01, Andar 2…" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="bairro" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Bairro</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="cidade" render={({ field }) => (
                      <FormItem className="sm:col-span-2 xl:col-span-2">
                        <FormLabel className="lbl">Cidade</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="estado" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">UF</FormLabel>
                        <FormControl><Input maxLength={2} {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} className="field-engraved text-center font-bold" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="zona" render={({ field }) => (
                      <FormItem className="col-span-2">
                        <FormLabel className="lbl">Zona / Área</FormLabel>
                        <FormControl><Input placeholder="Automático pelo bairro (ex: Zona Leste)" {...field} className="field-engraved" /></FormControl>
                        <p className="text-[9px] text-muted-foreground/50">Vazio = servidor deriva pelo bairro/CEP</p>
                      </FormItem>
                    )} />
                  </div>

                  <SecaoEmpresa id="endFiscal" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <FormField control={form.control} name="cepFiscal" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">CEP Fiscal</FormLabel>
                        <FormControl><Input placeholder="00000-000" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="enderecoFiscal" render={({ field }) => (
                      <FormItem className="sm:col-span-2 xl:col-span-2">
                        <FormLabel className="lbl">Logradouro Fiscal</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="complementoFiscal" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Complemento Fiscal</FormLabel>
                        <FormControl><Input placeholder="Sala 03, Andar 1…" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="bairroFiscal" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Bairro Fiscal</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="cidadeFiscal" render={({ field }) => (
                      <FormItem className="sm:col-span-2 xl:col-span-2">
                        <FormLabel className="lbl">Cidade Fiscal</FormLabel>
                        <FormControl><Input {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="estadoFiscal" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">UF Fiscal</FormLabel>
                        <FormControl><Input maxLength={2} {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} className="field-engraved text-center font-bold" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="codigoIbge" render={({ field }) => (
                      <FormItem className="sm:col-span-2 xl:col-span-2">
                        <FormLabel className="lbl">Código IBGE do Município <span className="text-destructive">*NF-e</span></FormLabel>
                        <FormControl><Input placeholder="3550308 (São Paulo)" {...field} className="field-engraved font-mono" /></FormControl>
                        <p className="text-[9px] text-muted-foreground/50">7 dígitos — obrigatório para emitir NF-e</p>
                      </FormItem>
                    )} />
                  </div>
                </TabsContent>

                {/* ── ABA: REFERÊNCIAS DA PLANILHA ─────────────────────────────── */}
                <TabsContent value="referencias" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <div className="panel-3d-sub p-4 space-y-3">
                    <PlacaTitulo titulo="Referências da planilha" />
                    <p className="text-[11px] text-muted-foreground">
                      Estes valores são apenas referências da planilha de teste. Não criam vínculo jurídico,
                      hierarquia, permissão, cobrança ou código semântico oficial.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {[
                        {
                          label: "Número original na planilha",
                          value: selectedEmpresa?.referenciaPlanilha?.numeroEmpresa?.toString(),
                        },
                        {
                          label: "Empresa mãe indicada",
                          value: selectedEmpresa?.referenciaPlanilha?.empresaMae,
                        },
                        {
                          label: "Ação sugerida na planilha",
                          value: selectedEmpresa?.referenciaPlanilha?.acaoSugerida,
                        },
                        {
                          label: "Código semântico sugerido",
                          value: selectedEmpresa?.referenciaPlanilha?.codigoSemantico,
                        },
                        {
                          label: "CEP informado na planilha",
                          value: selectedEmpresa?.referenciaPlanilha?.cepInformado,
                        },
                      ].map(({ label, value }) => (
                        <div key={label} className="concave-3d min-w-0 p-3 space-y-1.5">
                          <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{label}</p>
                          <p className="text-[12px] font-semibold break-words">
                            {value?.trim() || (selectedEmpresa ? "Sem valor informado" : "Sem referência de planilha para novos cadastros")}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-amber-700 dark:text-amber-300">
                      O código oficial continua sendo gerado por unidade clínica no painel de códigos semânticos.
                    </p>
                    {selectedEmpresa?.referenciaPlanilha?.cepInformado &&
                      selectedEmpresa.referenciaPlanilha.cepInformado.replace(/\D/g, "").length !== 8 && (
                        <p className="text-[10px] text-destructive">
                          O CEP de origem está incompleto; o endereço válido já cadastrado foi preservado.
                        </p>
                      )}
                  </div>
                </TabsContent>

                {/* ── ABA 4: NF-e & CERTIFICADO ─────────────────────────────────── */}
                <TabsContent value="nfe" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <SecaoEmpresa id="nfe" />
                  <div className="concave-3d p-3 text-[10px] text-muted-foreground mb-2">
                    Estes dados são puxados automaticamente pelo emissor de NF-e e pelo ZapSign na geração de contratos. Mantenha corretos.
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="nfeAmbiente" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Ambiente NF-e</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || "homologacao"}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="homologacao">Homologação (teste)</SelectItem>
                              <SelectItem value="producao">Produção (real)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="optanteSimples" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 pt-5">
                        <FormControl>
                          <input type="checkbox" checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} className="w-4 h-4 accent-primary" />
                        </FormControl>
                        <FormLabel className="lbl !mt-0">Optante pelo Simples Nacional</FormLabel>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeSerie" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Série NF</FormLabel>
                        <FormControl><Input placeholder="1" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeProximoNumero" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Próximo Número NF</FormLabel>
                        <FormControl><Input type="number" placeholder="1" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeCodigoServico" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Código do Serviço (LC 116/2003)</FormLabel>
                        <FormControl><Input placeholder="8.01" {...field} className="field-engraved font-mono" /></FormControl>
                        <p className="text-[9px] text-muted-foreground/50">Ex: 8.01 = Medicina / Saúde</p>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeAliquotaIss" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Alíquota ISS (%)</FormLabel>
                        <FormControl><Input placeholder="2,00" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeCodigoIss" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Código ISS Municipal</FormLabel>
                        <FormControl><Input {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="nfeDiscriminacaoPadrao" render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel className="lbl">Discriminação Padrão da Nota</FormLabel>
                        <FormControl><Textarea placeholder="Prestação de serviços médicos especializados em medicina integrativa e protocolos injetáveis..." {...field} className="field-engraved min-h-[60px] resize-none" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                </TabsContent>

                {/* ── ABA: CERTIFICADO DIGITAL (e-CNPJ da empresa) ─────────────── */}
                <TabsContent value="certificado" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">
                  <SecaoEmpresa id="certificado" />
                  {editingId ? (
                    <div className="space-y-4">
                      <p className="m-0 text-[11px] font-extrabold uppercase tracking-widest">Certificado digital — pessoa jurídica (e-CNPJ da empresa)</p>
                      <CertificadoEmpresaCampo empresaId={editingId} alvo="ecnpj" onSalvo={(c) => {
                        form.setValue("certTipo", "a1"); form.setValue("certValidade", c.validade);
                        form.setValue("certStatus", c.situacao === "valido" ? "valido" : "vencido");
                      }} />
                      <p className="m-0 text-[11px] font-extrabold uppercase tracking-widest">Certificado digital — pessoa física (e-CPF do sócio proprietário)</p>
                      <CertificadoEmpresaCampo empresaId={editingId} alvo="ecpf-responsavel" />
                      <p className="m-0 text-[11px] font-extrabold uppercase tracking-widest">Certificado digital — responsável técnico (e-CPF do médico, importado do cadastro dele)</p>
                      <CertificadoEmpresaCampo empresaId={editingId} alvo="ecpf-tecnico" />
                      <p className="m-0 text-[10px] text-muted-foreground">Os três são os mesmos da aba Responsável empresarial: cada certificado fica guardado uma vez só e aparece nos dois lugares.</p>
                    </div>
                  ) : (
                    <p className="concave-3d p-3 text-xs">Salve a empresa primeiro e depois abra sua edição para enviar o certificado digital.</p>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="certTipo" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Tipo de Certificado</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || "a1"}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="a1">A1 (arquivo .pfx — upload aqui)</SelectItem>
                              <SelectItem value="a3">A3 (token físico / HSM externo)</SelectItem>
                              <SelectItem value="a3_externo">A3 via provedor externo</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="certStatus" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Status do Certificado</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || "ausente"}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="ausente">Ausente (não configurado)</SelectItem>
                              <SelectItem value="valido">Válido</SelectItem>
                              <SelectItem value="vencido">Vencido</SelectItem>
                              <SelectItem value="a3_externo">A3 externo (sem upload)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="certValidade" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Validade do Certificado</FormLabel>
                        <FormControl><Input type="date" {...field} className="field-engraved" /></FormControl>
                        <p className="text-[9px] text-muted-foreground/50">Alerta automático 30 dias antes do vencimento</p>
                      </FormItem>
                    )} />
                  </div>
                </TabsContent>

                {/* ── ABA 5: INTEGRAÇÕES ─────────────────────────────────────────── */}
                <TabsContent value="integ" className="flex-1 overflow-y-auto px-6 py-4 space-y-4 mt-0">

                  <SecaoEmpresa id="zapsign" />
                  <div className="concave-3d p-3 text-[10px] text-muted-foreground">
                    Cada empresa precisa de sua própria conta ZapSign. O sistema usa o token desta empresa para assinar contratos e documentos independentemente.
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="zapsignEmail" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail da Conta ZapSign</FormLabel>
                        <FormControl><Input type="email" placeholder="clinica@zapsign.com.br" {...field} className="field-engraved" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="zapsignToken" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">API Token ZapSign</FormLabel>
                        <FormControl><Input type="password" placeholder="••••••••••••••••" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                  </div>

                  <div className="concave-3d p-3 text-[10px] text-muted-foreground" data-testid="integ-aviso-comunicacao">
                    O WhatsApp (Meta e API), o Telegram, o Instagram e o Twilio agora ficam na aba <strong>Comunicação</strong>, no cartão de cada canal. Os mesmos campos, no mesmo formulário: nada foi apagado.
                  </div>

                  <SecaoEmpresa id="zoho" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="zohoEmail" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">E-mail Zoho Criado</FormLabel>
                        <FormControl><Input type="email" placeholder="clinica@padcon.com.br" {...field} className="field-engraved" /></FormControl>
                        <p className="text-[9px] text-muted-foreground/50">Sugerido automaticamente ao criar a empresa</p>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="zohoStatus" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Status Zoho</FormLabel>
                        <div className="concave-3d p-1">
                          <Select onValueChange={field.onChange} value={field.value || "sugerido"}>
                            <FormControl><SelectTrigger className="border-none bg-transparent shadow-none focus:ring-0 text-[11px]"><SelectValue /></SelectTrigger></FormControl>
                            <SelectContent>
                              <SelectItem value="sugerido">Sugerido (aguardando compra da licença)</SelectItem>
                              <SelectItem value="criado">Criado (licença comprada)</SelectItem>
                              <SelectItem value="ativo">Ativo (configurado e funcionando)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </FormItem>
                    )} />
                  </div>

                  <SecaoEmpresa id="google" />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="googleCalendarId" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">ID Agenda Google Calendar</FormLabel>
                        <FormControl><Input placeholder="...@group.calendar.google.com" {...field} className="field-engraved font-mono text-[10px]" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="googleDriveFolderId" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">ID Pasta Raiz Google Drive</FormLabel>
                        <FormControl><Input placeholder="ID da pasta desta empresa no Drive" {...field} className="field-engraved font-mono text-[10px]" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                </TabsContent>

                {/* ── ABA: COMUNICAÇÃO (canais oficiais da empresa; credenciais técnicas vieram da aba Integrações) ── */}
                <TabsContent value="comunicacao" className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para cadastrar os canais de comunicação.</p>
                  ) : (
                    <ComunicacaoEmpresaAba key={editingId} empresaId={editingId} credenciais={{
                      whatsapp_meta: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="waNumero" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Número WhatsApp (+55...)</FormLabel>
                        <FormControl><Input placeholder="+5511999999999" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="waPhoneNumberId" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Phone Number ID (Meta)</FormLabel>
                        <FormControl><Input {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="waBusinessAccountId" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">WABA ID (WhatsApp Business Account)</FormLabel>
                        <FormControl><Input {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="waToken" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Token de Acesso WA</FormLabel>
                        <FormControl><Input type="password" placeholder="••••••••••••••••" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                      ),
                      telegram: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="telegramBotUsername" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Username do Bot (@)</FormLabel>
                        <FormControl><Input placeholder="@PaxterClinicaBot" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="telegramChatId" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Chat ID</FormLabel>
                        <FormControl><Input {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="telegramBotToken" render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel className="lbl">Bot Token</FormLabel>
                        <FormControl><Input type="password" placeholder="••••••••••••••••" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                      ),
                      telefone_voz: (
                        <>
                          <p className="m-0 text-[10px] text-muted-foreground">Conta Twilio da empresa (SMS, WhatsApp de teste e, no futuro, ligações).</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="twilioAccountSid" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Twilio Account SID</FormLabel>
                        <FormControl><Input placeholder="ACxxxxxxxx" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="twilioNumero" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="lbl">Número Sender Twilio</FormLabel>
                        <FormControl><Input placeholder="+14155238886" {...field} className="field-engraved font-mono" /></FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="twilioAuthToken" render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel className="lbl">Twilio Auth Token</FormLabel>
                        <FormControl><Input type="password" placeholder="••••••••••••••••" {...field} className="field-engraved font-mono text-[11px]" /></FormControl>
                      </FormItem>
                    )} />
                  </div>
                        </>
                      ),
                    }} />
                  )}
                </TabsContent>

                {/* ── ABA 6: CONTRATOS ──────────────────────────────────────────── */}
                <TabsContent value="contratos" className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                  <ContratosList empresaId={selectedEmpresa?.id ?? 0} />
                </TabsContent>

                {/* ── ABA: LOCAIS DE ATENDIMENTO (locais da empresa; saiu da frente do card) ── */}
                <TabsContent value="locais-atendimento" className="flex-1 overflow-y-auto px-6 py-4 space-y-3 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para ver as agendas.</p>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Agendas desta empresa. Cadastrar uma agenda não cria outra empresa. Profissionais que atendem em outro endereço usando o CNPJ desta empresa ficam na aba Local externo.
                      </p>
                      <LocaisDaEmpresa empresaId={editingId} />
                    </>
                  )}
                </TabsContent>

                {/* ── ABA: LOCAIS EXTERNOS (cadastro interno, mesmos campos da empresa) ── */}
                <TabsContent value="locais-externos" className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 py-4 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para cadastrar locais externos.</p>
                  ) : (
                    <LocaisExternosAba key={editingId} empresaId={editingId} />
                  )}
                </TabsContent>

                <TabsContent value="vitrine-pax-member" className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para montar a vitrine PAX Member.</p>
                  ) : (
                    <VitrinePaxMemberAba key={editingId} empresaId={editingId} />
                  )}
                </TabsContent>

                <TabsContent value="equipe" className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                  {!editingId ? (
                    <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para ver a equipe.</p>
                  ) : (
                    <EquipeEmpresaAba key={editingId} empresaId={editingId} />
                  )}
                </TabsContent>

                {/* ── ABAS: RESPONSÁVEIS (empresarial = dono; médico = responsável técnico) ── */}
                {(["resp-empresarial", "resp-medico"] as const).map((v) => (
                  <TabsContent key={v} value={v} className="flex-1 overflow-y-auto px-6 py-4 mt-0">
                    {!editingId ? (
                      <p className="concave-3d p-4 text-xs">Salve a empresa primeiro e depois abra sua edição para definir os responsáveis.</p>
                    ) : (
                      <ResponsavelEmpresaAba key={`${editingId}-${v}`} empresaId={editingId} funcao={v === "resp-medico" ? "medico" : "empresarial"} />
                    )}
                  </TabsContent>
                ))}

              </Tabs>

              {/* Rodapé fixo com botões */}
              <div className="flex justify-end gap-2 px-6 py-3 border-t border-border/40 shrink-0" data-testid="empresa-dialogo-rodape">
                {activeFormTab === "locais-externos" || activeFormTab === "locais-atendimento" || activeFormTab === "vitrine-pax-member" || activeFormTab === "resp-empresarial" || activeFormTab === "resp-medico" ? (
                  // Estas abas não usam o salvar da empresa (externos têm botão próprio); aqui só fecha a janela.
                  <Button type="button" className="btn-3d-soft" onClick={() => handleFormOpen(false)}>FECHAR</Button>
                ) : (
                  <>
                    <Button type="button" className="btn-3d-soft" onClick={() => handleFormOpen(false)}>CANCELAR</Button>
                    <Button type="submit" className="btn-3d px-6" disabled={saveMutation.isPending}>
                      {saveMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                      SALVAR EMPRESA
                    </Button>
                  </>
                )}
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
