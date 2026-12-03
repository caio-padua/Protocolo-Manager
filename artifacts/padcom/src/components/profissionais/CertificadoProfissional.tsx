import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, ShieldCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { PlacaSecao } from "@/components/ui/placa-secao";
import { collabAuthHeaders, getCollabProfessional } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Ecpf = { state: string; validTo: string | null; arquivo: string | null; cpf: string | null; senha: boolean };
type ProfLinha = { id: number; nome: string; cpf: string | null; ecpf: Ecpf };

const ESTADO: Record<string, string> = {
  valid: "Válido", expired: "Vencido", not_yet_valid: "Ainda não vigente", missing: "Não cadastrado",
  invalid: "Arquivo ou senha não conferem", owner_mismatch: "Titular divergente", unavailable: "Validação indisponível",
};

function cpfBR(v: string | null): string {
  const d = (v ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : v || "—";
}
function dataBR(v: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("pt-BR");
}

function Andar({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="space-y-1">
      <div className="bevel-3d inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]" style={{ borderRadius: 8 }}>{rotulo}</div>
      <div className="concave-3d w-full break-words px-3 py-2 text-sm font-medium" style={{ borderRadius: 12 }}>{valor}</div>
    </div>
  );
}

/** Aba "Certificado digital" do cadastro do profissional: e-CPF guardado, arquivo, CPF e validade. Envio só pelo próprio médico. */
export function CertificadoProfissional({ professionalId }: { professionalId: number }) {
  const { toast } = useToast();
  const [linha, setLinha] = useState<ProfLinha | null | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const proprio = getCollabProfessional()?.id === professionalId;

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`${BASE}/api/settings/certificates-overview`, { headers: collabAuthHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || "Não foi possível carregar o certificado.");
      let achado: ProfLinha | null = null;
      for (const e of (b.empresas ?? []) as Array<{ profissionais: ProfLinha[] }>) {
        achado = e.profissionais.find((p) => p.id === professionalId) ?? achado;
      }
      setLinha(achado);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setLinha(null);
    }
  }, [professionalId]);
  useEffect(() => { setLinha(undefined); void carregar(); }, [carregar]);

  async function enviar() {
    if (!file) { toast({ title: "Selecione o arquivo .pfx ou .p12", variant: "destructive" }); return; }
    if (!senha) { toast({ title: "Informe a senha do certificado", variant: "destructive" }); return; }
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("password", senha);
      const r = await fetch(`${BASE}/api/settings/certificate`, { method: "POST", headers: collabAuthHeaders(), body: fd });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) { toast({ title: j.error || "Falha ao enviar o certificado", variant: "destructive" }); return; }
      toast({ title: "Certificado salvo" });
      setFile(null); setSenha("");
      if (fileRef.current) fileRef.current.value = "";
      await carregar();
    } catch {
      toast({ title: "Erro de rede ao enviar o certificado", variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  }

  if (linha === undefined) return <div className="flex items-center gap-2 text-[13px]"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>;
  const ec = linha?.ecpf;
  const ativo = ec?.state === "valid";

  return (
    <div className="space-y-4">
      <PlacaSecao titulo="Certificado digital" dica="e-CPF A1" />
      {erro && <div className="concave-3d p-3 text-[13px] text-destructive" style={{ borderRadius: 12 }}>{erro}</div>}
      <div className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span aria-hidden className={`paxter-led paxter-led-breathe ${ativo ? "paxter-led-green" : "paxter-led-amber"}`} />
            <ShieldCheck className="h-4 w-4" />
            <h4 className="text-[13px] font-bold uppercase tracking-[0.06em]">e-CPF do profissional</h4>
          </div>
          <span className={`bevel-3d px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] ${ativo ? "bevel-3d-ok text-emerald-800" : "text-amber-800"}`} style={{ borderRadius: 8 }}>{ativo ? "Ativo" : "Inativo"}</span>
        </div>
        <Andar rotulo="Arquivo do certificado" valor={ec?.arquivo || "Nenhum arquivo cadastrado"} />
        <Andar rotulo="CPF" valor={cpfBR(ec?.cpf || linha?.cpf || null)} />
        <Andar rotulo="Validade" valor={`${ESTADO[ec?.state ?? "missing"] ?? ec?.state} · ${dataBR(ec?.validTo ?? null)}`} />
        <Andar rotulo="Senha" valor={ec?.arquivo ? (ec.senha ? "Armazenada com segurança" : "Não informada") : "—"} />
      </div>

      {proprio ? (
        <form className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }} onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
          <PlacaSecao titulo="Enviar ou substituir" dica=".pfx ou .p12" />
          <input ref={fileRef} type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="field-engraved w-full text-sm file:mr-3 file:rounded-[4px] file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:text-primary-foreground" />
          <Input className="field-engraved" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha do arquivo" />
          <Button type="submit" className="btn-3d" disabled={enviando}><Upload className="mr-2 h-4 w-4" />{enviando ? "Enviando..." : "Enviar certificado"}</Button>
        </form>
      ) : (
        <div className="concave-3d p-3 text-[12px] text-muted-foreground" style={{ borderRadius: 12 }}>
          Por segurança, só o próprio médico, logado com a sua conta, envia ou troca o certificado dele.
        </div>
      )}
    </div>
  );
}
