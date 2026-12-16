// Catálogo único do cofre: ÁREA -> NATUREZA (exame, laudo, documento) -> TIPO.
// O servidor valida contra esta lista; a tela só a lê (GET /client-portal/cofre/catalogo).
import type { Perfil } from "./rigor";

export type Natureza = "exame" | "laudo" | "documento";
export const NATUREZAS: Natureza[] = ["exame", "laudo", "documento"];
export const ROTULO_NATUREZA: Record<Natureza, string> = { exame: "EXAME", laudo: "LAUDO", documento: "DOCUMENTO" };

export interface TipoCofre { id: string; rotulo: string; natureza: Natureza; pasta: string }
export interface AreaCofre { id: string; rotulo: string; perfil: Perfil; bloqueada: boolean; motivo?: string; tipos: TipoCofre[] }

const t = (id: string, rotulo: string, natureza: Natureza, pasta: string): TipoCofre => ({ id, rotulo, natureza, pasta });
const docs = (): TipoCofre[] => [
  t("prescricao", "Prescrição", "documento", "RECEITAS"),
  t("atestado", "Atestado", "documento", "ATESTADOS"),
  t("pedido", "Pedido de exame ou encaminhamento", "documento", "PROTOCOLOS"),
  t("comprovante_pagamento", "Comprovante de pagamento", "documento", "FINANCEIRO"),
  t("outro_documento", "Outro documento", "documento", "CONTRATOS"),
];
const area = (id: string, rotulo: string, exames: Array<[string, string]>, perfil: Perfil = "medico"): AreaCofre => ({
  id, rotulo, perfil, bloqueada: false,
  tipos: [...exames.map(([i, r]) => t(i, r, "exame", "EXAMES")), t(`laudo_${id}`, `Laudo de ${rotulo.toLowerCase()}`, "laudo", "LAUDOS"), ...docs()],
});

const medicina: AreaCofre = {
  id: "medicina", rotulo: "Medicina", perfil: "medico", bloqueada: false,
  tipos: [
    t("exame_sangue", "Exame de sangue", "exame", "EXAMES"), t("ultrassom", "Ultrassom", "exame", "EXAMES"),
    t("tomografia", "Tomografia", "exame", "EXAMES"), t("ressonancia", "Ressonância", "exame", "EXAMES"),
    t("densitometria", "Densitometria", "exame", "EXAMES"), t("outro", "Outro exame", "exame", "EXAMES"),
    t("laudo", "Laudo médico", "laudo", "LAUDOS"),
    t("receita", "Receita", "documento", "RECEITAS"), t("atestado", "Atestado", "documento", "ATESTADOS"),
    t("pedido", "Pedido médico", "documento", "PROTOCOLOS"), t("comprovante_pagamento", "Comprovante de pagamento", "documento", "FINANCEIRO"),
    t("foto", "Foto ou imagem", "documento", "IMAGENS"), t("outro_documento", "Outro documento", "documento", "CONTRATOS"),
  ],
};
const odontologia: AreaCofre = {
  id: "odontologia", rotulo: "Odontologia", perfil: "odontologico", bloqueada: false,
  tipos: [
    t("radiografia", "Radiografia", "exame", "EXAMES"), t("tomografia_cbct", "Tomografia odontológica", "exame", "EXAMES"),
    t("escaneamento_3d", "Escaneamento 3D (STL)", "exame", "EXAMES"), t("fotografia_clinica", "Fotografia clínica", "exame", "EXAMES"),
    t("laudo_odontologia", "Laudo odontológico", "laudo", "LAUDOS"),
    t("prescricao_odontologica", "Prescrição odontológica", "documento", "RECEITAS"),
    t("atestado_odontologico", "Atestado odontológico", "documento", "ATESTADOS"),
    t("pedido_odontologico", "Pedido de exame odontológico", "documento", "PROTOCOLOS"),
    t("comprovante_pagamento", "Comprovante de pagamento", "documento", "FINANCEIRO"),
    t("outro_documento", "Outro documento", "documento", "CONTRATOS"),
  ],
};

export const AREAS: AreaCofre[] = [
  medicina,
  odontologia,
  area("nutricao", "Nutrição", [["bioimpedancia", "Bioimpedância"], ["avaliacao_antropometrica", "Avaliação antropométrica"]]),
  area("educacao-fisica", "Educação física", [["avaliacao_fisica", "Avaliação física"], ["bioimpedancia", "Bioimpedância"]]),
  area("fisioterapia", "Fisioterapia", [["avaliacao_funcional", "Avaliação funcional"], ["exame_imagem", "Exame de imagem"]]),
  area("biomedicina-estetica", "Biomedicina estética", [["analise_pele", "Análise de pele"], ["exame_laboratorial", "Exame laboratorial"]]),
  { ...area("psicologia", "Psicologia", [["avaliacao_psicologica", "Avaliação psicológica"]]), bloqueada: true, motivo: "Psicologia exige sigilo absoluto, que ainda não está construído. Envio desligado." },
  area("fonoaudiologia", "Fonoaudiologia", [["audiometria", "Audiometria"], ["avaliacao_fono", "Avaliação fonoaudiológica"]]),
  area("enfermagem", "Enfermagem", [["avaliacao_enfermagem", "Avaliação de enfermagem"]]),
  area("farmacia", "Farmácia", [["exame_farmaceutico", "Avaliação farmacêutica"]]),
  area("terapia-ocupacional", "Terapia ocupacional", [["avaliacao_to", "Avaliação de terapia ocupacional"]]),
  area("terapias-integrativas", "Terapias integrativas", [["avaliacao_integrativa", "Avaliação integrativa"]]),
  area("protetico", "Protético", [["escaneamento_protetico", "Escaneamento ou molde"]], "odontologico"),
];

export const areaDe = (id: unknown): AreaCofre | null => AREAS.find((a) => a.id === id) ?? null;
export const tipoDe = (a: AreaCofre, id: unknown): TipoCofre | null => a.tipos.find((x) => x.id === id) ?? null;

export type Escolha = { area: AreaCofre; tipo: TipoCofre } | { erro: string; status: number };
/** Valida o trio ÁREA, NATUREZA, TIPO. A natureza do tipo precisa bater com a escolhida (exame nunca vira documento por engano). */
export function validarEscolha(areaId: unknown, natureza: unknown, tipoId: unknown): Escolha {
  const a = areaDe(areaId);
  if (!a) return { erro: "Área inválida.", status: 400 };
  if (a.bloqueada) return { erro: a.motivo ?? "Área indisponível.", status: 423 };
  if (!NATUREZAS.includes(natureza as Natureza)) return { erro: "Natureza inválida: escolha exame, laudo ou documento.", status: 400 };
  const tp = tipoDe(a, tipoId);
  if (!tp) return { erro: "Tipo inválido para esta área.", status: 400 };
  if (tp.natureza !== natureza) return { erro: "O tipo escolhido não pertence a esta natureza.", status: 400 };
  return { area: a, tipo: tp };
}
