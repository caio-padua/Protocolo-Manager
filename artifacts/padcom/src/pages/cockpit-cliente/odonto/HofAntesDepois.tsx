// Subtela independente do Odontograma: compara duas imagens lado a lado (Antes e Depois).
// 100% local: o arquivo escolhido é lido só no navegador (URL temporária), nada é enviado nem gravado,
// e nenhum resultado é simulado. Sem arquivo = estado vazio explícito.
import { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";

type Lado = "antes" | "depois";
interface Escolha { nome: string; url: string }
const ROTULO: Record<Lado, string> = { antes: "Antes", depois: "Depois" };

export function HofAntesDepois() {
  const [escolhas, setEscolhas] = useState<Partial<Record<Lado, Escolha>>>({});
  const [erro, setErro] = useState<string | null>(null);
  const refs = { antes: useRef<HTMLInputElement>(null), depois: useRef<HTMLInputElement>(null) };
  const urlsAtuais = useRef<string[]>([]);

  useEffect(() => () => { urlsAtuais.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  function escolher(lado: Lado, arquivo: File | undefined) {
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) { setErro(`${arquivo.name}: não é uma imagem. Escolha um arquivo JPG, PNG ou WEBP.`); return; }
    setErro(null);
    const url = URL.createObjectURL(arquivo);
    urlsAtuais.current.push(url);
    setEscolhas((a) => { if (a[lado]) URL.revokeObjectURL(a[lado]!.url); return { ...a, [lado]: { nome: arquivo.name, url } }; });
  }
  function limpar(lado: Lado) {
    setEscolhas((a) => { if (a[lado]) URL.revokeObjectURL(a[lado]!.url); const { [lado]: _x, ...resto } = a; return resto; });
  }

  return (
    <div className="space-y-3" data-testid="hof-antes-depois">
      <div className="panel-3d-sub p-3 text-xs font-bold uppercase tracking-wide">
        Comparação local — as imagens ficam só neste navegador, nada é enviado nem gravado
      </div>
      {erro && <div role="alert" data-testid="hof-erro" className="panel-3d-sub p-3 text-xs font-bold text-red-600">{erro}</div>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="hof-lado-a-lado">
        {(["antes", "depois"] as const).map((lado) => {
          const e = escolhas[lado];
          return (
            <section key={lado} className="panel-3d-sub flex min-h-[320px] flex-col gap-2 p-3" data-testid={`hof-${lado}`}>
              <div className="flex items-center gap-2">
                <strong className="mr-auto text-sm font-black uppercase tracking-wide">{ROTULO[lado]}</strong>
                <input ref={refs[lado]} type="file" accept="image/*" hidden data-testid={`hof-input-${lado}`}
                  onChange={(ev) => { escolher(lado, ev.target.files?.[0]); ev.target.value = ""; }} />
                <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" data-testid={`hof-escolher-${lado}`} onClick={() => refs[lado].current?.click()}>
                  <ImagePlus size={14} />{e ? "Trocar imagem" : `Escolher imagem de ${ROTULO[lado].toLowerCase()}`}
                </button>
                {e && <button type="button" aria-label={`Remover imagem de ${ROTULO[lado].toLowerCase()}`} className="btn-3d-soft flex h-7 w-7 items-center justify-center" data-testid={`hof-limpar-${lado}`} onClick={() => limpar(lado)}><X size={14} /></button>}
              </div>
              <div className="concave-3d relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
                {e ? (
                  <img src={e.url} alt={`${ROTULO[lado]}: ${e.nome}`} data-testid={`hof-imagem-${lado}`} className="max-h-[55vh] w-full object-contain" />
                ) : (
                  <p className="p-4 text-center text-xs font-bold" data-testid={`hof-vazio-${lado}`}>Nenhuma imagem de {ROTULO[lado].toLowerCase()} escolhida.<br />Use o botão acima para escolher um arquivo deste computador.</p>
                )}
              </div>
              {e && <div className="break-words text-[11px] text-muted-foreground" data-testid={`hof-nome-${lado}`}>{e.nome}</div>}
            </section>
          );
        })}
      </div>
      {!escolhas.antes && !escolhas.depois && (
        <p className="text-[11px] text-muted-foreground" data-testid="hof-dica">Escolha as duas imagens para compará-las lado a lado. Nenhum resultado é calculado ou simulado.</p>
      )}
    </div>
  );
}
