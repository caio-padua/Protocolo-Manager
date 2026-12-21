/**
 * Esquema mínimo e dados sintéticos do PAX Member para testes em PostgreSQL descartável.
 * Empresas: 1 Instituto Pádua, 2 Instituto Padumann, 3 Odontologia Esteves, 4 Clínica Sul, 5 inativa, 6 laboratório (não é clínica).
 * Clientes: 1 titular A, 2 titular B, 3 sem adesão.
 */
type Pool = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

export const cpfDe = (base9: string): string => {
  const dv = (d: string) => { let s = 0; for (let i = 0; i < d.length; i++) s += Number(d[i]) * (d.length + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  const a = base9 + String(dv(base9)); return a + String(dv(a));
};
export const CPF_A = cpfDe("123456789");
export const CPF_B = cpfDe("987654321");
export const CPF_SEM = cpfDe("111444777");
export const NASC = "14/11/1978";

export async function criarEsquemaMinimo(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE empresas (id SERIAL PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL DEFAULT 'clinic', status TEXT NOT NULL DEFAULT 'ATIVO', ativa BOOLEAN NOT NULL DEFAULT TRUE,
      cidade TEXT, estado TEXT, razao_social TEXT, cnpj TEXT, endereco TEXT, numero TEXT, complemento TEXT, bairro TEXT, cep TEXT, email_geral TEXT);
    CREATE TABLE clients (id SERIAL PRIMARY KEY, name TEXT NOT NULL, cpf TEXT, email TEXT, phone TEXT, birth_date TEXT, empresa_id INT REFERENCES empresas(id), deleted_at TIMESTAMPTZ);
    CREATE TABLE segmentos_catalogo (id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, nome TEXT NOT NULL, ordem INT NOT NULL DEFAULT 0, ativo BOOLEAN NOT NULL DEFAULT TRUE);
    CREATE TABLE segmentos_especialidades (id SERIAL PRIMARY KEY, segmento_id INT NOT NULL REFERENCES segmentos_catalogo(id), slug TEXT NOT NULL, nome TEXT NOT NULL, ordem INT NOT NULL DEFAULT 0, ativo BOOLEAN NOT NULL DEFAULT TRUE);
    CREATE TABLE empresa_segmentos (id SERIAL PRIMARY KEY, empresa_id INT NOT NULL REFERENCES empresas(id), segmento_id INT NOT NULL REFERENCES segmentos_catalogo(id), especialidade_id INT REFERENCES segmentos_especialidades(id));
    CREATE TABLE cliente_clinicas_vinculadas (id SERIAL PRIMARY KEY, client_id INT NOT NULL, empresa_id INT NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), revogado_em TIMESTAMPTZ);
  `);
}

const TABELAS_LIMPAR = `pax_member_eventos, pax_member_outbox, pax_member_decisoes, pax_member_vinculos, pax_member_pedidos_clinica, pax_member_pedidos, pax_member_candidatos,
    pax_member_preferencias, pax_member_formalizacoes, pax_member_unidade_vinculos, pax_member_identidades, empresa_vitrine, empresa_avaliacoes, cliente_clinicas_vinculadas,
    empresa_segmentos, segmentos_especialidades, segmentos_catalogo, clients, empresas`;

export async function semearBase(pool: Pool): Promise<void> {
  await pool.query(`TRUNCATE ${TABELAS_LIMPAR} RESTART IDENTITY CASCADE`);
  await pool.query(`INSERT INTO empresas (nome, tipo, status, ativa, cidade, estado) VALUES
    ('Instituto Pádua', 'clinic', 'ATIVO', true, 'São Paulo', 'SP'),
    ('Instituto Padumann', 'clinic', 'ATIVO', true, 'São Paulo', 'SP'),
    ('Odontologia Esteves', 'clinic', 'ATIVO', true, 'Curitiba', 'PR'),
    ('Clínica Sul', 'clinic', 'ATIVO', true, 'Porto Alegre', 'RS'),
    ('Clínica Fechada', 'clinic', 'ATIVO', false, 'Recife', 'PE'),
    ('Laboratório X', 'laboratorio', 'ATIVO', true, 'Salvador', 'BA')`);
  await pool.query(`INSERT INTO segmentos_catalogo (slug, nome, ordem) VALUES ('medicina','Medicina',1), ('odontologia','Odontologia',2), ('estetica','Estética',3)`);
  await pool.query(`INSERT INTO segmentos_especialidades (segmento_id, slug, nome) VALUES (1,'endocrinologia','Endocrinologia'), (2,'implantodontia','Implantodontia'), (3,'harmonizacao','Harmonização')`);
  await pool.query(`INSERT INTO empresa_segmentos (empresa_id, segmento_id, especialidade_id) VALUES (1,1,1), (2,1,1), (3,2,2), (4,1,1), (4,3,3), (5,1,1), (6,1,null)`);
  await pool.query(`INSERT INTO clients (name, cpf, birth_date, empresa_id) VALUES
    ('Dayana Teste Silva', $1, '1990-05-20', 1), ('Carlúcia Teste Santos', $2, '1985-02-10', 1), ('Cliente sem adesão', $3, '1970-01-01', 1)`, [CPF_A, CPF_B, CPF_SEM]);
}

export async function criarIdentidade(
  pool: Pool, hashCpf: (d: string) => string, mascaraCpf: (d: string) => string,
  cpf: string, nome: string, o: { nasc?: string; estado?: string; rede?: boolean } = {},
): Promise<number> {
  const r = await pool.query(
    `INSERT INTO pax_member_identidades (pax_id, cpf_hash, cpf_mascarado, nome, nascimento, estado, sintetico, verificado_metodo, reconhece_rede)
     VALUES ($1,$2,$3,$4,$5,$6,true,'teste',$7) RETURNING id`,
    [`PAX-${cpf.slice(0, 6)}`, hashCpf(cpf), mascaraCpf(cpf), nome, o.nasc ?? NASC, o.estado ?? "ativa", o.rede ?? true]);
  return r.rows[0].id;
}
