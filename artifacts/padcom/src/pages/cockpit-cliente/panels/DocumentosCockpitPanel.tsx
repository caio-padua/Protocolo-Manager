// Painel Documentos do cockpit: DocumentosPanel + ContratosTimelineInline.
// Arquivo separado para lazy loading — não conflita com DocumentosPanel.tsx existente.
import DocumentosPanel from "./DocumentosPanel";
import ContratosTimelineInline from "./ContratosTimelineInline";
import SegundasViasPanel from "./SegundasViasPanel";
import CadernosEntregaPanel from "./CadernosEntregaPanel";

interface Props { clientId: number; }

export default function DocumentosCockpitPanel({ clientId }: Props) {
  return (
    <div className="space-y-6">
      <CadernosEntregaPanel key={clientId} clientId={clientId} />
      <DocumentosPanel clientId={clientId} />
      <ContratosTimelineInline clientId={clientId} />
      <SegundasViasPanel clientId={clientId} />
    </div>
  );
}
