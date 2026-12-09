import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function toMin(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function dentroDaJanela(hora: string, ini: string, fim: string): boolean {
  const h = toMin(hora);
  const i = toMin(ini);
  const f = toMin(fim);
  if (h === null || i === null || f === null) return true;
  if (i === f) return true;
  return i < f ? h >= i && h <= f : h >= i || h <= f;
}

export function estaForaDaJanelaJejum(
  jejumAtivo: boolean,
  horario: string,
  janelaIni: string,
  janelaFim: string,
): boolean {
  return jejumAtivo && horario ? !dentroDaJanela(horario, janelaIni, janelaFim) : false;
}

export function mensagemForaJanelaJejum(janelaIni: string, janelaFim: string): string {
  return `Fora da janela de jejum (${janelaIni}–${janelaFim})`;
}

interface HorarioRefeicaoInputProps {
  horario: string;
  foraJanela: boolean;
  janelaIni: string;
  janelaFim: string;
  onChange: (novoHorario: string) => void;
}

export function HorarioRefeicaoInput({
  horario,
  foraJanela,
  janelaIni,
  janelaFim,
  onChange,
}: HorarioRefeicaoInputProps) {
  const aviso = foraJanela ? mensagemForaJanelaJejum(janelaIni, janelaFim) : undefined;

  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="time"
        value={horario}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={foraJanela || undefined}
        title={aviso}
        className={`field-engraved h-8 w-[96px] text-xs ${
          foraJanela
            ? "!border-amber-500 ring-2 ring-amber-500/35 text-amber-900 dark:text-amber-200"
            : ""
        }`}
      />
      {foraJanela && aviso && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              role="img"
              tabIndex={0}
              aria-label={aviso}
              title={aviso}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            className="bg-amber-950 text-amber-50 border border-amber-500/40"
          >
            {aviso}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
