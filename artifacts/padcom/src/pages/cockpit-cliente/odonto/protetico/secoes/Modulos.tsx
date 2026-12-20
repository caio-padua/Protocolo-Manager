// Módulos: catálogo vindo do banco, com o estado da assinatura e da permissão do perfil. Também guarda os atalhos do cockpit.
import { useState } from "react";
import { Box, Lock } from "lucide-react";
import { Cartao, Selo, Vazio, textoMotivo, type SecaoProps } from "../proteticoUi";
import { EditorAtalhos } from "./EditorAtalhos";

export function Modulos({ panorama: p, somenteLeitura, empresaRef }: SecaoProps) {
  const [aberto, setAberto] = useState<string | null>(null);
  const sel = p.modulos.find((m) => m.chave === aberto);
  return (
    <div className="flex flex-col gap-3" data-testid="secao-modulos">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Ferramentas do laboratório</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Módulos</h2>
        <p className="text-sm text-muted-foreground">Cada módulo depende da assinatura do laboratório e da permissão do seu perfil.</p></div>
      {p.modulos.length === 0 ? <Vazio>Nenhum módulo cadastrado.</Vazio> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {p.modulos.map((m) => (
            <li key={m.chave} data-testid={`modulo-${m.chave}`} data-estado={m.estado} className="panel-3d-sub flex flex-col gap-2 p-3 text-xs">
              <div className="flex items-center justify-between"><span className="concave-3d flex h-9 w-9 items-center justify-center text-primary">{m.liberado ? <Box className="h-4 w-4" /> : <Lock className="h-4 w-4" />}</span>
                <Selo tom={m.liberado ? "ok" : m.motivo === "sem_permissao" ? "atencao" : "neutro"}>{m.liberado ? "Liberado" : textoMotivo(m.motivo)}</Selo></div>
              <h3 className="text-sm font-black">{m.nome}</h3>
              <p className="text-muted-foreground">{m.descricao}</p>
              <button type="button" className="btn-3d-soft px-3 py-1.5 text-[11px] font-black uppercase" onClick={() => setAberto(aberto === m.chave ? null : m.chave)}>{m.liberado ? "Ver recursos" : "Ver detalhes"}</button>
            </li>
          ))}
        </ul>
      )}
      {sel && (
        <Cartao titulo={sel.nome} testid="detalhe-modulo">
          <p className="text-xs">{sel.descricao}</p>
          <p className="text-[11px] text-muted-foreground" data-testid="detalhe-modulo-situacao">{sel.liberado ? "Este módulo está liberado para o seu perfil." : sel.motivo === "sem_permissao" ? "Este módulo está contratado, mas o seu perfil não tem permissão para usá-lo." : "Este módulo não está contratado pelo laboratório."}</p>
        </Cartao>
      )}
      <EditorAtalhos panorama={p} somenteLeitura={somenteLeitura} empresaRef={empresaRef} />
    </div>
  );
}
