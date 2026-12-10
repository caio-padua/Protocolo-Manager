import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

/**
 * Colaboradores por clínica (painel do dono da plataforma, somente leitura).
 *
 * Usa as MESMAS três origens de vínculo de GET /professionals (professionalIdsForCompany):
 *   - origem:    professionals.empresa_id;
 *   - adicional: professional_empresas (posições 2 a 5);
 *   - local:     location_professionals -> locations.empresa_id (local sem empresa pertence à clínica padrão 5).
 * Não lê a tabela administrativa de colaboradores/cargos.
 * Saem da lista: a organização da plataforma (is_platform_owner) e o modelo Genesis (tipo genesis_seed).
 * Só devolve nome, função, clínica, status e tipo de vínculo: nada de contato, CPF, documento ou paciente.
 */
const CLINICA_PADRAO = 5;

export type TipoVinculo = "origem" | "adicional" | "local";

export interface ClinicaResumo {
  id: number;
  nome: string;
  status: string;
  ativa: boolean;
  /** Pessoas distintas ligadas à clínica (cada uma conta uma vez, mesmo com dois vínculos). */
  total: number;
  ativos: number;
}

export interface MembroEquipe {
  id: number;
  nome: string;
  funcao: string | null;
  clinica: { id: number; nome: string };
  status: "ativo" | "inativo";
  vinculos: TipoVinculo[];
}

export interface EquipePorClinica {
  clinicas: ClinicaResumo[];
  /** Pessoas distintas em todas as clínicas listadas: quem está em duas clínicas conta uma vez. */
  totalGlobalPessoas: number;
  /** Presente só quando uma clínica foi pedida e existe na lista. */
  equipe: MembroEquipe[] | null;
}

type Linha = { pid: number; eid: number; tipo: TipoVinculo };

export interface VinculosPorClinica {
  clinicasRows: Array<{ id: number; nome: string; status: string; ativa: boolean }>;
  porClinica: Map<number, Map<number, Set<TipoVinculo>>>;
  /** Pessoas distintas em pelo menos uma das clínicas consideradas. */
  globais: Set<number>;
}

/**
 * Lê as três origens de vínculo e agrupa por clínica.
 * `somenteClinica` restringe ao escopo de uma única clínica (administrador de clínica); null = todas as clínicas.
 */
export async function vinculosPorClinica(somenteClinica: number | null = null): Promise<VinculosPorClinica> {
  const clinicasRows = ((await db.execute(sql`
    SELECT id, nome, status, ativa FROM empresas
    WHERE tipo = 'clinic' AND is_platform_owner = FALSE
    ORDER BY nome`)).rows as Array<{ id: number; nome: string; status: string; ativa: boolean }>)
    .filter((c) => somenteClinica === null || c.id === somenteClinica);
  const idsClinicas = new Set(clinicasRows.map((c) => c.id));

  const vinculos = (await db.execute(sql`
    SELECT p.id AS pid, p.empresa_id AS eid, 'origem' AS tipo
      FROM professionals p WHERE p.empresa_id IS NOT NULL
    UNION ALL
    SELECT pe.professional_id, pe.empresa_id, 'adicional' FROM professional_empresas pe
    UNION ALL
    SELECT lp.professional_id, COALESCE(l.empresa_id, ${CLINICA_PADRAO}), 'local'
      FROM location_professionals lp JOIN locations l ON l.id = lp.location_id`)).rows as Linha[];

  const porClinica = new Map<number, Map<number, Set<TipoVinculo>>>();
  const globais = new Set<number>();
  for (const v of vinculos) {
    if (!idsClinicas.has(v.eid)) continue;
    globais.add(v.pid);
    let pessoas = porClinica.get(v.eid);
    if (!pessoas) { pessoas = new Map(); porClinica.set(v.eid, pessoas); }
    const tipos = pessoas.get(v.pid) ?? new Set<TipoVinculo>();
    tipos.add(v.tipo);
    pessoas.set(v.pid, tipos);
  }
  return { clinicasRows, porClinica, globais };
}

export async function equipePorClinica(clinicaId: number | null): Promise<EquipePorClinica> {
  const { clinicasRows, porClinica, globais } = await vinculosPorClinica(null);

  const todosIds = [...globais];
  const profs = todosIds.length
    ? (await db.execute(sql`
        SELECT p.id, p.name, p.role, p.active, a.name AS area
        FROM professionals p LEFT JOIN professional_areas a ON a.id = p.area_id
        WHERE p.id IN (${sql.join(todosIds.map((i) => sql`${i}`), sql`, `)})`)).rows as Array<{ id: number; name: string; role: string | null; active: boolean; area: string | null }>
    : [];
  const perfil = new Map(profs.map((p) => [p.id, p]));

  const clinicas: ClinicaResumo[] = clinicasRows.map((c) => {
    const pessoas = porClinica.get(c.id) ?? new Map<number, Set<TipoVinculo>>();
    const ativos = [...pessoas.keys()].filter((pid) => perfil.get(pid)?.active === true).length;
    return { id: c.id, nome: c.nome, status: c.status, ativa: c.ativa, total: pessoas.size, ativos };
  });

  let equipe: MembroEquipe[] | null = null;
  const alvo = clinicaId === null ? undefined : clinicasRows.find((c) => c.id === clinicaId);
  if (alvo) {
    const pessoas = porClinica.get(alvo.id) ?? new Map<number, Set<TipoVinculo>>();
    equipe = [...pessoas.entries()]
      .map(([pid, tipos]) => {
        const p = perfil.get(pid);
        return {
          id: pid,
          nome: p?.name ?? "",
          funcao: p?.area ?? p?.role ?? null,
          clinica: { id: alvo.id, nome: alvo.nome },
          status: (p?.active ? "ativo" : "inativo") as "ativo" | "inativo",
          vinculos: (["origem", "adicional", "local"] as TipoVinculo[]).filter((t) => tipos.has(t)),
        };
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  return { clinicas, totalGlobalPessoas: globais.size, equipe };
}
