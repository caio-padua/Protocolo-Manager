-- Reversão sem apagar dado: o livro fica guardado com outro nome e o gatilho de proteção sai de cena junto com a tabela renomeada.
ALTER TABLE IF EXISTS odonto4d_resultados RENAME TO odonto4d_resultados_desativada;
