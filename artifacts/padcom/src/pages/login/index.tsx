import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getCollabToken,
  setCollabSession,
  clearCollabSession,
  type CollabProfessional,
} from "@/lib/collab-auth";
import { clerkPublishableKey } from "@/lib/clerk-app";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
import { postCollaboratorLogin } from "./login-request";
import "./paxmed-subvitrine.css";

const LOGIN_ASSET_BASE = `${import.meta.env.BASE_URL}vitrines/paxmed/lovable-login/`;
const LOGIN_ASSETS = {
  desktopBackground: `${LOGIN_ASSET_BASE}login-stamp-refined-desktop.png`,
  mobileBackground: `${LOGIN_ASSET_BASE}login-stamp-refined-mobile.png`,
  paxmedSymbol: `${LOGIN_ASSET_BASE}paxmed-symbol-complete.png`,
  paxmedWordmark: `${LOGIN_ASSET_BASE}paxmed_wordmark.png`,
  padconMark: `${LOGIN_ASSET_BASE}padcon-login-brushed.png`,
};

interface BootstrapStatus {
  needsBootstrap: boolean;
  staff: CollabProfessional[];
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function formatLoginIdentifier(value: string): string {
  if (/[a-z@]/i.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  if (digits.length > 11) return value;
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function loginIdentifierForRequest(value: string): string {
  return /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(value)
    ? value.replace(/\D/g, "")
    : value;
}

// Página de login dedicada do Padaxor (Item 11 — Onda 8.3).
// Vive em /login, fora do Layout, sem CollaboratorGate.
// Após autenticação, redireciona para `returnTo` (query param) ou para /.
export default function LoginPage() {
  const [, navigate] = useLocation();
  const [status, setStatus] = useState<BootstrapStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [professionalId, setProfessionalId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [devRecoveryChallenge, setDevRecoveryChallenge] = useState<string | null>(null);
  const [devRecoveryPassword, setDevRecoveryPassword] = useState("");
  const [devRecoveryConfirmation, setDevRecoveryConfirmation] = useState("");
  const [devRecoveryError, setDevRecoveryError] = useState<string | null>(null);
  const [recoveryRequestMode, setRecoveryRequestMode] = useState(
    () => new URLSearchParams(window.location.search).get("recover") === "1",
  );
  const [recoveryToken, setRecoveryToken] = useState(
    () => new URLSearchParams(window.location.search).get("recoveryToken") ?? "",
  );
  const [recoveryIdentifier, setRecoveryIdentifier] = useState("");
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryConfirmation, setRecoveryConfirmation] = useState("");
  // Senha provisoria: o servidor devolve { mustChangePassword: true } e so libera a sessao apos a troca.
  const [provisional, setProvisional] = useState<{ identifier: string; currentPassword: string } | null>(null);
  const [firstPassword, setFirstPassword] = useState("");
  const [firstPasswordConfirmation, setFirstPasswordConfirmation] = useState("");
  const [firstPasswordError, setFirstPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!recoveryToken) return;
    const currentUrl = new URL(window.location.href);
    if (!currentUrl.searchParams.has("recoveryToken")) return;
    currentUrl.searchParams.delete("recoveryToken");
    window.history.replaceState(
      window.history.state,
      "",
      `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
    );
  }, [recoveryToken]);

  // Se já tem sessão válida, redireciona sem mostrar o formulário.
  useEffect(() => {
    if (recoveryToken || recoveryRequestMode) return;
    const t = getCollabToken();
    if (!t) return;
    fetch("/api/collaborator/me", { headers: { Authorization: `Bearer ${t}` } })
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then(() => {
        const dest = getReturnTo();
        navigate(dest, { replace: true });
      })
      .catch(() => clearCollabSession());
  }, [navigate, recoveryRequestMode, recoveryToken]);

  useEffect(() => {
    fetch("/api/collaborator/bootstrap-status")
      .then((r) => r.json())
      .then((d: BootstrapStatus) => setStatus(d))
      .catch(() => setStatus({ needsBootstrap: false, staff: [] }));
  }, []);

  const isBootstrap = status?.needsBootstrap === true;
  const googleStatus = new URLSearchParams(window.location.search).get("google");

  function getReturnTo(): string {
    try {
      const params = new URLSearchParams(window.location.search);
      const rt = params.get("returnTo");
      if (
        rt &&
        rt.startsWith("/") &&
        !rt.startsWith("//") &&
        !rt.includes("\\") &&
        !rt.startsWith("/login")
      ) return rt;
    } catch { /* */ }
    return "/dashboard";
  }

  function beginGoogleLogin() {
    const returnTo = getReturnTo();
    navigate(`/sign-in?intent=login&returnTo=${encodeURIComponent(returnTo)}`);
  }

  async function requestPasswordRecovery(e: React.FormEvent) {
    e.preventDefault();
    setRecoveryError(null);
    setRecoveryNotice(null);
    setBusy(true);
    try {
      const res = await postJson("/api/collaborator/password-recovery/request", {
        identifier: loginIdentifierForRequest(recoveryIdentifier.trim()),
      });
      if (!res.ok) {
        setRecoveryError("Não foi possível processar o pedido. Tente novamente.");
        return;
      }
      const data = await res.json() as { message?: string };
      setRecoveryNotice(
        data.message ??
          "Se houver uma conta ativa com esse identificador e e-mail cadastrado, enviaremos as instruções.",
      );
    } catch {
      setRecoveryError("Erro de conexão. Verifique a rede e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function completePasswordRecovery(e: React.FormEvent) {
    e.preventDefault();
    setRecoveryError(null);
    if (!isAppPasswordValid(recoveryPassword)) {
      setRecoveryError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (recoveryPassword !== recoveryConfirmation) {
      setRecoveryError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const res = await postJson("/api/collaborator/password-recovery/complete", {
        recoveryToken,
        newPassword: recoveryPassword,
      });
      const data = await res.json();
      if (!res.ok || typeof data?.token !== "string" || !data?.professional) {
        setRecoveryError(data?.error ?? "O link não pode ser usado. Solicite uma nova recuperação.");
        return;
      }
      setCollabSession(data.token, data.professional);
      navigate(getReturnTo(), { replace: true });
    } catch {
      setRecoveryError("Erro de conexão. O link não foi confirmado; tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isBootstrap && !isAppPasswordValid(password)) {
      setError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    setBusy(true);
    try {
      let res: Response;
      if (isBootstrap) {
        if (!professionalId) { setError("Escolha o profissional."); setBusy(false); return; }
        res = await postJson("/api/collaborator/bootstrap", {
          professionalId: Number(professionalId),
          username,
          password,
        });
      } else {
        res = await postCollaboratorLogin({
          identifier: loginIdentifierForRequest(username),
          password,
        });
      }
      const data = await res.json();
      if (!res.ok) { setError(data?.error ?? "Credenciais incorretas."); setBusy(false); return; }
      if (data?.mustChangePassword === true) {
        setProvisional({ identifier: loginIdentifierForRequest(username), currentPassword: password });
        setPassword("");
        setBusy(false);
        return;
      }
      setCollabSession(data.token, data.professional);
      navigate(getReturnTo(), { replace: true });
    } catch {
      setError("O serviço de acesso não respondeu. Aguarde e tente novamente.");
      setBusy(false);
    }
  }

  async function completeFirstPassword(e: React.FormEvent) {
    e.preventDefault();
    setFirstPasswordError(null);
    if (!provisional) return;
    if (!isAppPasswordValid(firstPassword)) {
      setFirstPasswordError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (firstPassword !== firstPasswordConfirmation) {
      setFirstPasswordError("As senhas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const res = await postJson("/api/collaborator/first-password", {
        identifier: provisional.identifier,
        currentPassword: provisional.currentPassword,
        newPassword: firstPassword,
      });
      const data = await res.json();
      if (!res.ok || typeof data?.token !== "string" || !data?.professional) {
        setFirstPasswordError(data?.error ?? "Não foi possível salvar a senha.");
        return;
      }
      setCollabSession(data.token, data.professional);
      setProvisional(null);
      navigate(getReturnTo(), { replace: true });
    } catch {
      setFirstPasswordError("Erro de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function startDevelopmentRecovery() {
    setBusy(true);
    setDevRecoveryError(null);
    try {
      const res = await postJson("/api/collaborator/dev-primary-recovery/start", {});
      const data = await res.json();
      if (!res.ok || typeof data?.challenge !== "string") {
        setDevRecoveryError(data?.error ?? "Não foi possível iniciar a recuperação.");
        return;
      }
      setDevRecoveryChallenge(data.challenge);
    } catch {
      setDevRecoveryError("Erro de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function completeDevelopmentRecovery(e: React.FormEvent) {
    e.preventDefault();
    setDevRecoveryError(null);
    if (!isAppPasswordValid(devRecoveryPassword)) {
      setDevRecoveryError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (devRecoveryPassword !== devRecoveryConfirmation) {
      setDevRecoveryError("As senhas não coincidem.");
      return;
    }
    if (!devRecoveryChallenge) {
      setDevRecoveryError("A recuperação expirou. Inicie novamente.");
      return;
    }

    setBusy(true);
    try {
      const res = await postJson("/api/collaborator/dev-primary-recovery/complete", {
        challenge: devRecoveryChallenge,
        newPassword: devRecoveryPassword,
      });
      const data = await res.json();
      if (!res.ok || typeof data?.token !== "string" || !data?.professional) {
        setDevRecoveryError(data?.error ?? "Não foi possível concluir a recuperação.");
        if (res.status === 401 || res.status === 409) setDevRecoveryChallenge(null);
        return;
      }
      setCollabSession(data.token, data.professional);
      setDevRecoveryChallenge(null);
      setDevRecoveryPassword("");
      setDevRecoveryConfirmation("");
      navigate(getReturnTo(), { replace: true });
    } catch {
      setDevRecoveryError("Erro de conexão. Inicie novamente se a recuperação tiver expirado.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      className="parxis-app parxis-login-page paxmed-subvitrine min-h-screen text-foreground"
      style={{
        ["--parxis-fixed-url" as string]: `url("${LOGIN_ASSETS.desktopBackground}")`,
        ["--parxis-fixed-url-mobile" as string]: `url("${LOGIN_ASSETS.mobileBackground}")`,
      }}
      data-testid="paxmed-professional-login"
    >
      <div className="parxis-fixed-bg" aria-hidden="true" />
      <div className="parxis-fixed-veil" aria-hidden="true" />
      <div className="paxmed-login-extra-veil" aria-hidden="true" />

      <header className="paxmed-login-header">
        <a href="/" className="paxmed-login-brand" aria-label="PAXMED — voltar à página inicial">
          <img src={LOGIN_ASSETS.paxmedSymbol} alt="" aria-hidden="true" />
          <img src={LOGIN_ASSETS.paxmedWordmark} alt="PAXMED" />
        </a>
        <button type="button" className="paxmed-login-back" onClick={() => navigate("/")}>
          ← <span>Página inicial</span>
        </button>
      </header>

      <section className="paxmed-login-main">
        <div className="paxmed-login-intro">
          <p className="paxmed-login-eyebrow">Acesso reservado · PAXMED</p>
          <h1>Entre no motor clínico.</h1>
          <div className="parxis-gold-rule" aria-hidden="true" />
          <p className="paxmed-login-lead">
            Acesso profissional para médicos e clínicas cadastrados no Manager.
          </p>
          <ul className="paxmed-login-trust-list">
            <li>Use o usuário, e-mail ou Cadastro de Pessoas Físicas já vinculado à sua conta.</li>
            <li>A sessão respeita o perfil profissional e as clínicas autorizadas.</li>
            <li>O Portal do Paciente permanece em uma área separada.</li>
          </ul>
        </div>

        <div className="paxmed-login-column">
          <div className="parxis-login-card paxmed-login-card">
            <img
              src={LOGIN_ASSETS.paxmedWordmark}
              alt="PAXMED"
              width={1830}
              height={316}
              className="paxmed-login-wordmark"
              draggable={false}
            />
            <h2>
              {recoveryToken
                ? "Criar nova senha"
                : recoveryRequestMode
                  ? "Recuperar acesso"
                  : isBootstrap
                    ? "Primeiro acesso"
                    : "Entrar"}
            </h2>
            <div className="parxis-gold-rule paxmed-login-card-rule" aria-hidden="true" />

            {!recoveryToken && !recoveryRequestMode && !isBootstrap ? (
              <nav aria-label="Tipo de acesso" className="paxmed-login-access-tabs">
                <span aria-current="page" className="paxmed-login-access-tab is-active">
                  Sou Médico ou Clínica
                </span>
                <button
                  type="button"
                  className="paxmed-login-access-tab"
                  onClick={() => navigate("/area")}
                  data-testid="button-sou-paciente"
                >
                  Sou Paciente
                </button>
              </nav>
            ) : null}

            {googleStatus === "unlinked" ? (
              <p className="paxmed-login-notice" role="status">
                Esta conta Google ainda não está vinculada ao seu cadastro profissional. Entre com seu usuário e depois escolha “Vincular Google” no menu.
              </p>
            ) : null}
            {googleStatus === "link-session-expired" ? (
              <p className="paxmed-login-notice" role="status">
                Sua sessão expirou. Entre com seu usuário antes de vincular o Google.
              </p>
            ) : null}

            {provisional ? (
              <form onSubmit={completeFirstPassword} className="paxmed-login-form" data-testid="form-primeira-senha">
                <p className="paxmed-login-help">
                  Por segurança, troque a senha provisória antes de continuar. {PASSWORD_POLICY_MESSAGE}
                </p>
                <label className="paxmed-login-label" htmlFor="first-password">Nova senha</label>
                <div className="parxis-login-field">
                  <PasswordInput
                    id="first-password"
                    value={firstPassword}
                    onChange={(event) => setFirstPassword(event.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    visibilityLabel="nova senha"
                    visibilityTestId="toggle-first-password"
                    className="paxmed-login-input"
                  />
                </div>
                <label className="paxmed-login-label" htmlFor="first-password-confirmation">Confirmar nova senha</label>
                <div className="parxis-login-field">
                  <PasswordInput
                    id="first-password-confirmation"
                    value={firstPasswordConfirmation}
                    onChange={(event) => setFirstPasswordConfirmation(event.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    visibilityLabel="confirmação da nova senha"
                    visibilityTestId="toggle-first-password-confirmation"
                    className="paxmed-login-input"
                  />
                </div>
                {firstPasswordError ? <p className="paxmed-login-error" role="alert">{firstPasswordError}</p> : null}
                <button type="submit" disabled={busy} className="parxis-btn parxis-btn-primary paxmed-login-submit">
                  <span className="parxis-btn-inner">{busy ? "Salvando…" : "Salvar senha"}</span>
                </button>
              </form>
            ) : recoveryToken ? (
              <form onSubmit={completePasswordRecovery} className="paxmed-login-form">
                <p className="paxmed-login-help">
                  O link é de uso único. {PASSWORD_POLICY_MESSAGE}
                </p>
                <label className="paxmed-login-label" htmlFor="recovery-password">Nova senha</label>
                <div className="parxis-login-field">
                  <PasswordInput
                    id="recovery-password"
                    value={recoveryPassword}
                    onChange={(event) => setRecoveryPassword(event.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    visibilityLabel="nova senha"
                    visibilityTestId="toggle-recovery-password"
                    className="paxmed-login-input"
                  />
                </div>
                <label className="paxmed-login-label" htmlFor="recovery-confirmation">
                  Confirmar nova senha
                </label>
                <div className="parxis-login-field">
                  <PasswordInput
                    id="recovery-confirmation"
                    value={recoveryConfirmation}
                    onChange={(event) => setRecoveryConfirmation(event.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    visibilityLabel="confirmação da nova senha"
                    visibilityTestId="toggle-recovery-confirmation"
                    className="paxmed-login-input"
                  />
                </div>
                {recoveryError ? <p className="paxmed-login-error" role="alert">{recoveryError}</p> : null}
                <button type="submit" disabled={busy} className="parxis-btn parxis-btn-primary paxmed-login-submit">
                  <span className="parxis-btn-inner">{busy ? "Salvando…" : "Salvar nova senha"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="paxmed-login-link"
                  onClick={() => {
                    setRecoveryToken("");
                    setRecoveryRequestMode(true);
                    setRecoveryError(null);
                    navigate("/login?recover=1", { replace: true });
                  }}
                >
                  Solicitar outro link
                </button>
              </form>
            ) : recoveryRequestMode ? (
              <form onSubmit={requestPasswordRecovery} className="paxmed-login-form">
                <p className="paxmed-login-help">
                  A tela não confirma se a conta existe. As instruções só podem ser enviadas ao e-mail já salvo no cadastro profissional.
                </p>
                <label className="paxmed-login-label" htmlFor="recovery-identifier">
                  E-mail, Cadastro de Pessoas Físicas ou usuário
                </label>
                <div className="parxis-login-field">
                  <Input
                    id="recovery-identifier"
                    value={recoveryIdentifier}
                    onChange={(event) => setRecoveryIdentifier(formatLoginIdentifier(event.target.value))}
                    autoComplete="username"
                    required
                    maxLength={254}
                    placeholder="E-mail, Cadastro de Pessoas Físicas ou usuário"
                    className="paxmed-login-input"
                  />
                </div>
                {recoveryNotice ? <p className="paxmed-login-success" role="status">{recoveryNotice}</p> : null}
                {recoveryError ? <p className="paxmed-login-error" role="alert">{recoveryError}</p> : null}
                <button type="submit" disabled={busy} className="parxis-btn parxis-btn-primary paxmed-login-submit">
                  <span className="parxis-btn-inner">{busy ? "Processando…" : "Enviar instruções"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="paxmed-login-link"
                  onClick={() => {
                    setRecoveryRequestMode(false);
                    setRecoveryNotice(null);
                    setRecoveryError(null);
                    navigate("/login", { replace: true });
                  }}
                >
                  Voltar ao acesso
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="paxmed-login-form">
                {isBootstrap ? (
                  <>
                    <label className="paxmed-login-label" htmlFor="prof">Profissional</label>
                    <Select value={professionalId} onValueChange={setProfessionalId}>
                      <SelectTrigger id="prof" data-testid="select-profissional" className="paxmed-login-select">
                        <SelectValue placeholder="Escolha o profissional" />
                      </SelectTrigger>
                      <SelectContent>
                        {(status?.staff ?? []).map((staff) => (
                          <SelectItem key={staff.id} value={String(staff.id)}>{staff.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </>
                ) : null}

                <label className="paxmed-login-label" htmlFor="username">
                  {isBootstrap ? "Usuário inicial" : "E-mail, Cadastro de Pessoas Físicas ou usuário"}
                </label>
                <div className="parxis-login-field">
                  <Input
                    id="username"
                    value={username}
                    onChange={(event) => setUsername(formatLoginIdentifier(event.target.value))}
                    autoComplete="username"
                    data-testid="input-username"
                    placeholder={isBootstrap ? "Crie seu usuário inicial" : "usuario@clinica.com.br"}
                    className="paxmed-login-input"
                  />
                </div>
                {!isBootstrap ? (
                  <p className="paxmed-login-help paxmed-login-help-tight">
                    Cadastros sem e-mail ou Cadastro de Pessoas Físicas continuam usando o usuário atual.
                  </p>
                ) : null}

                <div className="paxmed-login-password-heading">
                  <label className="paxmed-login-label" htmlFor="password">
                    Senha {isBootstrap ? "nova" : ""}
                  </label>
                  {!isBootstrap ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryRequestMode(true);
                        setRecoveryNotice(null);
                        setRecoveryError(null);
                      }}
                      className="paxmed-login-forgot"
                    >
                      Esqueci minha senha
                    </button>
                  ) : null}
                </div>
                <div className="parxis-login-field">
                  <PasswordInput
                    id="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={isBootstrap ? "new-password" : "current-password"}
                    data-testid="input-password"
                    visibilityLabel="senha"
                    visibilityTestId="toggle-password-visibility-login"
                    minLength={isBootstrap ? 10 : undefined}
                    maxLength={isBootstrap ? 128 : undefined}
                    className="paxmed-login-input"
                  />
                </div>
                {isBootstrap ? <p className="paxmed-login-help">{PASSWORD_POLICY_MESSAGE}</p> : null}

                {error ? <p className="paxmed-login-error" role="alert" data-testid="text-error">{error}</p> : null}
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="button-entrar"
                  className="parxis-btn parxis-btn-primary paxmed-login-submit"
                >
                  <span className="parxis-btn-inner">
                    {busy ? "Entrando…" : isBootstrap ? "Criar acesso" : "Acessar PAXMED"}
                  </span>
                </button>
              </form>
            )}

            {!recoveryToken && !recoveryRequestMode && !isBootstrap && status && clerkPublishableKey ? (
              <div className="paxmed-login-google-wrap">
                <div className="paxmed-login-divider"><span>ou</span></div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={beginGoogleLogin}
                  className="parxis-login-google"
                  data-testid="button-entrar-google"
                >
                  <span className="paxmed-login-google-mark" aria-hidden="true">G</span>
                  Continuar com Google
                </button>
              </div>
            ) : null}

            {!recoveryToken && !recoveryRequestMode && !isBootstrap && import.meta.env.DEV ? (
              <details className="paxmed-login-dev-recovery">
                <summary>Acesso de desenvolvimento</summary>
                {!devRecoveryChallenge ? (
                  <>
                    <p>Recupera somente o cadastro do médico principal neste ambiente de teste.</p>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={startDevelopmentRecovery}
                      className="paxmed-login-dev-button"
                      data-testid="button-recuperar-acesso-medico-principal"
                    >
                      {busy ? "Preparando recuperação…" : "Recuperar acesso do médico principal"}
                    </Button>
                  </>
                ) : (
                  <form onSubmit={completeDevelopmentRecovery} className="paxmed-login-form">
                    <p className="paxmed-login-help">
                      {PASSWORD_POLICY_MESSAGE} Ao salvar, você entrará no cadastro existente do médico principal.
                    </p>
                    <label className="paxmed-login-label" htmlFor="dev-recovery-password">Nova senha</label>
                    <div className="parxis-login-field">
                      <PasswordInput
                        id="dev-recovery-password"
                        value={devRecoveryPassword}
                        onChange={(event) => setDevRecoveryPassword(event.target.value)}
                        autoComplete="new-password"
                        data-testid="input-dev-recovery-password"
                        minLength={10}
                        maxLength={128}
                        visibilityLabel="nova senha"
                        visibilityTestId="toggle-dev-recovery-password"
                        className="paxmed-login-input"
                      />
                    </div>
                    <label className="paxmed-login-label" htmlFor="dev-recovery-confirmation">
                      Confirme a nova senha
                    </label>
                    <div className="parxis-login-field">
                      <PasswordInput
                        id="dev-recovery-confirmation"
                        value={devRecoveryConfirmation}
                        onChange={(event) => setDevRecoveryConfirmation(event.target.value)}
                        autoComplete="new-password"
                        data-testid="input-dev-recovery-confirmation"
                        minLength={10}
                        maxLength={128}
                        visibilityLabel="confirmação da nova senha"
                        visibilityTestId="toggle-dev-recovery-confirmation"
                        className="paxmed-login-input"
                      />
                    </div>
                    {devRecoveryError ? <p className="paxmed-login-error" role="alert">{devRecoveryError}</p> : null}
                    <button type="submit" disabled={busy} className="parxis-btn parxis-btn-primary paxmed-login-submit">
                      <span className="parxis-btn-inner">{busy ? "Salvando e entrando…" : "Salvar senha e entrar"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="paxmed-login-link"
                      onClick={() => {
                        setDevRecoveryChallenge(null);
                        setDevRecoveryPassword("");
                        setDevRecoveryConfirmation("");
                        setDevRecoveryError(null);
                      }}
                    >
                      Cancelar
                    </button>
                  </form>
                )}
                {!devRecoveryChallenge && devRecoveryError ? (
                  <p className="paxmed-login-error" role="alert" data-testid="text-dev-recovery-error">
                    {devRecoveryError}
                  </p>
                ) : null}
              </details>
            ) : null}
          </div>

          <section className="paxmed-login-security" aria-label="Como o acesso é protegido">
            <p className="paxmed-login-security-eyebrow">Credenciais de segurança</p>
            <h3>Proteção por perfil e clínica</h3>
            <p className="paxmed-login-security-copy">
              O acesso depende da sessão profissional reconhecida pelo Manager e dos vínculos autorizados.
            </p>
            <div className="paxmed-login-security-grid">
              <div><strong>Sessão</strong><span>Conta profissional</span></div>
              <div><strong>Perfil</strong><span>Permissões aplicadas</span></div>
              <div><strong>Clínica</strong><span>Vínculos respeitados</span></div>
              <div><strong>Paciente</strong><span>Portal separado</span></div>
            </div>
          </section>

          <p className="paxmed-login-footer-copy">
            Acesso profissional · sessão reconhecida pelo Manager
          </p>
        </div>
      </section>

      <footer className="paxmed-login-platform-footer">
        <div className="paxmed-login-padcon-copy">
          <span>Desenvolvido sob a plataforma</span>
          <strong>PADCON<sup>®</sup> <i>Platform</i></strong>
          <small>Advanced Systems Architecture</small>
        </div>
        <img src={LOGIN_ASSETS.padconMark} alt="PADCON" width={828} height={600} draggable={false} />
      </footer>
    </main>
  );
}
