import { PlacaSecao } from "@/components/ui/placa-secao";
import { getCollabProfessional } from "@/lib/collab-auth";
import { CertificadoEmpresaCampo } from "@/components/empresa/CertificadoEmpresaCampo";

/** Aba "Certificado digital" do cadastro do profissional: mesmo desenho do certificado da empresa (arquivo, tipo, datas, titular, baixar). Envio só pelo próprio médico. */
export function CertificadoProfissional({ professionalId }: { professionalId: number }) {
  const proprio = getCollabProfessional()?.id === professionalId;
  return (
    <div className="space-y-4">
      <PlacaSecao titulo="Certificado digital" dica="e-CPF A1" />
      <CertificadoEmpresaCampo key={professionalId} alvo="ecpf-profissional" profissionalId={professionalId} podeEnviar={proprio} />
    </div>
  );
}
