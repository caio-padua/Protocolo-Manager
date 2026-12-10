import { describe, expect, it } from "vitest";
import {
  categoriasDaVisao,
  especialidadesDaVisao,
  filtrarClinicasDaVisao,
  type ClinicaVisao,
} from "./visoes-plataforma";

const clinicas: ClinicaVisao[] = [
  {
    id: 1, nome: "Clínica Aurora", status: "ATIVO", ativa: true, categorias: [
      { slug: "medicina", nome: "Medicina", especialidades: [{ slug: "endo", nome: "Endocrinologia" }] },
      { slug: "nutricao", nome: "Nutrição", especialidades: [{ slug: "clinica-geral", nome: "Clínica Geral" }] },
    ],
  },
  {
    id: 2, nome: "Clínica Boreal", status: "SUSPENSO", ativa: false, categorias: [
      { slug: "medicina", nome: "Medicina", especialidades: [{ slug: "cardio", nome: "Cardiologia" }] },
    ],
  },
  {
    id: 3, nome: "Clínica Cedro", status: "ATIVO", ativa: true, categorias: [
      { slug: "odontologia", nome: "Odontologia", especialidades: [{ slug: "implante", nome: "Implantodontia" }] },
    ],
  },
];

describe("visões da plataforma: filtros sobre a classificação oficial", () => {
  it("busca nome, categoria e especialidade sem acento e sem diferenciar caixa", () => {
    expect(filtrarClinicasDaVisao(clinicas, "aurora", null, null).map((c) => c.id)).toEqual([1]);
    expect(filtrarClinicasDaVisao(clinicas, "MEDICINA", null, null).map((c) => c.id)).toEqual([1, 2]);
    expect(filtrarClinicasDaVisao(clinicas, "endocrinologia", null, null).map((c) => c.id)).toEqual([1]);
  });

  it("filtra categoria e especialidade e devolve a clínica multicategoria uma única vez", () => {
    expect(filtrarClinicasDaVisao(clinicas, "", "medicina", null).map((c) => c.id)).toEqual([1, 2]);
    expect(filtrarClinicasDaVisao(clinicas, "", "nutricao", null).map((c) => c.id)).toEqual([1]);
    expect(filtrarClinicasDaVisao(clinicas, "", null, "medicina:endo").map((c) => c.id)).toEqual([1]);
    expect(categoriasDaVisao(clinicas).map((c) => c.slug)).toEqual(["medicina", "nutricao", "odontologia"]);
    expect(especialidadesDaVisao(clinicas, "medicina").map((e) => e.slug)).toEqual(["cardio", "endo"]);
  });

  it("ordena ativas primeiro e inativas depois, sem misturar com categorias", () => {
    expect(filtrarClinicasDaVisao(clinicas, "", null, null).map((c) => c.id)).toEqual([1, 3, 2]);
  });
});
