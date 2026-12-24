// Armazenamento privado padrão do módulo odontológico (Object Storage). Em testes, cada rota recebe um armazenamento em memória no lugar deste.
import { ObjectStorageService } from "../objectStorage";
import type { ArmazenamentoOdonto } from "./odonto-servico";

export function armazenamentoPadrao(): ArmazenamentoOdonto {
  const svc = new ObjectStorageService();
  return {
    gravar: async (caminho, bytes, tipo) => { await svc.savePrivateObject(caminho, bytes, tipo); },
    ler: (caminho) => svc.readPrivateObject(caminho),
  };
}
