import { test, expect } from "@playwright/test";

// Monta somente o componente real no Vite. Rede inteiramente sintética:
// não autentica no servidor, não lê identidades reais nem cria envelopes.
for (const width of [1280, 390]) {
  for (const dark of [false, true]) {
    test(`saúde do médico: ausente, configurado e indisponível (${width}, ${dark ? "escuro" : "claro"})`, async ({ page }) => {
      page.on("pageerror", error => console.error(error.message));
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => localStorage.setItem("padcom_collab_token", "sintetico-sem-validade"));
      let estado = "incompleto";
      await page.route("**/api/**", async route => {
        const url = new URL(route.request().url());
        const body = url.pathname === "/api/collaborator/me"
          ? { professional: { id: 999999, name: "Operador Sintético", isPlatformOwner: true } }
          : url.pathname === "/api/settings/governanca" ? { matriz: {} }
          : {
            aguardandoReenvioReal: 2, bloqueados: 0,
            medicoSignatario: { estado, camposAusentes: estado === "incompleto" ? ["Nome", "CPF", "E-mail"] : [] },
          };
        await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
      });
      await page.route("**/__e2e-medico", route => route.fulfill({
        contentType: "text/html",
        body: `<html class="${dark ? "dark" : ""}"><body><div id="root" style="max-width:760px;padding:16px"></div>
          <script type="module">
            import RefreshRuntime from '/@react-refresh';
            RefreshRuntime.injectIntoGlobalHook(window);
            window.$RefreshReg$ = () => {};
            window.$RefreshSig$ = () => type => type;
            window.__vite_plugin_react_preamble_installed__ = true;
            const { default: React } = await import('/node_modules/.vite/deps/react.js');
            const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
            await import('/src/index.css');
            const { AssinaturasFallbackSaude } = await import('/src/pages/agentes/AssinaturasFallbackSaude.tsx');
            ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(AssinaturasFallbackSaude));
          </script></body></html>`,
      }));
      await page.goto("/__e2e-medico");
      await expect(page.getByRole("alert")).toContainText("Configuração incompleta: Nome, CPF, E-mail.");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/medico-saude-${width}-${dark ? "escuro" : "claro"}.png` });
      estado = "configurado";
      await page.reload();
      await expect(page.getByText("Dados configurados para incluir o médico", { exact: false })).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      estado = "indisponivel";
      await page.reload();
      await expect(page.getByRole("alert")).toContainText("Não foi possível verificar o médico no cofre");
    });
  }
}
