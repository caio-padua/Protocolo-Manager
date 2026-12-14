import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import OdontoReguaSegundoAndar from "./OdontoReguaSegundoAndar";
import { OdontoIndisponivel } from "./OdontoIndisponivel";
import { ABAS } from "../CockpitTabs";
import {
  ODONTO_GRUPOS, ODONTO_IMAGENS, ODONTO_SUBS, selecaoValidaParaCategoria, subsDoGrupo,
} from "./odontoMapa";
import { CategoriaContextoProvider, ehCategoriaOdontologia, useCategoriaContexto } from "@/lib/categoria-contexto";

describe("segundo andar odontológico", () => {
  it("tem exatamente três botões e os submenus pedidos, na ordem", () => {
    expect(ODONTO_GRUPOS.map((g) => g.rotulo)).toEqual(["Avaliação Odontológica", "Odontograma 3D", "Plano de Tratamento"]);
    expect(subsDoGrupo("avaliacao").map((s) => s.rotulo)).toEqual(
      ["Anamnese Odontológica", "Exame Clínico", "Periodontia e Sondagem", "Medidas da Coroa"]);
    expect(subsDoGrupo("odontograma").map((s) => s.rotulo)).toEqual(
      ["Minha Arcada", "Dente Selecionado", "Implantes Dentários", "Estúdio de Lentes", "Marcação dos Dentes"]);
    expect(subsDoGrupo("plano").map((s) => s.rotulo)).toEqual(
      ["Procedimentos e Prioridades", "Simulação de Sorriso e Gengiva", "Evolução por Dente", "Orçamento"]);
    expect(ODONTO_SUBS).toHaveLength(13);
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
    expect(selecaoValidaParaCategoria(true, "minha-arcada")).toBe("minha-arcada");
    expect(selecaoValidaParaCategoria(false, "minha-arcada")).toBeNull();
  });

  it("imagens odontológicas têm as quatro entradas", () => {
    expect(ODONTO_IMAGENS.map((e) => e.rotulo)).toEqual(
      ["Fotos Clínicas", "Radiografias", "Tomografia DICOM", "Escaneamentos STL"]);
  });

  it("a régua renderiza os três botões e o submenu aberto", () => {
    const html = renderToStaticMarkup(
      <OdontoReguaSegundoAndar grupoAberto="odontograma" subAtivo="minha-arcada" onGrupo={() => {}} onSub={() => {}} />);
    for (const g of ODONTO_GRUPOS) expect(html).toContain(g.rotulo);
    expect(html).toContain("Estúdio de Lentes");
    expect(html).not.toContain("Exame Clínico");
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
});
