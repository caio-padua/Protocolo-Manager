import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { responderDesafio, assinaturaValida, extrairEventos, dentroDaJanela } from "../lib/instagram-webhook";

const corpo = (m: object) => ({ object: "instagram", entry: [{ id: "CLINICA1", messaging: [m] }] });

describe("Instagram: desafio e assinatura", () => {
  it("aceita só com modo, token e desafio corretos", () => {
    expect(responderDesafio({ "hub.mode": "subscribe", "hub.verify_token": "t", "hub.challenge": "123" }, "t")).toEqual({ ok: true, challenge: "123" });
    expect(responderDesafio({ "hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "123" }, "t").ok).toBe(false);
    expect(responderDesafio({ "hub.mode": "subscribe", "hub.verify_token": "", "hub.challenge": "1" }, "").ok).toBe(false);
  });
  it("valida HMAC do corpo bruto e recusa alteração", () => {
    const raw = JSON.stringify({ a: 1 });
    const h = "sha256=" + createHmac("sha256", "seg").update(raw).digest("hex");
    expect(assinaturaValida(raw, h, "seg")).toBe(true);
    expect(assinaturaValida(raw + " ", h, "seg")).toBe(false);
    expect(assinaturaValida(raw, undefined, "seg")).toBe(false);
    expect(assinaturaValida(raw, h, "")).toBe(false);
  });
});

describe("Instagram: eventos", () => {
  it("texto: chave por mid (reentrega gera a mesma chave) e conta da clínica como destino", () => {
    const m = { sender: { id: "U1" }, recipient: { id: "CLINICA1" }, timestamp: 1, message: { mid: "m1", text: "oi" } };
    const a = extrairEventos(corpo(m)), b = extrairEventos(corpo(m));
    expect(a[0].chaveEvento).toBe(b[0].chaveEvento);
    expect(a[0]).toMatchObject({ tipo: "texto", contaInstagramId: "CLINICA1", remetenteIgsid: "U1", texto: "oi" });
  });
  it("resposta a story, anexo e eco", () => {
    const st = extrairEventos(corpo({ sender: { id: "U1" }, recipient: { id: "CLINICA1" }, message: { mid: "m2", text: "quero", reply_to: { story: { id: "S1", url: "u" } } } }))[0];
    expect(st.tipo).toBe("resposta_story"); expect(st.referencia?.storyId).toBe("S1");
    const an = extrairEventos(corpo({ sender: { id: "U1" }, recipient: { id: "CLINICA1" }, message: { mid: "m3", attachments: [{ type: "image", payload: { url: "x" } }] } }))[0];
    expect(an.tipo).toBe("anexo");
    const eco = extrairEventos(corpo({ sender: { id: "CLINICA1" }, recipient: { id: "U1" }, message: { mid: "m4", text: "r", is_echo: true } }))[0];
    expect(eco).toMatchObject({ tipo: "eco", contaInstagramId: "CLINICA1", remetenteIgsid: "U1" });
  });
  it("corpo estranho não gera evento", () => {
    expect(extrairEventos({ object: "page" })).toEqual([]);
    expect(extrairEventos(null)).toEqual([]);
  });
  it("janela de 24 horas", () => {
    const ag = new Date("2026-12-05T12:00:00Z");
    expect(dentroDaJanela(new Date("2026-12-04T13:00:00Z"), ag)).toBe(true);
    expect(dentroDaJanela(new Date("2026-12-04T11:00:00Z"), ag)).toBe(false);
    expect(dentroDaJanela(null, ag)).toBe(false);
  });
});

import { extrairComentarios, decidirRespostaPrivada, type CampanhaInstagram } from "../lib/instagram-webhook";
describe("Instagram: funil comentário -> resposta privada", () => {
  const ev = (texto: string, extra: object = {}) => ({ object: "instagram", entry: [{ id: "C1", time: 1796000000, changes: [{ field: "comments", value: { id: "k1", text: texto, from: { id: "U1" }, media: { id: "M1" }, ...extra } }] }] });
  const camp: CampanhaInstagram = { id: 1, ativa: true, contaInstagramId: "C1", mediaId: "M1", palavrasChave: ["EU QUERO"], inicio: null, fim: null, limiteEnvios: 2, enviados: 0 };
  const agora = new Date(1796000000 * 1000 + 3600e3);
  const c = () => extrairComentarios(ev("Eu quero!!"))[0];
  it("extrai comentário e ignora resposta a comentário e comentário da própria clínica", () => {
    expect(c()).toMatchObject({ chaveEvento: "igc:k1", contaInstagramId: "C1", comentarioId: "k1", mediaId: "M1" });
    expect(extrairComentarios(ev("x", { parent_id: "p" }))).toEqual([]);
    expect(extrairComentarios(ev("x", { from: { id: "C1" } }))).toEqual([]);
  });
  it("autoriza só com palavra-chave (sem acento, sem pontuação)", () => {
    expect(decidirRespostaPrivada(c(), camp, agora, false)).toEqual({ enviar: true });
    expect(decidirRespostaPrivada(extrairComentarios(ev("lindo!"))[0], camp, agora, false)).toEqual({ enviar: false, motivo: "sem_palavra_chave" });
  });
  it("recusa duplicado, outra mídia, outra conta, inativa, vigência, limite e 7 dias", () => {
    expect(decidirRespostaPrivada(c(), camp, agora, true)).toMatchObject({ motivo: "comentario_ja_respondido" });
    expect(decidirRespostaPrivada(c(), { ...camp, mediaId: "M2" }, agora, false)).toMatchObject({ motivo: "outra_midia" });
    expect(decidirRespostaPrivada(c(), { ...camp, contaInstagramId: "C2" }, agora, false)).toMatchObject({ motivo: "outra_conta" });
    expect(decidirRespostaPrivada(c(), { ...camp, ativa: false }, agora, false)).toMatchObject({ motivo: "campanha_inativa" });
    expect(decidirRespostaPrivada(c(), { ...camp, fim: new Date(1796000000 * 1000) }, agora, false)).toMatchObject({ motivo: "fora_da_vigencia" });
    expect(decidirRespostaPrivada(c(), { ...camp, enviados: 2 }, agora, false)).toMatchObject({ motivo: "limite_atingido" });
    expect(decidirRespostaPrivada(c(), camp, new Date(1796000000 * 1000 + 8 * 86400e3), false)).toMatchObject({ motivo: "prazo_de_7_dias_expirado" });
  });
});
