import { getSecret } from "../secure-settings";

/** Não cachear nem hidratar process.env: alterações no cofre valem no próximo envio. */
export async function lerMedicoSignatario() {
  const [nome, cpf, email] = await Promise.all([
    getSecret("zapsign.medicoNome"),
    getSecret("zapsign.medicoCpf"),
    getSecret("zapsign.medicoEmail"),
  ]);
  return {
    nome: nome?.trim() || null,
    cpf: cpf?.trim() || null,
    email: email?.trim() || null,
  };
}

/** Somente estado e rótulos; nunca devolver a identidade ao painel de saúde. */
export async function saudeMedicoSignatario() {
  try {
    const medico = await lerMedicoSignatario();
    const camposAusentes = [
      ...(!medico.nome ? ["Nome"] : []),
      ...(!medico.cpf ? ["CPF"] : []),
      ...(!medico.email ? ["E-mail"] : []),
    ];
    return { estado: camposAusentes.length ? "incompleto" as const : "configurado" as const, camposAusentes };
  } catch {
    return { estado: "indisponivel" as const, camposAusentes: [] };
  }
}
