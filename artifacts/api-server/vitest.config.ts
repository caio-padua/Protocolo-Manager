import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // O motor geométrico do DRESTEVES vive em padcom/src/motor-dresteves (cópia literal) e importa por "@/motor-dresteves/...".
  resolve: { alias: { "@/motor-dresteves": path.resolve(__dirname, "../padcom/src/motor-dresteves") } },
  test: {
    // Apenas os testes do api-server — não contamina outros pacotes
    include: ["src/tests/**/*.test.ts"],
    environment: "node",
    // Sem cobertura de código por padrão (evita dependências extras)
    coverage: { enabled: false },
  },
});
