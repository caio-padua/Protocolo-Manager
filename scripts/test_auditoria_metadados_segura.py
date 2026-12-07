"""Prova sintética da barreira de leitura, sem criar ou abrir documentos reais."""
import importlib.util
import json
import pathlib
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location("auditoria_segura", pathlib.Path(__file__).with_name("auditoria-metadados-segura.py"))
auditoria = importlib.util.module_from_spec(spec)
spec.loader.exec_module(auditoria)


class BarreiraLeitura(unittest.TestCase):
    def executar(self, nomes, texto="const valor = 1;"):
        with mock.patch.object(pathlib.Path, "is_file", return_value=True), \
                mock.patch.object(pathlib.Path, "is_symlink", return_value=False), \
                mock.patch.object(pathlib.Path, "read_text", return_value=texto) as leitura:
            resultado = auditoria.auditar(pathlib.Path("/workspace-sintetico"), nomes)
            return resultado, leitura.call_count

    def test_documentos_exportacoes_configuracoes_nao_sao_abertos(self):
        resultado, abertas = self.executar([
            "SINTETICO.pdf", "artifacts/api-server/src/SINTETICO.PDF",
            "exportacao.sql", "artifacts/api-server/src/backup.sql",
            "artifacts/api-server/src/credentials.json", ".env", ".env.example",
            "certificado.pfx", "chave.key", "artifacts/api-server/src/exemplo.ts",
        ])
        self.assertEqual(abertas, 1)
        self.assertEqual(resultado["contagens"]["pdfs_versionados"], 2)
        self.assertEqual(resultado["pdfs_abertos"], 0)

    def test_fonte_fora_do_escopo_e_caminho_relativo_hostil_nao_sao_abertos(self):
        _, abertas = self.executar(["exportacao.js", "../scripts/exemplo.ts", "/scripts/exemplo.ts"])
        self.assertEqual(abertas, 0)

    def test_achado_nao_expoe_valor_nem_nome_do_arquivo(self):
        segredo_sintetico = "123456789:" + "a1" * 20
        nome = "artifacts/api-server/src/exemplo.ts"
        resultado, abertas = self.executar([nome], f'const valor = "{segredo_sintetico}";')
        serializado = json.dumps(resultado)
        self.assertEqual(abertas, 1)
        self.assertEqual(len(resultado["suspeitas_redigidas"]), 1)
        self.assertNotIn(segredo_sintetico, serializado)
        self.assertNotIn(nome, serializado)


if __name__ == "__main__":
    unittest.main()
