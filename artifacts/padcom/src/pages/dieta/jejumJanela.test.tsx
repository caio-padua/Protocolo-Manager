import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  dentroDaJanela,
  estaForaDaJanelaJejum,
  HorarioRefeicaoInput,
  mensagemForaJanelaJejum,
} from "./jejumJanela";

describe("jejumJanela", () => {
  it("valida horários dentro e fora da janela diurna de jejum", () => {
    expect(dentroDaJanela("12:00", "12:00", "20:00")).toBe(true);
    expect(dentroDaJanela("16:30", "12:00", "20:00")).toBe(true);
    expect(dentroDaJanela("20:00", "12:00", "20:00")).toBe(true);
    expect(dentroDaJanela("08:00", "12:00", "20:00")).toBe(false);
    expect(dentroDaJanela("11:59", "12:00", "20:00")).toBe(false);
    expect(dentroDaJanela("20:01", "12:00", "20:00")).toBe(false);
  });

  it("valida janela que cruza meia-noite", () => {
    expect(dentroDaJanela("21:00", "20:00", "04:00")).toBe(true);
    expect(dentroDaJanela("02:30", "20:00", "04:00")).toBe(true);
    expect(dentroDaJanela("12:00", "20:00", "04:00")).toBe(false);
  });

  it("só marca fora da janela quando o jejum está ativo e o horário foi preenchido", () => {
    expect(estaForaDaJanelaJejum(false, "08:00", "12:00", "20:00")).toBe(false);
    expect(estaForaDaJanelaJejum(true, "", "12:00", "20:00")).toBe(false);
    expect(estaForaDaJanelaJejum(true, "13:00", "12:00", "20:00")).toBe(false);
    expect(estaForaDaJanelaJejum(true, "08:00", "12:00", "20:00")).toBe(true);
  });

  it("exibe borda âmbar, aria-invalid e ícone de alerta quando o horário editado sai da janela", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <HorarioRefeicaoInput
          horario="08:00"
          foraJanela={true}
          janelaIni="12:00"
          janelaFim="20:00"
          onChange={vi.fn()}
        />
      </TooltipProvider>,
    );

    const avisoEsperado = mensagemForaJanelaJejum("12:00", "20:00");
    expect(html).toContain("!border-amber-500");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(`title="${avisoEsperado}"`);
    expect(html).toContain(`aria-label="${avisoEsperado}"`);
    expect(html).toContain("<svg");
  });

  it("não exibe alerta visual quando o horário está dentro da janela", () => {
    const html = renderToStaticMarkup(
      <TooltipProvider>
        <HorarioRefeicaoInput
          horario="13:00"
          foraJanela={false}
          janelaIni="12:00"
          janelaFim="20:00"
          onChange={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(html).not.toContain("!border-amber-500");
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("Fora da janela de jejum");
    expect(html).not.toContain("<svg");
  });
});
