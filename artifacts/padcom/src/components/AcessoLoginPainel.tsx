// Painel do CEO: define com quais identificadores (CPF e/ou e-mail) a pessoa entra e a senha dela.
// Serve colaborador e cliente. Nunca mostra senha; CPF e e-mail aparecem mascarados.
import { useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Estado {
  nome: string;
  loginPorCpf: boolean;
  loginPorEmail: boolean;
  temCpf: boolean;
  temEmail: boolean;
  cpfMascarado: string | null;
  emailMascarado: string | null;
  temSenha: boolean;
}

export function AcessoLoginPainel({ alvo, id }: { alvo: "professionals" | "clients"; id: number }) {
  const url = `${BASE}/api/${alvo}/${id}/acesso-login`;
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [porCpf, setPorCpf] = useState(true);
  const [porEmail, setPorEmail] = useState(true);
  const [senha, setSenha] = useState("");
  const [troca, setTroca] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const aplicar = (e: Estado) => { setEstado(e); setPorCpf(e.loginPorCpf); setPorEmail(e.loginPorEmail); };

  useEffect(() => {
    let vivo = true;
    setEstado(null); setErroCarga(null); setMsg(null); setSenha("");
    fetch(url, { headers: collabAuthHeaders() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErroCarga((d as { error?: string }).error ?? "Não foi possível carregar o acesso."); return; }
        aplicar(d as Estado);
      })
      .catch(() => vivo && setErroCarga("Erro de conexão ao carregar o acesso."));
    return () => { vivo = false; };
  }, [url]);

  async function salvar() {
    setMsg(null);
    if (!porCpf && !porEmail) { setMsg({ ok: false, texto: "Deixe pelo menos CPF ou e-mail ativo." }); return; }
    if (senha && !isAppPasswordValid(senha)) { setMsg({ ok: false, texto: PASSWORD_POLICY_MESSAGE }); return; }
    setOcupado(true);
    try {
      const r = await fetch(url, {
        method: "PUT",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ loginPorCpf: porCpf, loginPorEmail: porEmail, ...(senha ? { novaSenha: senha, trocaObrigatoria: troca } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ ok: false, texto: (d as { error?: string }).error ?? "Não foi possível salvar." }); return; }
      aplicar(d as Estado);
      setSenha("");
      setMsg({ ok: true, texto: senha ? "Acesso e senha salvos." : "Acesso salvo." });
    } catch {
      setMsg({ ok: false, texto: "Erro de conexão. Nada foi salvo." });
    } finally {
      setOcupado(false);
    }
  }

  if (erroCarga) return <p role="alert" className="text-sm text-destructive" data-testid="acesso-login-erro">{erroCarga}</p>;
  if (!estado) return <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Carregando acesso…</p>;

  return (
    <div className="panel-3d-sub p-5 space-y-5 relative overflow-visible" data-testid="acesso-login-painel">
      <div className="bevel-3d px-3 py-1.5 uppercase tracking-widest text-[10px] font-extrabold inline-flex items-center gap-2 absolute -top-3 left-4">
        <KeyRound className="h-3 w-3 text-primary" /> Entrar com
      </div>
      <fieldset className="space-y-3 pt-2">
        <legend className="sr-only">Identificadores que valem para entrar</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={porCpf} disabled={!estado.temCpf && !estado.loginPorCpf}
            onChange={(e) => setPorCpf(e.target.checked)} data-testid="acesso-por-cpf" />
          <span><strong>CPF</strong><br /><span className="text-xs text-muted-foreground">{estado.temCpf ? estado.cpfMascarado : "Sem CPF cadastrado"}</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={porEmail} disabled={!estado.temEmail && !estado.loginPorEmail}
            onChange={(e) => setPorEmail(e.target.checked)} data-testid="acesso-por-email" />
          <span><strong>E-mail</strong><br /><span className="text-xs text-muted-foreground">{estado.temEmail ? estado.emailMascarado : "Sem e-mail cadastrado"}</span></span>
        </label>
        <p className="text-xs text-muted-foreground">Marque os dois para a pessoa poder entrar com CPF ou com e-mail.</p>
      </fieldset>

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-widest font-bold">Senha {estado.temSenha ? "(já cadastrada)" : "(ainda não cadastrada)"}</p>
        <PasswordInput value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password"
          placeholder="Nova senha (deixe vazio para manter a atual)" visibilityLabel="Mostrar ou ocultar a nova senha"
          visibilityTestId="acesso-senha-visibilidade" data-testid="acesso-senha" />
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" className="h-4 w-4" checked={troca} onChange={(e) => setTroca(e.target.checked)} data-testid="acesso-troca" />
          Exigir que a pessoa troque a senha no primeiro acesso
        </label>
        <p className="text-[11px] text-muted-foreground">{PASSWORD_POLICY_MESSAGE}</p>
      </div>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700" : "text-destructive"}`} data-testid="acesso-login-msg">{msg.texto}</p>}
      <Button type="button" onClick={salvar} disabled={ocupado} data-testid="acesso-salvar">
        {ocupado ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Salvar acesso
      </Button>
    </div>
  );
}
