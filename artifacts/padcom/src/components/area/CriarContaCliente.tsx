import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, UserPlus } from "lucide-react";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";

// "CRIAR CONTA" do App do Cliente. Pública: nasce com termo aceito e senha escolhida pela própria pessoa.
// A resposta do servidor é a mesma para CPF novo e já cadastrado (não revela quem tem cadastro).
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const INPUT_CLS = "concave-3d w-full h-12 px-4 text-primary text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg";
const LABEL_CLS = "block text-primary text-xs font-black uppercase tracking-widest mb-1.5";

const digitos = (v: string, max: number) => v.replace(/\D/g, "").slice(0, max);
function mascaraCpf(v: string): string {
  const d = digitos(v, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
function mascaraData(v: string): string {
  const d = digitos(v, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}
function mascaraCelular(v: string): string {
  const d = digitos(v, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

type TermoDto = { titulo: string; clausulas: string[]; declaracao: string };

export function CriarContaCliente({ cpfInicial, onConcluir, onVoltar }: {
  cpfInicial: string;
  onConcluir: (cpf: string, mensagem: string) => void;
  onVoltar: () => void;
}) {
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState(cpfInicial);
  const [nascimento, setNascimento] = useState("");
  const [email, setEmail] = useState("");
  const [celular, setCelular] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [isca, setIsca] = useState("");
  const [aceite, setAceite] = useState(false);
  const [termo, setTermo] = useState<TermoDto | null>(null);
  const [termoFalhou, setTermoFalhou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [etapa, setEtapa] = useState<"dados" | "codigo">("dados");
  const [codigo, setCodigo] = useState("");
  const [aviso, setAviso] = useState("");
  const [espera, setEspera] = useState(0);
  const temporizador = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`${API_BASE}/api/pax-member/termo-vigente`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("termo"))))
      .then((d: TermoDto) => { if (vivo) setTermo(d); })
      .catch(() => { if (vivo) setTermoFalhou(true); });
    return () => { vivo = false; };
  }, []);

  useEffect(() => () => { if (temporizador.current) clearInterval(temporizador.current); }, []);
  function iniciarEspera() {
    setEspera(60);
    if (temporizador.current) clearInterval(temporizador.current);
    temporizador.current = setInterval(() => setEspera((e) => { if (e <= 1) { if (temporizador.current) clearInterval(temporizador.current); return 0; } return e - 1; }), 1000);
  }

  const pronto = !!termo && aceite && !enviando && nome.trim().split(/\s+/).length >= 2 && digitos(cpf, 11).length === 11 &&
    digitos(nascimento, 8).length === 8 && /^\S+@\S+\.\S+$/.test(email.trim()) && digitos(celular, 11).length >= 10 && senha.length > 0 && confirmacao.length > 0;

  async function enviar() {
    setErro("");
    if (!isAppPasswordValid(senha)) { setErro(PASSWORD_POLICY_MESSAGE); return; }
    if (senha !== confirmacao) { setErro("A confirmação da senha não confere."); return; }
    setEnviando(true);
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/criar-conta`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, cpf: digitos(cpf, 11), nascimento, email, celular, senha, confirmacaoSenha: confirmacao, aceiteTermo: aceite, website: isca }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.error || "Não foi possível enviar o código agora."); return; }
      setAviso(data.mensagem || "Enviamos um código para o e-mail e o celular informados. Ele vale por 1 hora.");
      setCodigo(""); setEtapa("codigo"); iniciarEspera();
    } catch { setErro("Erro de conexão. Tente novamente."); }
    finally { setEnviando(false); }
  }

  async function confirmar() {
    setErro("");
    setEnviando(true);
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/criar-conta/confirmar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: digitos(cpf, 11), codigo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.error || "Não foi possível conferir o código agora."); return; }
      onConcluir(mascaraCpf(cpf), data.mensagem || "Conta criada. Agora entre com o seu CPF e a senha que você escolheu.");
    } catch { setErro("Erro de conexão. Tente novamente."); }
    finally { setEnviando(false); }
  }

  if (etapa === "codigo") {
    return (
      <div className="panel-3d rounded-xl overflow-hidden" data-testid="criar-conta-codigo">
        <div className="login-card-topbar px-5 py-4">
          <div className="flex items-center gap-3">
            <UserPlus className="w-5 h-5 text-accent" />
            <h2 className="text-primary font-black text-sm uppercase tracking-widest">CONFIRMAR CÓDIGO</h2>
          </div>
          <p className="text-muted-foreground text-xs mt-1">{aviso}</p>
        </div>
        <div className="login-card-body p-5 space-y-4">
          <div><label className={LABEL_CLS}>CÓDIGO DE 6 DÍGITOS</label>
            <input type="tel" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} value={codigo} data-testid="conta-codigo"
              onChange={(e) => { setCodigo(digitos(e.target.value, 6)); setErro(""); }}
              onKeyDown={(e) => { if (e.key === "Enter" && codigo.length === 6 && !enviando) void confirmar(); }} className={INPUT_CLS} /></div>
          {erro && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">
              <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" /><p className="text-red-600 text-sm">{erro}</p>
            </div>
          )}
          <button onClick={() => void confirmar()} disabled={codigo.length !== 6 || enviando} data-testid="conta-confirmar"
            className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white disabled:opacity-40">
            {enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : "CONFIRMAR E CRIAR CONTA"}
          </button>
          <button onClick={() => void enviar()} disabled={espera > 0 || enviando} data-testid="conta-reenviar"
            className="w-full text-center text-accent text-xs font-black uppercase tracking-wider hover:text-primary disabled:opacity-40">
            {espera > 0 ? `Reenviar código em ${espera}s` : "Reenviar código"}
          </button>
          <button onClick={() => { setEtapa("dados"); setErro(""); }} data-testid="conta-corrigir"
            className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary">Corrigir meus dados</button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-3d rounded-xl overflow-hidden" data-testid="criar-conta">
      <div className="login-card-topbar px-5 py-4">
        <div className="flex items-center gap-3">
          <UserPlus className="w-5 h-5 text-accent" />
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">CRIAR CONTA</h2>
        </div>
        <p className="text-muted-foreground text-xs mt-1">Gratuito. Você escolhe a sua senha, aceita as condições e confirma com um código enviado ao seu e-mail e celular.</p>
      </div>
      <div className="login-card-body p-5 space-y-4">
        <div><label className={LABEL_CLS}>NOME COMPLETO</label>
          <input type="text" autoComplete="name" value={nome} onChange={(e) => { setNome(e.target.value); setErro(""); }} data-testid="conta-nome" className={INPUT_CLS} /></div>
        <div><label className={LABEL_CLS}>CPF</label>
          <input type="tel" inputMode="numeric" placeholder="000.000.000-00" value={cpf} onChange={(e) => { setCpf(mascaraCpf(e.target.value)); setErro(""); }} data-testid="conta-cpf" className={INPUT_CLS} /></div>
        <div><label className={LABEL_CLS}>DATA DE NASCIMENTO</label>
          <input type="tel" inputMode="numeric" placeholder="DD/MM/AAAA" value={nascimento} onChange={(e) => { setNascimento(mascaraData(e.target.value)); setErro(""); }} data-testid="conta-nascimento" className={INPUT_CLS} /></div>
        <div><label className={LABEL_CLS}>E-MAIL</label>
          <input type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setErro(""); }} data-testid="conta-email" className={INPUT_CLS} /></div>
        <div><label className={LABEL_CLS}>CELULAR COM DDD</label>
          <input type="tel" inputMode="numeric" autoComplete="tel" placeholder="(00) 00000-0000" value={celular} onChange={(e) => { setCelular(mascaraCelular(e.target.value)); setErro(""); }} data-testid="conta-celular" className={INPUT_CLS} /></div>
        <div><label className={LABEL_CLS}>CRIE UMA SENHA</label>
          <input type="password" autoComplete="new-password" value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} data-testid="conta-senha" className={INPUT_CLS} />
          <p className="text-muted-foreground text-[11px] mt-1">{PASSWORD_POLICY_MESSAGE}</p></div>
        <div><label className={LABEL_CLS}>REPITA A SENHA</label>
          <input type="password" autoComplete="new-password" value={confirmacao} onChange={(e) => { setConfirmacao(e.target.value); setErro(""); }} data-testid="conta-confirmacao" className={INPUT_CLS} /></div>

        {/* Campo-isca para robôs: invisível e fora da ordem de tabulação. */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
          <label>Não preencha este campo<input type="text" tabIndex={-1} autoComplete="off" value={isca} onChange={(e) => setIsca(e.target.value)} /></label>
        </div>

        {termo && (
          <div className="space-y-2" data-testid="conta-termo">
            <p className="text-primary text-xs font-black uppercase tracking-widest">{termo.titulo}</p>
            <div className="concave-3d rounded-lg p-3 max-h-64 overflow-y-auto space-y-2 text-[12px] leading-snug text-foreground" style={{ touchAction: "pan-y" }} tabIndex={0} role="region" aria-label="Texto do termo. Role para ler tudo." data-testid="conta-termo-rolagem">
              {termo.clausulas.map((c, i) => c.startsWith("## ")
                ? <h3 key={i} className="font-black uppercase tracking-widest text-[11px] text-primary pt-2">{c.slice(3)}</h3>
                : <p key={i}>{c}</p>)}
              <p className="font-bold pt-1">{termo.declaracao}</p>
            </div>
            <a href={`${API_BASE}/api/pax-member/termo-vigente.pdf`} className="text-[11px] underline text-accent" data-testid="conta-termo-pdf">Baixar o termo em PDF</a>
            <button type="button" onClick={() => setAceite((v) => !v)} aria-pressed={aceite} data-testid="conta-aceito"
              className={`${aceite ? "btn-3d" : "btn-3d-soft"} w-full min-h-[44px] px-4 text-xs font-black uppercase tracking-widest`}>
              {aceite ? "ACEITO AS CONDIÇÕES (marcado)" : "ACEITO AS CONDIÇÕES"}
            </button>
          </div>
        )}
        {!termo && !termoFalhou && <p className="text-muted-foreground text-xs" role="status">Carregando o termo...</p>}
        {termoFalhou && <p className="text-red-600 text-sm" role="alert">Não foi possível carregar o termo. Sem ele a conta não pode ser criada. Recarregue a página.</p>}

        {erro && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" /><p className="text-red-600 text-sm">{erro}</p>
          </div>
        )}
        <button onClick={() => void enviar()} disabled={!pronto} data-testid="conta-enviar"
          className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white disabled:opacity-40">
          {enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : "ENVIAR CÓDIGO"}
        </button>
        <button onClick={onVoltar} className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary">Já tenho conta. Voltar</button>
      </div>
    </div>
  );
}
