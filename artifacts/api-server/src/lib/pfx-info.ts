import forge from "node-forge";

export interface PfxInfo {
  titular: string;          // nome do titular (CN sem o documento)
  documento: string;        // só dígitos: CPF (11) ou CNPJ (14)
  tipo: "e-CPF" | "e-CNPJ";
  emissor: string;
  serial: string;
  inicio: string;           // AAAA-MM-DD
  validade: string;         // AAAA-MM-DD
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Abre o .pfx com a senha e lê os dados do certificado do titular. Devolve null se a senha/arquivo não abrirem. */
export function lerPfx(buffer: Buffer, password: string): PfxInfo | null {
  try {
    const asn1 = forge.asn1.fromDer(forge.util.binary.raw.encode(new Uint8Array(buffer)));
    const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, password);
    const bags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
    const certs = bags.map((b) => b.cert).filter((c): c is forge.pki.Certificate => Boolean(c));
    // certificado do titular = o que não é autoridade (emissor diferente do titular e sem CA=true)
    const folha = certs.find((c) => {
      const bc = c.getExtension("basicConstraints") as { cA?: boolean } | null;
      return !(bc && bc.cA);
    }) ?? certs[0];
    if (!folha) return null;
    const cn = String(folha.subject.getField("CN")?.value ?? "");
    const m = cn.match(/^(.*?)[:\s]*(\d{14}|\d{11})\s*$/);
    const documento = m ? m[2] : "";
    if (!documento) return null;
    return {
      titular: (m ? m[1] : cn).trim(),
      documento,
      tipo: documento.length === 14 ? "e-CNPJ" : "e-CPF",
      emissor: String(folha.issuer.getField("CN")?.value ?? "ICP-Brasil"),
      serial: folha.serialNumber.toUpperCase(),
      inicio: iso(folha.validity.notBefore),
      validade: iso(folha.validity.notAfter),
    };
  } catch { return null; }
}
