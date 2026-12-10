/**
 * Contexto de clínica do cadastro aberto (somente dono da plataforma).
 *
 * O servidor já aceita o cabeçalho `x-empresa-id` do dono da plataforma para escolher a clínica de trabalho
 * (e valida clínica ativa). Enquanto o cadastro de um colaborador de OUTRA clínica está aberto, as chamadas
 * desse cadastro (ficha, vínculos, locais, agendas) precisam ir com a clínica do cartão, senão o servidor
 * as trata como se fossem da clínica da sessão e responde "não encontrado".
 *
 * Este módulo NÃO concede nem altera acesso: só repete o cabeçalho que o servidor já valida. Fora do cadastro
 * aberto (contexto nulo) nada é alterado, e só caminhos do cadastro de profissional recebem o cabeçalho.
 */
let clinicaDoCadastro: number | null = null;
let instalado = false;
const CAMINHOS_DO_CADASTRO = /^\/api\/(professionals\/\d+|locations|empresas|professional-[a-z-]+)(\/|\?|$)/;

export function definirClinicaDoCadastro(id: number | null): void {
  clinicaDoCadastro = id !== null && Number.isSafeInteger(id) && id > 0 ? id : null;
  instalarUmaVez();
}

export function caminhoDoCadastro(caminho: string): boolean {
  return CAMINHOS_DO_CADASTRO.test(caminho);
}

function instalarUmaVez(): void {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  const original = window.fetch.bind(window);
  window.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
    if (clinicaDoCadastro === null) return original(entrada, init);
    try {
      const url = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url, window.location.origin);
      const caminho = url.pathname.replace(/^.*?(\/api\/)/, "/api/");
      if (url.origin !== window.location.origin || !caminhoDoCadastro(caminho)) return original(entrada, init);
      const cabecalhos = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined));
      if (!cabecalhos.has("x-empresa-id")) cabecalhos.set("x-empresa-id", String(clinicaDoCadastro));
      return original(entrada, { ...init, headers: cabecalhos });
    } catch {
      return original(entrada, init);
    }
  };
}
