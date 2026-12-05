/**
 * Equipe da clínica/unidade: vínculos explícitos profissional x empresa, responsável técnico e permissão de
 * assinatura POR clínica. Reaproveita professionals/professional_empresas (sem segundo cadastro). Migração aditiva.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

let pronto: Promise<void> | null = null;
export function garantirEquipe(): Promise<void> {
  pronto ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS empresa_profissional_permissao (
      empresa_id integer NOT NULL, professional_id integer NOT NULL,
      responsavel_tecnico boolean NOT NULL DEFAULT false, pode_assinar boolean NOT NULL DEFAULT false,
      atualizado_em timestamptz NOT NULL DEFAULT NOW(), atualizado_por integer,
      PRIMARY KEY (empresa_id, professional_id))`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export const MAX_EMPRESAS_POR_PROFISSIONAL = 5;

/** Vínculo válido: empresa de origem OU linha em professional_empresas. */
export async function vinculoValido(empresaId: number, professionalId: number): Promise<boolean> {
  const r = await db.execute(sql`SELECT 1 FROM professionals p WHERE p.id=${professionalId} AND p.active=true AND
    (p.empresa_id=${empresaId} OR EXISTS (SELECT 1 FROM professional_empresas pe WHERE pe.professional_id=p.id AND pe.empresa_id=${empresaId})) LIMIT 1`);
  return r.rows.length > 0;
}

export async function equipeDaClinica(empresaId: number) {
  await garantirEquipe();
  const r = await db.execute(sql`SELECT p.id,p.name,COALESCE(p.category,p.professional_type) AS area,p.registration_council AS conselho,
      p.registration_number AS registro,p.crm,p.active,(p.empresa_id=${empresaId}) AS origem,
      COALESCE(pp.responsavel_tecnico,false) AS responsavel_tecnico,COALESCE(pp.pode_assinar,false) AS pode_assinar_explicito,
      (SELECT COALESCE(array_agg(DISTINCT e2.nome),'{}') FROM empresas e2 WHERE e2.id=p.empresa_id OR e2.id IN
        (SELECT empresa_id FROM professional_empresas WHERE professional_id=p.id)) AS unidades_vinculadas
    FROM professionals p
    LEFT JOIN empresa_profissional_permissao pp ON pp.empresa_id=${empresaId} AND pp.professional_id=p.id
    WHERE p.empresa_id=${empresaId} OR EXISTS (SELECT 1 FROM professional_empresas pe WHERE pe.professional_id=p.id AND pe.empresa_id=${empresaId})
    ORDER BY p.name`);
  // Nota: a lista de unidades de outro profissional expõe só NOMES de empresas às quais ele já está vinculado.
  return r.rows;
}

export async function vincular(empresaId: number, professionalId: number): Promise<"ok" | "inexistente" | "limite"> {
  const p = await db.execute(sql`SELECT empresa_id FROM professionals WHERE id=${professionalId} AND active=true`);
  if (!p.rows.length) return "inexistente";
  if (Number((p.rows[0] as { empresa_id: number }).empresa_id) === empresaId) return "ok";
  const n = await db.execute(sql`SELECT COUNT(*)::int AS n FROM professional_empresas WHERE professional_id=${professionalId}`);
  if (Number((n.rows[0] as { n: number }).n) >= MAX_EMPRESAS_POR_PROFISSIONAL) return "limite";
  const ja = await db.execute(sql`SELECT 1 FROM professional_empresas WHERE professional_id=${professionalId} AND empresa_id=${empresaId}`);
  if (!ja.rows.length) await db.execute(sql`INSERT INTO professional_empresas (professional_id,empresa_id,ordem)
    VALUES (${professionalId},${empresaId},(SELECT COALESCE(MAX(ordem),0)+1 FROM professional_empresas WHERE professional_id=${professionalId}))`);
  return "ok";
}

/** Desassocia só o vínculo adicional; nunca apaga profissional, documento ou paciente. Origem não se desassocia aqui. */
export async function desvincular(empresaId: number, professionalId: number): Promise<"ok" | "e_origem"> {
  const p = await db.execute(sql`SELECT empresa_id FROM professionals WHERE id=${professionalId}`);
  if (Number((p.rows[0] as { empresa_id?: number } | undefined)?.empresa_id) === empresaId) return "e_origem";
  await db.execute(sql`DELETE FROM professional_empresas WHERE professional_id=${professionalId} AND empresa_id=${empresaId}`);
  await db.execute(sql`UPDATE empresa_profissional_permissao SET pode_assinar=false,responsavel_tecnico=false,atualizado_em=NOW()
    WHERE empresa_id=${empresaId} AND professional_id=${professionalId}`);
  return "ok";
}

export async function definirPermissao(empresaId: number, professionalId: number, v: { responsavelTecnico?: boolean; podeAssinar?: boolean }, por: number | null): Promise<boolean> {
  await garantirEquipe();
  if (!(await vinculoValido(empresaId, professionalId))) return false;
  await db.execute(sql`INSERT INTO empresa_profissional_permissao (empresa_id,professional_id,responsavel_tecnico,pode_assinar,atualizado_por)
    VALUES (${empresaId},${professionalId},${v.responsavelTecnico === true},${v.podeAssinar === true},${por})
    ON CONFLICT (empresa_id,professional_id) DO UPDATE SET
      responsavel_tecnico=COALESCE(${v.responsavelTecnico ?? null},empresa_profissional_permissao.responsavel_tecnico),
      pode_assinar=COALESCE(${v.podeAssinar ?? null},empresa_profissional_permissao.pode_assinar),
      atualizado_em=NOW(),atualizado_por=${por}`);
  return true;
}

/**
 * Pode este profissional assinar documento DESTA clínica? Exige vínculo válido e: permissão explícita da clínica
 * OU (sem linha) ser da empresa de origem. Profissional de outra empresa sem permissão explícita é recusado,
 * e permissão explícita negada vale mesmo para a origem. Nunca usa o certificado de outra pessoa/empresa.
 */
export async function podeAssinarNaClinica(empresaId: number, professionalId: number): Promise<{ ok: boolean; motivo?: string }> {
  await garantirEquipe();
  if (!(await vinculoValido(empresaId, professionalId))) return { ok: false, motivo: "profissional_sem_vinculo_com_a_clinica" };
  const r = await db.execute(sql`SELECT pp.pode_assinar,(p.empresa_id=${empresaId}) AS origem FROM professionals p
    LEFT JOIN empresa_profissional_permissao pp ON pp.empresa_id=${empresaId} AND pp.professional_id=p.id WHERE p.id=${professionalId}`);
  const x = r.rows[0] as { pode_assinar: boolean | null; origem: boolean } | undefined;
  if (!x) return { ok: false, motivo: "profissional_inexistente" };
  if (x.pode_assinar === false) return { ok: false, motivo: "assinatura_negada_nesta_clinica" };
  if (x.pode_assinar === true || x.origem) return { ok: true };
  return { ok: false, motivo: "sem_permissao_de_assinatura_nesta_clinica" };
}
