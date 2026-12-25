import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OdontoReguaSegundoAndar from "./OdontoReguaSegundoAndar";
import { OdontoIndisponivel } from "./OdontoIndisponivel";
import { ABAS } from "../CockpitTabs";
import {
  ODONTO_GRUPOS, ODONTO_IMAGENS, ODONTO_SUBS, selecaoValidaParaCategoria, subsDoGrupo, gruposDaRegua,
} from "./odontoMapa";
import { CategoriaContextoProvider, ehCategoriaOdontologia, useCategoriaContexto, ehContextoHof } from "@/lib/categoria-contexto";

describe("segundo andar odontológico", () => {
  it("tem exatamente três botões e os submenus pedidos, na ordem", () => {
    expect(ODONTO_GRUPOS.map((g) => g.rotulo)).toEqual(["Avaliação Odontológica", "Odontograma 3D", "Plano de Tratamento"]);
    expect(subsDoGrupo("avaliacao").map((s) => s.rotulo)).toEqual(
      ["Anamnese Odontológica", "Exame Clínico", "Periodontia e Sondagem", "Medidas da Coroa"]);
    expect(subsDoGrupo("odontograma").map((s) => s.rotulo)).toEqual(
      ["Painéis", "Arquivos", "Estúdio de Lentes", "Marcação dos Dentes", "Estudos com 3 IAs (por data)", "Pintura da Arcada (IA de imagem)"]);
    expect(subsDoGrupo("odontograma", false).map((s) => s.rotulo)).not.toContain("Pintura da Arcada (IA de imagem)");
    expect(subsDoGrupo("plano").map((s) => s.rotulo)).toEqual(
      ["Procedimentos e Prioridades", "Simulação de Sorriso e Gengiva", "Evolução por Dente", "Orçamento"]);
    expect(ODONTO_SUBS).toHaveLength(14);
  });

  it("não altera a primeira régua: 13 ferramentas na ordem original", () => {
    expect(ABAS.map((a) => a.rotulo)).toEqual([
      "Prescrição", "Adesão & Medicações em Uso", "Injetáveis", "Implantes", "Exames", "Evolução",
      "Anamnese Prévia", "Documentos", "Protocolos", "Dieta e Treino", "Financeiro", "Cadastro", "Telegram"]);
  });

  it("só a categoria odontologia mantém a seleção; as demais limpam", () => {
    expect(ehCategoriaOdontologia("odontologia")).toBe(true);
    expect(ehCategoriaOdontologia("medicina")).toBe(false);
    expect(ehCategoriaOdontologia(null)).toBe(false);
    expect(selecaoValidaParaCategoria(true, "paineis")).toBe("paineis");
    expect(selecaoValidaParaCategoria(false, "paineis")).toBeNull();
  });

  it("imagens odontológicas têm as quatro entradas", () => {
    expect(ODONTO_IMAGENS.map((e) => e.rotulo)).toEqual(
      ["Fotos Clínicas", "Radiografias", "Tomografia DICOM", "Escaneamentos STL"]);
  });

  it("a régua renderiza só os três botões; as subtelas abrem na janela", () => {
    const html = renderToStaticMarkup(
      <OdontoReguaSegundoAndar grupoAberto="odontograma" onGrupo={() => {}} />);
    for (const g of ODONTO_GRUPOS) expect(html).toContain(g.rotulo.toUpperCase());
    expect(html).not.toContain("Estúdio de Lentes");
  });

  it("estado indisponível nunca mostra número nem sucesso", () => {
    const html = renderToStaticMarkup(<OdontoIndisponivel titulo="Orçamento" pendente="Ainda não integrado." />);
    expect(html).toContain("INDISPONÍVEL NESTA ETAPA");
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/R\$|\d/);
  });

  it("provider expõe a categoria ao hook", () => {
    const Leitor = () => <b>{String(useCategoriaContexto())}</b>;
    expect(renderToStaticMarkup(<CategoriaContextoProvider slug="medicina"><Leitor /></CategoriaContextoProvider>)).toContain("medicina");
    expect(renderToStaticMarkup(<Leitor />)).toContain("null");
  });

  it("HOF troca só o terceiro botão; sem HOF a régua fica igual", () => {
    expect(gruposDaRegua(false).map((g) => g.rotulo)).toEqual(["Avaliação Odontológica", "Odontograma 3D", "Plano de Tratamento"]);
    expect(gruposDaRegua(true).map((g) => g.rotulo)).toEqual(["Avaliação Odontológica", "Odontograma 3D", "HOF — Antes e Depois"]);
    const html = renderToStaticMarkup(<OdontoReguaSegundoAndar grupoAberto={null} onGrupo={() => {}} hof />);
    expect(html).toContain("HOF — ANTES E DEPOIS");
    expect(html).not.toContain("PLANO DE TRATAMENTO");
    expect(html.match(/cc-context-button/g)).toHaveLength(3);
  });

  it("contexto HOF exige Odontologia e a especialidade HOF", () => {
    expect(ehContextoHof("odontologia", ["harmonizacao-orofacial-hof"])).toBe(true);
    expect(ehContextoHof("odontologia", ["estetica-dental"])).toBe(false);
    expect(ehContextoHof("odontologia", [])).toBe(false);
    expect(ehContextoHof("medicina", ["harmonizacao-orofacial-hof"])).toBe(false);
  });
});

describe("terceiro botão do painel: Projeto", () => {
  it("lista implante, coroa, ponte e lente, sem prometer o que não existe", async () => {
    const { FERRAMENTAS_PROJETO, SAIDAS_PROJETO, ferramentaProjeto } = await import("./projetoOdonto");
    expect(FERRAMENTAS_PROJETO.map((f) => f.rotulo)).toEqual(["Implante", "Coroa", "Ponte", "Lente"]);
    expect(SAIDAS_PROJETO.map((s) => s.rotulo)).toEqual(["Apresentar ao cliente", "Enviar ao protético"]);
    for (const f of FERRAMENTAS_PROJETO) expect(f.pendente.length).toBeGreaterThan(20);
    expect(ferramentaProjeto("lente")?.rotulo).toBe("Lente");
    expect(ferramentaProjeto(null)).toBeNull();
  });

  it("cada painel tem Conteúdo, Opções e Projeto", async () => {
    const { VitrineGrade } = await import("./VitrineGrade");
    const html = renderToStaticMarkup(<VitrineGrade dados={{ stl: {}, glb: null }} escuro={false} />);
    for (const i of [1, 2, 3]) {
      expect(html).toContain(`data-testid="vitrine-conteudo-${i}"`);
      expect(html).toContain(`data-testid="vitrine-opcoes-${i}"`);
      expect(html).toContain(`data-testid="vitrine-projeto-${i}"`);
    }
  });
});
