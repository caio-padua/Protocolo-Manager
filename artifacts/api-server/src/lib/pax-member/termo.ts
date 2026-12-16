/**
 * PAX MEMBER — termo versionado de adesão gratuita (MINUTA PARA TESTE EM DEV).
 * Renderizado com campos dinâmicos. Termo real só é "emissível" quando nenhuma identificação estiver pendente.
 */
import { createHash } from "node:crypto";
import { MARCAS, GRUPOS, MARCADOR_SEM_CNPJ } from "./catalogo";
import { CLAUSULAS_V4 } from "./termo-v4";

export const TERMO_VERSAO_ANTERIOR = "PAXMEMBER-TERMO-0.1-DEV";
export const TERMO_VERSAO_V11 = "PAXMEMBER-TERMO-1.1-DEV";
export const TERMO_VERSAO = "PAXMEMBER-TERMO-4.0";
export const TERMO_TITULO = "TERMO ÚNICO DE ADESÃO GRATUITA AO PAX MEMBER, CADASTRO ÚNICO E PRIVACIDADE";

export const CLAUSULAS_V01: string[] = [
  "1. O PAX Member é um programa de identidade cadastral e benefícios que permite o reconhecimento por uma identidade única, a solicitação de vínculos com prestadores e a consulta a condições diferenciadas. A adesão pela clínica de origem é gratuita e facultativa, sem mensalidade, obrigação de compra, dívida, investimento, doação ou contratação automática. Cada serviço eventualmente escolhido terá condições e preços apresentados antes da contratação.",
  "2. Ao aderir, autorizo o tratamento dos dados cadastrais necessários (nome, CPF, nascimento, contatos) para identificação, autenticação, prevenção de fraude, gestão de escolhas, conta e benefícios solicitados. Posso atualizá-los mediante verificação.",
  "3. Empresas participantes podem solicitar vínculo cadastral por finalidade especificada. Somente após minha confirmação específica, os dados necessários poderão ser disponibilizados à entidade identificada. Cada vínculo é independente. A listagem anexa de marcas é informativa, não autorização genérica ou contratação automática. Entidades não identificadas juridicamente não receberão dados pessoais como controladoras autônomas.",
  "4. Adesão não libera prontuários, exames, prescrições, documentos médicos, diagnósticos ou históricos a lojas ou investidores. Autorizações clínicas específicas para assistência permanecem separadas no PAXCARE. Dados de saúde não serão usados como base de publicidade, captação ou perfil comercial entre controladores.",
  "5. Benefícios são opcionais; consentimento para comunicações promocionais é separado e revogável, escolhendo destinatários e canais. Avisos de serviço e segurança não são publicidade. A oferta não substitui avaliação ou prescrição profissional quando exigida.",
  "6. Decisões podem ser registradas via PAXCARE, e-mail, WhatsApp, Telegram ou presencial mediante verificação e manifestação expressa. Registra-se texto, versão, data, canal e evidência. A assinatura eletrônica posterior pela ZapSign formaliza as escolhas consignadas e fornece evidência complementar; não cria retroativamente opção não manifestada. A via estará disponível ao titular.",
  "7. Posso acessar/corrigir dados e exercer os direitos da LGPD, revogar adesão e autorizações sem custo pelo PAXCARE ou contato informado. Atos lícitos anteriores e retenção legal são preservados. Atendimento não é condicionado à adesão ou ofertas. Dados mantidos pelo período necessário com medidas de segurança.",
  "8. Mudanças materiais de finalidade/destinatário e futura separação do Member serão informadas, com identificação do novo controlador e atualização de escolhas quando necessária, permitindo ao titular decidir se continua.",
];
export const CLAUSULA_RECONHECIMENTO =
  "9. Ao confirmar a opção de reconhecimento neste termo, autorizo que o PAX Member confirme minha condição de membro e a elegibilidade a benefícios perante qualquer unidade PAX participante e juridicamente identificada quando eu solicitar atendimento ou utilização de benefício, informar meu CPF e comprovar minha identidade, pelos canais disponibilizados. O reconhecimento se limita à condição de membro, identificador necessário e benefícios próprios da unidade; não informa origem clínica, outras relações ou dados de saúde.";
/** v1.1 = v0.1 integral + cláusula 9 (reconhecimento transversal). Preservada, não vigente. */
export const CLAUSULAS_V11: string[] = [...CLAUSULAS_V01, CLAUSULA_RECONHECIMENTO];
/** v4.0 = termo único vigente (substitui v1.1; ver termo-v4.ts). */
export const CLAUSULAS: string[] = CLAUSULAS_V4;
export const hashVersao = (versao: string, clausulas: string[]): string => createHash("sha256").update(versao + clausulas.join("|")).digest("hex");
export const VERSOES_TERMO = [
  { versao: TERMO_VERSAO_ANTERIOR, clausulas: CLAUSULAS_V01, vigente: false },
  { versao: TERMO_VERSAO_V11, clausulas: CLAUSULAS_V11, vigente: false },
  { versao: TERMO_VERSAO, clausulas: CLAUSULAS, vigente: true },
];
export const DECLARACAO = "Declaro que li, compreendi e que as escolhas acima refletem a minha manifestação. Posso recusar ou revogar a qualquer momento, sem prejuízo do meu atendimento. O objetivo do grupo PAX é sempre proporcionar bem-estar, qualidade de vida e facilidade.";
export const BASES = "Bases: LGPD arts. 6–9, 11, 18, 37, 46; MP 2.200-2 art. 10; CDC. Termo único versão 4.0.";

export type EmpresaTermo = {
  id: number; razaoSocial: string | null; nome: string; cnpj: string | null;
  endereco: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null;
  contatoPrivacidade: string | null;
};
export type DadosTermo = {
  instituicao: EmpresaTermo; empresasAnexo: EmpresaTermo[];
  titularNome: string; cpfMascarado: string; paxId: string | null;
  representante?: string | null; dataIso: string;
  operadorTecnologico: { razaoSocial: string; cnpj: string | null };
  decisoes?: Array<{ rotulo: string; decisao: "SIM" | "NAO" | "NAO_SOLICITADO" | null }>;
  canalAceite?: string | null; dataAceiteIso?: string | null; aceiteId?: number | string | null;
};

const sede = (e: EmpresaTermo) => [[e.endereco, e.numero].filter(Boolean).join(", ").replace(/, (\d+), \1$/, ", $1"), e.complemento, e.bairro, [e.cidade, e.estado].filter(Boolean).join("/"), e.cep ? `CEP ${e.cep}` : null].filter(Boolean).join(" — ");
export const cnpjValido = (c: string | null): boolean => {
  const d = (c ?? "").replace(/\D/g, ""); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(d[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
};

export function pendenciasDoTermo(d: DadosTermo): string[] {
  const p: string[] = [];
  const e = d.instituicao;
  if (!e.razaoSocial) p.push("Instituição sem razão social cadastrada.");
  if (!cnpjValido(e.cnpj)) p.push("Instituição sem CNPJ válido.");
  if (!e.endereco || !e.cidade || !e.cep) p.push("Instituição sem sede completa.");
  if (!e.contatoPrivacidade) p.push("Instituição sem contato de privacidade.");
  if (!cnpjValido(d.operadorTecnologico.cnpj)) p.push("Operador tecnológico (PADCOM) sem CNPJ válido cadastrado.");
  for (const x of d.empresasAnexo) if (!cnpjValido(x.cnpj)) p.push(`Empresa ${x.nome} sem CNPJ válido no anexo.`);
  return p;
}

export function anexoMarcas(empresas: EmpresaTermo[]): Array<{ grupo: string; itens: Array<{ nome: string; cnpj: string; situacao: string; nota?: string }> }> {
  const inst = { grupo: "Empresas participantes do programa (com CNPJ cadastrado)", itens: empresas.map((e) => ({ nome: `${e.razaoSocial ?? e.nome}${e.complemento ? ` (${e.complemento})` : ""}`, cnpj: e.cnpj ?? MARCADOR_SEM_CNPJ, situacao: "participante" })) };
  return [inst, ...GRUPOS.map((g) => ({ grupo: g.rotulo, itens: MARCAS.filter((m) => m.grupo === g.id).map((m) => ({ nome: m.nome, cnpj: m.cnpj, situacao: m.situacao, nota: m.nota })) }))];
}

export function renderizarTermo(d: DadosTermo) {
  const e = d.instituicao;
  const identificacao = [
    ["Instituição responsável pela adesão", `${e.razaoSocial ?? "(pendente)"} — CNPJ ${e.cnpj ?? "(pendente)"}`],
    ["Sede", sede(e) || "(pendente)"],
    ["Contato de privacidade", e.contatoPrivacidade ?? "(pendente)"],
    ["Operador tecnológico", `${d.operadorTecnologico.razaoSocial} — CNPJ ${d.operadorTecnologico.cnpj ?? "(pendente)"}`],
    ["Titular", d.titularNome], ["CPF", d.cpfMascarado], ["PAX ID", d.paxId ?? "gerado na adesão"],
    ["Versão do termo", TERMO_VERSAO], ["Data", d.dataIso.slice(0, 10).split("-").reverse().join("/")],
    ["Representante", d.representante ?? "não se aplica"],
  ] as Array<[string, string]>;
  const quadro = (d.decisoes ?? []).map((x) => ({ rotulo: x.rotulo, decisao: x.decisao }));
  const anexo = anexoMarcas([e, ...d.empresasAnexo.filter((x) => x.id !== e.id)]);
  const rodape: Array<[string, string]> = [
    ["Signatário", d.titularNome], ["Representante", d.representante ?? "não se aplica"],
    ["Responsável institucional", e.razaoSocial ?? "(pendente)"],
    ["ID/canal/data do aceite inicial", d.aceiteId ? `${d.aceiteId} / ${d.canalAceite ?? "?"} / ${d.dataAceiteIso ?? "?"}` : "ainda não houve aceite"],
  ];
  const texto = [TERMO_TITULO, ...identificacao.map(([k, v]) => `${k}: ${v}`), ...CLAUSULAS, DECLARACAO, BASES].join("\n");
  const pendencias = pendenciasDoTermo(d);
  return { versao: TERMO_VERSAO, titulo: TERMO_TITULO, identificacao, clausulas: CLAUSULAS, quadro, declaracao: DECLARACAO, rodape, anexo, bases: BASES,
    texto, hash: createHash("sha256").update(texto).digest("hex"), pendencias, emissivel: pendencias.length === 0 };
}
