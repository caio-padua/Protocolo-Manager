// Gera a prévia HTML autônoma (sem script, sem recurso remoto) a partir dos dados REAIS do banco de desenvolvimento (perfis sintéticos).
import { writeFileSync } from "node:fs";
const B = process.env.PM_API ?? "http://127.0.0.1/api";
const j = async (u, o) => (await fetch(B + u, o)).json();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const { perfis, clinicas } = await j("/pax-member/homologacao/perfis");
let cards = "";
for (const p of perfis) {
  const { token } = await j("/pax-member/homologacao/entrar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ perfil: p.chave }) });
  const r = await j("/area-paciente/pax-member/cadastro-progressivo", { headers: { Authorization: `Bearer ${token}` } });
  const sec = r.secoes.map((s) => `<li>${esc(s.id)}: ${s.completa ? "completa" : "falta " + esc(s.faltando.join(", "))}</li>`).join("");
  const aut = r.autorizacoes.map((a) => `<li>${esc(a.empresa)} · ${esc(a.campo)} · <b>${esc(a.estado)}</b></li>`).join("") || "<li>Nenhuma autorização.</li>";
  const lei = [];
  for (const c of clinicas) { const x = await (await fetch(`${B}/pax-member/homologacao/profissional/leitura?perfil=${p.chave}&clinica=${c.chave}`)).json();
    lei.push(`<li>${esc(c.nome)}: ${x.error ? "NEGADO (" + esc(x.error) + ")" : x.itens.length ? x.itens.map((i) => `${esc(i.campo)}=${esc(i.valor)} ${esc(i.unidade)}`).join("; ") : "nenhum campo liberado"}</li>`); }
  cards += `<section><h2>${esc(p.nome)}</h2><p class=d>${esc(p.descricao)}</p><h3>Etapas do cadastro</h3><ul>${sec}</ul><h3>Autorizações do titular</h3><ul>${aut}</ul><h3>O que cada clínica consegue ler</h3><ul>${lei.join("")}</ul></section>`;
}
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PM-MED-01 prévia privada</title><style>body{font:16px/1.5 Georgia,serif;margin:0;padding:16px;background:#f6f3ec;color:#14243d}main{max-width:900px;margin:auto}h1{font-size:1.4rem}section{background:#fff;border:1px solid #c9b78a;border-radius:8px;padding:12px 16px;margin:12px 0}h2{margin:0}h3{font-size:.8rem;text-transform:uppercase;letter-spacing:.08em;margin:10px 0 2px}.d{margin:0;color:#555}.aviso{background:#14243d;color:#fff;padding:8px 12px;border-radius:6px;font-size:.85rem}</style></head><body><main><p class=aviso>PRÉVIA PRIVADA · DADOS SINTÉTICOS · sem link público · gerada em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p><h1>PAX Member: cadastro progressivo e autorização por campo</h1>${cards}</main></body></html>`;
writeFileSync("docs/auditoria/pm-med-01/previa-pm-med-01.html", html);
console.log("bytes", Buffer.byteLength(html));
