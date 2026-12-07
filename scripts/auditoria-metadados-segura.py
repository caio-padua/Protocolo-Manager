#!/usr/bin/env python3
"""Somente leitura; PDFs, exportações, certificados e configurações não são abertos."""
import collections
import hashlib
import json
import pathlib
import re
import subprocess

EXTENSOES_FONTE = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"}
CERTIFICADOS = {".pfx", ".p12", ".pem", ".key", ".crt", ".cer"}
REGRAS = {
    "possivel_chave_github": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9_]{30,255}|github_pat_[A-Za-z0-9_]{50,255})\b"),
    "possivel_chave_aws": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "possivel_chave_stripe": re.compile(r"\b[rs]k_(?:live|test)_[A-Za-z0-9]{20,}\b"),
    "possivel_chave_slack": re.compile(r"\bxox[baprs]-[0-9A-Za-z-]{20,}\b"),
    "possivel_chave_telegram": re.compile(r"\b[0-9]{8,12}:[A-Za-z0-9_-]{30,50}\b"),
    "possivel_chave_privada": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
}


def fonte_permitida(relativo):
    partes = relativo.parts
    return relativo.suffix.lower() in EXTENSOES_FONTE and (
        (len(partes) >= 4 and partes[0] in {"artifacts", "lib"} and partes[2] in {"src", "scripts"})
        or (len(partes) >= 2 and partes[0] == "scripts")
    )


def auditar(raiz, nomes):
    contagens = collections.Counter()
    suspeitas = []
    for nome in filter(None, nomes):
        relativo = pathlib.PurePosixPath(nome)
        # Rejeitar caminhos fora da raiz antes de qualquer operação sobre arquivos.
        if relativo.is_absolute() or ".." in relativo.parts:
            contagens["caminhos_recusados"] += 1
            continue
        sufixo = relativo.suffix.lower()
        if sufixo == ".pdf":
            contagens["pdfs_versionados"] += 1
            if len(relativo.parts) == 1:
                contagens["pdfs_na_raiz"] += 1
            continue
        if sufixo in CERTIFICADOS:
            contagens["artefatos_criptograficos_classificacao_pendente"] += 1
            continue
        if relativo.name == ".env" or relativo.name.startswith(".env."):
            contagens["configuracoes_env_apenas_metadados"] += 1
            continue
        if sufixo == ".sql":
            contagens["sql_apenas_metadados"] += 1
            continue
        if not fonte_permitida(relativo):
            continue
        arquivo = raiz / nome
        if any(p.is_symlink() for p in [arquivo, *arquivo.parents] if p != raiz.parent) or not arquivo.is_file():
            contagens["fontes_nao_abertas"] += 1
            continue
        try:
            texto = arquivo.read_text(encoding="utf-8")
        except (UnicodeError, OSError):
            contagens["fontes_nao_abertas"] += 1
            continue
        contagens["fontes_verificadas"] += 1
        for regra, padrao in REGRAS.items():
            for match in padrao.finditer(texto):
                suspeitas.append({
                    "arquivo_id": hashlib.sha256(nome.encode()).hexdigest()[:16],
                    "extensao": sufixo,
                    "linha": texto.count("\n", 0, match.start()) + 1,
                    "regra": regra,
                    "confirmado_como_credencial_real": False,
                })
    return {
        "modo": "somente_leitura",
        "pdfs_abertos": 0,
        "nomes_de_documentos_divulgados": False,
        "historico_completo_verificado": False,
        "limites": "Padrões selecionados em fontes versionadas; não prova ausência de segredos; não lê exportações ou configurações.",
        "contagens": dict(contagens),
        "suspeitas_por_regra": dict(collections.Counter(s["regra"] for s in suspeitas)),
        "suspeitas_redigidas": suspeitas,
    }


if __name__ == "__main__":
    raiz = pathlib.Path(__file__).resolve().parent.parent
    nomes = subprocess.check_output(["git", "ls-files", "-z"], cwd=raiz).decode().split("\0")
    print(json.dumps(auditar(raiz, nomes), ensure_ascii=False, indent=2))
