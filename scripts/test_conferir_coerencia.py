# -*- coding: utf-8 -*-
import os, subprocess, sys, tempfile, unittest

import openpyxl

SCRIPT = os.path.join(os.path.dirname(__file__), "conferir_coerencia.py")


def rodar(estados):
    with tempfile.TemporaryDirectory() as d:
        caminho = os.path.join(d, "fila.xlsx")
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "LINHA DE PRODUCAO"
        for i, e in enumerate(estados):
            r = 5 + i
            ws.cell(r, 1, i + 1)
            ws.cell(r, 2, "item%d" % (i + 1))
            ws.cell(r, 4, "A")
            ws.cell(r, 5, "—")
            ws.cell(r, 6, e)
        wb.save(caminho)
        return subprocess.run([sys.executable, SCRIPT, caminho],
                              capture_output=True, text=True)


class ConferirCoerencia(unittest.TestCase):
    def test_coerente_sai_0(self):
        r = rodar(["CONCLUIDO", "A FAZER"])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_estado_vazio_sai_1_e_identifica_item(self):
        for vazio in (None, "", "   "):
            r = rodar(["CONCLUIDO", vazio])
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("item 2", r.stdout)
            self.assertIn("VAZIO", r.stdout)
            self.assertIn("CONCLUIDO, A FAZER, AGUARDANDO", r.stdout)

    def test_estado_desconhecido_sai_1_e_lista_validos(self):
        for ruim in ("CONCLUÍDO", "EM ANDAMENTO"):
            r = rodar([ruim, "A FAZER"])
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("item 1", r.stdout)
            self.assertIn("desconhecido '%s'" % ruim, r.stdout)
            self.assertIn("CONCLUIDO, A FAZER, AGUARDANDO", r.stdout)


if __name__ == "__main__":
    unittest.main()
