import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download, Loader2, ShieldCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoSenha } from "@/components/ui/campo-senha";
import { useToast } from "@/hooks/use-toast";
import { collabAuthHeaders } from "@/lib/collab-auth";

// Senha digitada uma vez vale para os dois certificados (e-CNPJ e e-CPF) enquanto a tela estiver aberta.
// Fica só na memória da aba: nunca vai para o armazenamento do navegador.
let senhaCompartilhada = "";
const ouvintes = new Set<() => void>();
function definirSenha(v: string) { senhaCompartilhada = v; ouvintes.forEach((f) => f()); }
function useSenhaCompartilhada(): [string, (v: string) => void] {
  const v = useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => senhaCompartilhada);
  return [v, definirSenha];
}

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface CertDados {
  arquivo: string; titular: string; documento: string; tipo: string; modelo: string; emissor: string; serial: string;
  inicio: string; validade: string; situacao: "valido" | "vencido" | "ainda_nao_vigente";
}
interface Resposta { ecnpj: CertDados | null; tecnico: { id: number; nome: string; cpf: string | null; ecpf: CertDados | null; arquivoCadastrado: string | null } | null; responsavel: { id: number; nome: string; cpf: string | null; ecpf: CertDados | null } | null }

const SITUACAO: Record<string, string> = { valido: "Válido", vencido: "Vencido", ainda_nao_vigente: "Ainda não vigente" };
const dataBR = (v: string) => { const [a, m, d] = v.split("-"); return d ? `${d}/${m}/${a}` : v; };
function docBR(v: string): string {
  if (v.length === 14) return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`;
  if (v.length === 11) return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`;
  return v;
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="space-y-1">
      <div className="bevel-3d inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]" style={{ borderRadius: 8 }}>{rotulo}</div>
      <div className="concave-3d w-full break-all px-3 py-2 text-sm font-medium" style={{ borderRadius: 12 }}>{valor}</div>
    </div>
  );
}

/** Envio, leitura e download do certificado do cadastro da empresa: e-CNPJ da empresa ou e-CPF do responsável empresarial. */
export function CertificadoEmpresaCampo({ empresaId, alvo, onSalvo, profissionalId, podeEnviar }: {
  empresaId?: number; alvo: "ecnpj" | "ecpf-responsavel" | "ecpf-tecnico" | "ecpf-profissional"; onSalvo?: (c: CertDados) => void;
  /** Só para alvo "ecpf-profissional" (Corpo Clínico): mesmo desenho do certificado da empresa. */
  profissionalId?: number; podeEnviar?: boolean;
}) {
  const { toast } = useToast();
  const [resp, setResp] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [senha, setSenha] = useSenhaCompartilhada();
  const [enviando, setEnviando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ehEmpresa = alvo === "ecnpj";
  const ehTecnico = alvo === "ecpf-tecnico";
  const ehProf = alvo === "ecpf-profissional";
  const urlLer = ehProf ? `${BASE}/api/profissionais/${profissionalId}/certificado` : `${BASE}/api/ceo/empresas/${empresaId}/certificados`;
  const urlBaixar = ehProf ? `${BASE}/api/profissionais/${profissionalId}/certificado/arquivo` : `${BASE}/api/ceo/empresas/${empresaId}/certificados/${alvo}/arquivo`;
  const urlEnviar = ehProf ? `${BASE}/api/settings/certificate` : `${BASE}/api/ceo/empresas/${empresaId}/certificados/${alvo}`;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(urlLer, { headers: collabAuthHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || "Não foi possível carregar o certificado.");
      setResp(b); setErro(null);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); }
  }, [urlLer]);
  useEffect(() => { void carregar(); }, [carregar]);

  const cert = ehProf ? (resp as unknown as { ecpf: CertDados | null } | null)?.ecpf ?? null : ehEmpresa ? resp?.ecnpj ?? null : ehTecnico ? resp?.tecnico?.ecpf ?? null : resp?.responsavel?.ecpf ?? null;

  async function enviar() {
    if (!file) { toast({ title: "Escolha o arquivo .pfx ou .p12", variant: "destructive" }); return; }
    if (!senha) { toast({ title: "Digite a senha do certificado", variant: "destructive" }); return; }
    setEnviando(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("password", senha);
      const r = await fetch(urlEnviar, { method: "POST", headers: collabAuthHeaders(), body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast({ title: j.error || "Falha ao enviar o certificado", variant: "destructive" }); return; }
      toast({ title: "Certificado salvo" });
      setFile(null); if (fileRef.current) fileRef.current.value = "";
      await carregar();
      const novo = (j.ecnpj ?? j.ecpf) as CertDados | undefined; // no Corpo Clínico a rota devolve só o status; a tela recarrega os detalhes
      if (novo) onSalvo?.(novo);
    } catch { toast({ title: "Erro de rede ao enviar o certificado", variant: "destructive" }); }
    finally { setEnviando(false); }
  }

  async function baixar() {
    if (!cert) return;
    const r = await fetch(urlBaixar, { headers: collabAuthHeaders() });
    if (!r.ok) { toast({ title: "Não foi possível baixar o arquivo", variant: "destructive" }); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = cert.arquivo; a.click(); URL.revokeObjectURL(url);
  }

  if (!resp && !erro) return <Loader2 className="h-4 w-4 animate-spin" />;
  if (erro) return <p role="alert" className="concave-3d p-3 text-xs text-destructive" style={{ borderRadius: 12 }}>{erro}</p>;
  if (alvo === "ecpf-responsavel" && !resp?.responsavel) {
    return <p className="concave-3d p-3 text-xs" style={{ borderRadius: 12 }}>Escolha primeiro o responsável empresarial acima para enviar o certificado dele.</p>;
  }
  const ativo = cert?.situacao === "valido";
  if (ehTecnico && !resp?.tecnico) return <p className="concave-3d p-3 text-xs" style={{ borderRadius: 12 }}>Defina primeiro o responsável médico desta empresa.</p>;
  const base = ehProf ? "e-CPF do profissional" : ehEmpresa ? "e-CNPJ da empresa" : ehTecnico ? `e-CPF do responsável técnico · ${resp?.tecnico?.nome ?? ""}` : `e-CPF do responsável empresarial · ${resp?.responsavel?.nome ?? ""}`;
  const titulo = cert ? `${base} · ${cert.tipo} ${cert.modelo}` : base;

  return (
    <div className="space-y-3" data-testid={`cert-${alvo}`}>
      <div className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span aria-hidden className={`paxter-led paxter-led-breathe ${ativo ? "paxter-led-green" : "paxter-led-amber"}`} />
            <ShieldCheck className="h-4 w-4" />
            <h4 className="text-[13px] font-bold uppercase tracking-[0.06em]">{titulo}</h4>
          </div>
          <span className={`bevel-3d px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] ${ativo ? "bevel-3d-ok text-emerald-800" : "text-amber-800"}`} style={{ borderRadius: 8 }}>{ativo ? "Ativo" : "Inativo"}</span>
        </div>
        <Campo rotulo="Nome do arquivo (por extenso)" valor={cert?.arquivo ?? "Nenhum arquivo enviado"} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Campo rotulo="Tipo de certificado" valor={cert ? `${cert.tipo} ${cert.modelo}` : "—"} />
          <Campo rotulo="Situação" valor={cert ? SITUACAO[cert.situacao] : "—"} />
          <Campo rotulo="Data inicial" valor={cert ? dataBR(cert.inicio) : "—"} />
          <Campo rotulo="Validade" valor={cert ? dataBR(cert.validade) : "—"} />
          <Campo rotulo="Titular" valor={cert ? `${cert.titular} · ${docBR(cert.documento)}` : "—"} />
          <Campo rotulo="Autoridade certificadora" valor={cert?.emissor ?? "—"} />
        </div>
        {cert && <Button type="button" className="btn-3d-soft" onClick={() => void baixar()}><Download className="mr-2 h-4 w-4" />Baixar certificado</Button>}
      </div>
      {ehTecnico || (ehProf && !podeEnviar) ? (
        <p className="concave-3d m-0 p-3 text-xs" style={{ borderRadius: 12 }}>{ehProf ? "Por segurança, só o próprio médico, logado com a sua conta, envia ou troca o certificado dele." : cert ? "Importado do cadastro do médico no Corpo Clínico. Para trocar o certificado, o próprio médico envia no cadastro dele." : resp?.tecnico?.arquivoCadastrado ? "O médico já enviou o arquivo, mas a senha guardada não abriu o certificado para ler as datas. O médico deve reenviar no cadastro dele." : "O médico ainda não enviou o certificado no cadastro dele (Corpo Clínico, aba Certificado digital)."}</p>
      ) : (
      <div className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }}>
        <p className="m-0 text-[11px] font-extrabold uppercase tracking-widest">{cert ? "Substituir certificado" : "Enviar certificado"} (.pfx ou .p12)</p>
        <input ref={fileRef} type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="field-engraved w-full text-sm file:mr-3 file:rounded-[4px] file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:text-primary-foreground" />
        <CampoSenha value={senha} onChange={setSenha} placeholder="Senha do certificado (a mesma para os dois)" ariaLabel="Senha do certificado, a mesma para o e-CNPJ e o e-CPF" />
        <Button type="button" className="btn-3d" disabled={enviando} onClick={() => void enviar()}><Upload className="mr-2 h-4 w-4" />{enviando ? "Enviando..." : "Enviar certificado"}</Button>
        <p className="m-0 text-[10px] text-muted-foreground">A senha digitada aqui vale para os dois certificados (e-CNPJ e e-CPF). Fica guardada no cofre cifrado e nunca volta para a tela. O arquivo fica em armazenamento privado.</p>
      </div>
      )}
    </div>
  );
}
