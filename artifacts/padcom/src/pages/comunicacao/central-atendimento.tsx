import { useState } from "react";
import { BookOpenCheck, Headset, MessageSquareText } from "lucide-react";
import { ConsoleShell } from "./_shared";
import { DuvidasOrientacoesConteudo } from "./duvidas-orientacoes";
import { FrasesAssistente } from "./frases-assistente";
import "../cadastros/locais/locais.css";

// Central de Atendimento de Mensagens: reune, sem perder nada, as telas "Dúvidas e Orientações"
// (biblioteca aprovada, atendimento humano, entregas, lacunas) e "Frases do Assistente"
// (textos automáticos, perguntas aprendidas, modelos de comunicação).
type Aba = "orientacoes" | "frases";

const ABAS: Array<{ id: Aba; titulo: string; ajuda: string; icon: typeof Headset }> = [
  { id: "orientacoes", titulo: "Orientações e atendimento", ajuda: "Biblioteca aprovada, conversas com a equipe, entregas e lacunas", icon: BookOpenCheck },
  { id: "frases", titulo: "Frases e aprendizado", ajuda: "Textos automáticos, perguntas aprendidas e modelos", icon: MessageSquareText },
];

export default function CentralAtendimento() {
  const [aba, setAba] = useState<Aba>("orientacoes");
  return (
    <ConsoleShell
      icon={Headset}
      title="Central de Atendimento de Mensagens"
      subtitle="Tudo do atendimento por WhatsApp e Telegram em um só lugar: o que o assistente sabe, o que responde e o que aprende"
    >
      <nav role="tablist" aria-label="Seções da central" className="concave-3d grid gap-2 p-2 sm:grid-cols-2">
        {ABAS.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={aba === a.id}
              aria-pressed={aba === a.id}
              onClick={() => setAba(a.id)}
              data-testid={`central-aba-${a.id}`}
              className="bevel-3d pax-escolha flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-[12px] font-black uppercase tracking-wide">{a.titulo}</span>
                <span className="block text-[11px] font-medium normal-case tracking-normal">{a.ajuda}</span>
              </span>
            </button>
          );
        })}
      </nav>
      {aba === "orientacoes" ? <DuvidasOrientacoesConteudo /> : <FrasesAssistente />}
    </ConsoleShell>
  );
}
