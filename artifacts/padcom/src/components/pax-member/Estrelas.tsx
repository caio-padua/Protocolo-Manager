import { Star } from "lucide-react";
import { estrelasCheias } from "@/lib/pax-member-vitrine";

/** Cinco estrelas só para LEITURA. Sem nota = cinco estrelas vazias (nunca zero). O texto da nota vem sempre ao lado, a estrela não é a única informação. */
export function EstrelasLeitura({ nota, tamanho = 14 }: { nota: number | null | undefined; tamanho?: number }) {
  const cheias = estrelasCheias(nota);
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" data-testid="estrelas-leitura" data-cheias={cheias}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} width={tamanho} height={tamanho} fill={i <= cheias ? "currentColor" : "none"} strokeWidth={1.8} />)}
    </span>
  );
}

/** Escolha de 1 a 5 estrelas: cinco botões com a mesma largura, `aria-pressed` na escolhida. Os cinco ficam sempre no mesmo lugar. */
export function EstrelasEscolha({ rotulo, valor, onChange, testid }: { rotulo: string; valor: number; onChange: (n: number) => void; testid: string }) {
  return (
    <div role="group" aria-label={rotulo} className="flex items-center gap-1.5" data-testid={testid}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-pressed={valor === n} aria-label={`${n} ${n === 1 ? "estrela" : "estrelas"}`} data-testid={`${testid}-${n}`} onClick={() => onChange(n)}
          className={`flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center gap-1 rounded-lg text-xs font-black ${valor === n ? "btn-3d" : "btn-3d-soft"}`}>
          <Star width={14} height={14} fill={valor >= n ? "currentColor" : "none"} strokeWidth={1.8} aria-hidden="true" />
          <span>{n}</span>
        </button>
      ))}
    </div>
  );
}
