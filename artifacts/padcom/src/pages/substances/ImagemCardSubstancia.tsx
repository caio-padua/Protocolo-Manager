import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getListSubstancesQueryKey } from "@workspace/api-client-react";
import { Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { collabAuthHeaders } from "@/lib/collab-auth";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg"]);

export function ImagemCardSubstancia({
  substanceId,
  name,
  color,
  cardImageUrl,
  onUpdated,
}: {
  substanceId: number;
  name: string;
  color?: string | null;
  cardImageUrl?: string | null;
  onUpdated?: (url: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string | null>(cardImageUrl ?? null);
  const [imgBroken, setImgBroken] = useState(false);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setCurrentUrl(cardImageUrl ?? null);
    setImgBroken(false);
  }, [substanceId, cardImageUrl]);

  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const circleColor = color && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : "#16284a";

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setErro(null);
    if (file.type && !ALLOWED_TYPES.has(file.type)) {
      setErro("Envie uma imagem PNG ou JPEG.");
      return;
    }
    if (file.size === 0) {
      setErro("Arquivo vazio. Escolha uma imagem PNG ou JPEG válida.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setErro("Imagem maior que 4 MB. Escolha um arquivo menor.");
      return;
    }

    const body = new FormData();
    body.append("file", file);

    setBusy("upload");
    try {
      const response = await fetch(`/api/substances/${substanceId}/card-image`, {
        method: "POST",
        headers: collabAuthHeaders(),
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = data?.error || (
          response.status === 403
            ? "Seu acesso não permite alterar a imagem da substância."
            : response.status === 401
              ? "Entre novamente para alterar a imagem."
              : "Não foi possível enviar a imagem."
        );
        setErro(message);
        return;
      }
      const nextUrl: string | null = data?.cardImageUrl ?? null;
      setCurrentUrl(nextUrl);
      setImgBroken(false);
      onUpdated?.(nextUrl);
      await queryClient.invalidateQueries({ queryKey: getListSubstancesQueryKey() });
      toast({ title: currentUrl ? "Imagem do card substituída" : "Imagem do card enviada" });
    } catch {
      setErro("Falha de conexão ao enviar a imagem. Tente novamente.");
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    setErro(null);
    setBusy("remove");
    try {
      const response = await fetch(`/api/substances/${substanceId}/card-image`, {
        method: "DELETE",
        headers: collabAuthHeaders(),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = data?.error || (
          response.status === 403
            ? "Seu acesso não permite remover a imagem da substância."
            : response.status === 401
              ? "Entre novamente para remover a imagem."
              : "Não foi possível remover a imagem."
        );
        setErro(message);
        return;
      }
      setCurrentUrl(null);
      setImgBroken(false);
      onUpdated?.(null);
      await queryClient.invalidateQueries({ queryKey: getListSubstancesQueryKey() });
      toast({ title: "Imagem do card removida" });
    } catch {
      setErro("Falha de conexão ao remover a imagem. Tente novamente.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="col-span-2 sm:col-span-3 concave-3d p-3 space-y-2.5" data-testid="imagem-card-substancia">
      <div className="flex items-start gap-3">
        <div
          className="h-14 w-14 shrink-0 rounded-md border border-border/60 bg-background/80 flex items-center justify-center overflow-hidden"
          data-testid="preview-imagem-card-substancia"
        >
          {currentUrl && !imgBroken ? (
            <img
              src={currentUrl}
              alt={`Imagem do card de ${name || "substância"}`}
              className="h-full w-full object-contain"
              onError={() => setImgBroken(true)}
            />
          ) : (
            <div
              className="h-10 w-10 rounded-full flex items-center justify-center text-sm font-black text-white select-none"
              style={{ backgroundColor: circleColor }}
              aria-label={`Fallback com inicial ${initial}`}
            >
              {initial}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-wider">Imagem do card no PDF</p>
          </div>
          <p className="text-xs text-muted-foreground">
            Aparece no resumo visual do protocolo (PNG ou JPEG, até 4 MB). Sem imagem, o PDF mantém o círculo colorido com a inicial. Grava na hora.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={handleFileChange}
              data-testid="input-imagem-card-substancia"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="btn-3d-soft"
              disabled={busy !== null}
              onClick={() => fileInputRef.current?.click()}
              data-testid={currentUrl ? "button-trocar-imagem-card" : "button-enviar-imagem-card"}
            >
              {busy === "upload" ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Enviando…</>
              ) : (
                <><Upload className="h-3.5 w-3.5 mr-1.5" /> {currentUrl ? "Trocar imagem" : "Enviar imagem"}</>
              )}
            </Button>
            {currentUrl && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="btn-3d-soft text-destructive hover:text-destructive"
                disabled={busy !== null}
                onClick={handleRemove}
                data-testid="button-remover-imagem-card"
              >
                {busy === "remove" ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Removendo…</>
                ) : (
                  <><Trash2 className="h-3.5 w-3.5 mr-1.5" /> Remover imagem</>
                )}
              </Button>
            )}
          </div>
        </div>
      </div>

      {erro && (
        <p className="text-xs font-medium text-destructive" role="alert" data-testid="erro-imagem-card">
          {erro}
        </p>
      )}
    </div>
  );
}
