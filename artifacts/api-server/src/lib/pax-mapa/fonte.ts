/**
 * MAPA PAX — fonte canônica versionada do organograma estratégico (PM-MED-02).
 * Regra: mudou o desenho, sobe a versão e anota em `historico`. A tela só LÊ daqui (via API restrita ao titular).
 * Esta fonte descreve intenção e estado; NÃO ativa dinheiro, cobrança ou integração alguma.
 * Exportação para JSON: scripts/pm-med-02-exportar-mapa.mjs (docs/arquitetura/pax-mapa.v1.json).
 */
export type StatusMapa = "existente" | "em_teste" | "planejado";
export interface NoMapa { id: string; pai: string | null; nome: string; papel: string; status: StatusMapa; detalhes: string[]; proximosPassos: string[] }
export interface MapaPax { versao: string; atualizadoEm: string; titulo: string; legenda: { status: StatusMapa; rotulo: string; descricao: string }[]; nos: NoMapa[]; regrasGlobais: string[]; monetizacao: { titulo: string; itens: string[]; piloto: string }; proximaPrioridade: { titulo: string; itens: string[] }; historico: { versao: string; data: string; nota: string }[] }

const n = (id: string, pai: string | null, nome: string, papel: string, status: StatusMapa, detalhes: string[], proximosPassos: string[] = []): NoMapa => ({ id, pai, nome, papel, status, detalhes, proximosPassos });

export const MAPA_PAX: MapaPax = {
  versao: "1.0.0",
  atualizadoEm: "2026-12-24",
  titulo: "Mapa PAX",
  legenda: [
    { status: "existente", rotulo: "Existente", descricao: "Funciona no sistema de desenvolvimento e já foi usado." },
    { status: "em_teste", rotulo: "Em teste", descricao: "Construído e testado só em DEV privado; não está publicado." },
    { status: "planejado", rotulo: "Planejado", descricao: "Apenas desenhado e documentado. Nada ativo, nenhum dinheiro movimentado." },
  ],
  nos: [
    n("padcom", null, "PADCOM", "Holding. Governa o ecossistema e as marcas.", "existente", ["Define regras comuns e é dona das marcas PAX."]),
    n("member", "padcom", "PAX Member", "Identidade única e consentimentos.", "em_teste",
      ["Uma pessoa, uma identidade. CPF não é chave pública.", "Cadastro progressivo: pede só o que falta.", "Cada compartilhamento é uma escolha por campo, com finalidade, destinatário, prazo e recibo, e pode ser revogado.", "Revogar ou reativar nunca restaura exames ou medidas."],
      ["Fechar a revisão da Área do Cliente real em DEV.", "Verificação real de contato (hoje inexistente, declarada como pendente)."]),
    n("care", "member", "PAX Care", "Experiência do cliente, cofre, exames e assinaturas.", "em_teste",
      ["Cofre separado do Member: exames e documentos têm autorização própria.", "Assinaturas valem por documento e o sistema não guarda chave privada.", "Recebe do Member só dados mínimos pelo contrato care.v1."],
      ["Manter o cofre isolado de Finance e Invest."]),
    n("med", "care", "PAX Med", "Sistema clínico. Piloto de medidas autorizadas por campo.", "em_teste", ["Lê peso, altura e cintura somente com autorização ativa e válida."], ["Ampliar o piloto depois da avaliação do Dr. Caio."]),
    n("odonto", "care", "PAX Odonto", "Odontologia e fluxo protético.", "em_teste", ["Protótipo isolado em DEV."], ["Próxima prioridade depois desta rodada (ver rodapé)."]),
    n("home", "care", "PAX Home", "Assistência domiciliar.", "planejado", ["Prontuário e fluxo assistencial separados."]),
    n("dentalworks", "care", "DentalWorks", "Laboratório e produção protética.", "planejado", ["Recebe trabalhos do PAX Odonto."]),
    n("pharma", "care", "PAX Pharma", "Farmácia.", "planejado", ["Receita exigida quando couber."]),
    n("impacto", "care", "PAX Impacto", "Iniciativa social.", "planejado", ["Prevista; ainda sem CNPJ."]),
    n("talents", "member", "PAX Talents", "Programa de talentos. Piloto planejado.", "planejado", ["Piloto: R$ 480,00. Guardar R$ 50,00 e deixar R$ 430,00 livres.", "Não ativo."], ["Definir regras antes de qualquer ativação."]),
    n("finance", "member", "PAX Finance", "Dinheiro do cliente. Separado do Care.", "planejado",
      ["Care > Dinheiro: Finance cuida de entradas e créditos de serviços, mantidos separados de dinheiro.", "Pix e contas verificadas só ao receber.", "Asaas split comercial calculado sobre o valor líquido.", "Repasse, estorno e conciliação.", "Reserva pessoal opcional e pausável: R$ 100,00 = R$ 90,00 livres + R$ 10,00 guardados.", "Open Finance: futuro.", "Contrato finance.v1 existe, mas o destino está bloqueado por padrão."],
      ["Nenhuma ativação nesta rodada."]),
    n("invest", "member", "PAX Invest", "Educação e acesso a serviços regulados.", "planejado",
      ["Contrato invest.v1 existe, mas o destino está bloqueado por padrão.", "Sem dado clínico para oferta."], ["Nenhuma ativação nesta rodada."]),
    n("academy", "invest", "Invest Academy", "Educação em linguagem simples.", "planejado", ["CDI, CDB, Selic, prazos, custos e riscos explicados em texto, áudio e vídeo."]),
    n("connect", "invest", "Invest Connect", "Parceiros regulados.", "planejado", ["Exige consentimento separado, específico e revogável."]),
    n("capital", "invest", "Invest Capital", "Captação do grupo.", "planejado", ["Independente do dinheiro do cliente."]),
  ],
  regrasGlobais: [
    "Sem CPF como chave pública entre sistemas.",
    "Sem dados médicos, financeiros ou bancários dentro do Member.",
    "Nenhum perfil é compartilhado automaticamente.",
    "Toda escolha de compartilhar tem finalidade e pode ser revogada.",
    "Sem dados clínicos para fazer oferta.",
  ],
  monetizacao: { titulo: "Como o ecossistema se sustenta (planejado)", itens: ["Licenças", "Formação", "Serviços"], piloto: "Piloto Talents: R$ 480,00 recebidos; R$ 50,00 guardados; R$ 430,00 livres." },
  proximaPrioridade: { titulo: "Próxima prioridade após esta rodada: voltar ao PAX Odonto", itens: ["Leitura de gengiva e cervical", "Papila 11/21", "3 IAs", "4 STL + 4 GLB", "DentalWorks"] },
  historico: [{ versao: "1.0.0", data: "2026-12-24", nota: "Primeira versão da fonte canônica (PM-MED-02)." }],
};

/** Verificação de integridade usada pelos testes e pelo script de exportação. */
export function validarMapa(m: MapaPax): string[] {
  const erros: string[] = []; const ids = new Set<string>();
  for (const no of m.nos) { if (ids.has(no.id)) erros.push(`id repetido: ${no.id}`); ids.add(no.id); }
  const raizes = m.nos.filter((x) => x.pai === null); if (raizes.length !== 1) erros.push("deve haver exatamente 1 raiz");
  for (const no of m.nos) {
    if (no.pai !== null && !ids.has(no.pai)) erros.push(`pai inexistente: ${no.id}`);
    if (!m.legenda.some((l) => l.status === no.status)) erros.push(`status sem legenda: ${no.id}`);
    let p: string | null = no.pai; const vistos = new Set([no.id]);
    while (p) { if (vistos.has(p)) { erros.push(`ciclo em ${no.id}`); break; } vistos.add(p); p = m.nos.find((x) => x.id === p)?.pai ?? null; }
  }
  if (!/^\d+\.\d+\.\d+$/.test(m.versao)) erros.push("versão inválida");
  if (!m.historico.some((h) => h.versao === m.versao)) erros.push("versão sem histórico");
  return erros;
}
