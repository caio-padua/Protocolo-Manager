import { describe, expect, it } from "vitest";
import { conferirIdentidade } from "./conferenciaIdentidade";

const base = { clienteNome: "Caio Henrique Fernandes Pádua", clienteCpf: "123.456.789-09", clienteNascimento: "1980-05-10" };

describe("conferirIdentidade", () => {
  it("confirma por nome completo quando o arquivo não traz CPF", () => {
    const r = conferirIdentidade({ ...base, nomesArquivos: ["26.11.28 ESCANEAMENTO ARCADA SUPERIOR CAIO HENRIQUE FERNANDES PÁDUA.STL"] });
    expect(r.status).toBe("confirmado");
    expect(r.cpfNoArquivo).toBeNull();
  });
  it("não confirma nome parcial", () => {
    expect(conferirIdentidade({ ...base, nomesArquivos: ["CAIO_HENRIQUE_FERNANDES.zip"] }).status).toBe("nao_confirmado");
  });
  it("não confirma outro nome", () => {
    expect(conferirIdentidade({ ...base, nomesArquivos: ["MARIA SOUZA SUPERIOR.STL"] }).status).toBe("nao_confirmado");
  });
  it("CPF divergente reprova mesmo com nome igual", () => {
    const r = conferirIdentidade({ ...base, nomesArquivos: ["CAIO HENRIQUE FERNANDES PADUA 111.444.777-35.STL"] });
    expect(r.status).toBe("nao_confirmado");
  });
  it("CPF igual confirma e é mostrado", () => {
    const r = conferirIdentidade({ ...base, nomesArquivos: ["CAIO HENRIQUE FERNANDES PADUA 12345678909.STL"] });
    expect(r.status).toBe("confirmado");
    expect(r.cpfNoArquivo).toBe("123.456.789-09");
  });
  it("carimbo de hora não vira CPF nem data", () => {
    const r = conferirIdentidade({ ...base, nomesArquivos: ["19555_1795810357523_CAIO HENRIQUE FERNANDES PADUA.zip"] });
    expect(r.status).toBe("confirmado");
    expect(r.cpfNoArquivo).toBeNull();
  });
  it("sem arquivo", () => {
    expect(conferirIdentidade({ ...base, nomesArquivos: [] }).status).toBe("sem_arquivo");
  });
});
