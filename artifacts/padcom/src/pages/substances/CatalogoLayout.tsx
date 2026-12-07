import { createContext, useContext, useState, type ReactNode, type Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { PlacaTitulo } from "@/components/ui/placa-titulo";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TrilhoAbas } from "@/components/ui/trilho-abas";
import "./catalogo-layout.css";

/** Vocabulário único dos cadastros de substâncias e materiais. */
export function CatalogoRegistro({ nome, icon: Icon, etiquetas, descricao, indicadores, acoes, destaque, onDetalhes, children, registroRef, testId }: {
  nome: string; icon: LucideIcon; etiquetas: ReactNode; descricao?: ReactNode;
  indicadores: { rotulo: string; valor: ReactNode }[]; acoes: ReactNode; destaque?: ReactNode;
  onDetalhes?: () => void; children?: ReactNode; registroRef?: Ref<HTMLElement>; testId?: string;
}) {
  return <article ref={registroRef} className="panel-3d catalogo-registro scroll-mt-4" data-testid={testId}>
    <div className="catalogo-registro-resumo">
      <div className="catalogo-registro-cabecalho">
        <div className="catalogo-identidade">
          <div className="min-w-0">
            {onDetalhes
              ? <button type="button" className="catalogo-nome text-left" onClick={onDetalhes} aria-label={`Ver detalhes de ${nome}`}>{nome}</button>
              : <h3 className="catalogo-nome">{nome}</h3>}
            <div className="catalogo-etiquetas">{etiquetas}</div>
            {destaque && <div className="catalogo-avaliacao">{destaque}</div>}
          </div>
        </div>
        <div className="catalogo-acoes" data-testid="catalogo-acoes">{acoes}</div>
      </div>
      <p className="catalogo-descricao">{descricao || "—"}</p>
      <div className="concave-3d catalogo-indicadores">
        {indicadores.map(({ rotulo, valor }) => <div key={rotulo} className="min-w-0">
          <span className="catalogo-rotulo">{rotulo}</span><div className="catalogo-valor">{valor ?? "—"}</div>
        </div>)}
      </div>
    </div>
    {children}
  </article>;
}

export type GrupoCatalogo = "identificacao" | "apresentacao" | "informacoes" | "fornecedores";
const ContextoAbas = createContext<GrupoCatalogo | null>(null);
const ABAS = [
  { value: "identificacao", label: "Identificação", grupo: "cadastro" },
  { value: "apresentacao", label: "Apresentação", grupo: "cadastro" },
  { value: "informacoes", label: "Informações", grupo: "conteudo" },
  { value: "fornecedores", label: "Fornecedores", grupo: "comercial" },
];

export function CatalogoAbas({ children }: { children: ReactNode }) {
  const [aba, setAba] = useState<GrupoCatalogo>("identificacao");
  return <Tabs value={aba} onValueChange={(v) => setAba(v as GrupoCatalogo)} className="catalogo-abas">
    <TrilhoAbas itens={ABAS} rotulo="Seções do cadastro" testidPrefixo="catalogo-aba" />
    <ContextoAbas.Provider value={aba}><TabsContent value={aba} forceMount className="catalogo-abas-miolo">{children}</TabsContent></ContextoAbas.Provider>
  </Tabs>;
}

export function CatalogoSecao({ titulo, descricao, children, onActivate, grupo = "identificacao" }: {
  icon: LucideIcon; titulo: string; descricao?: string; children: ReactNode; onActivate?: () => void; grupo?: GrupoCatalogo;
}) {
  const aba = useContext(ContextoAbas);
  return <section className="catalogo-secao" hidden={aba !== null && aba !== grupo} data-catalogo-secao data-grupo={grupo} onFocusCapture={onActivate} onMouseDown={onActivate}>
    <header className="catalogo-secao-cabecalho">
      <h3><PlacaTitulo titulo={titulo} /></h3>{descricao && <p>{descricao}</p>}
    </header>
    <div className="catalogo-secao-conteudo">{children}</div>
  </section>;
}

export function CatalogoEditorCabecalho({ titulo, descricao }: { titulo: string; descricao: string; icon: LucideIcon }) {
  return <header className="catalogo-editor-cabecalho">
    <h2><PlacaTitulo titulo={titulo} /></h2><p>{descricao}</p>
  </header>;
}

export function CatalogoRodape({ children }: { children: ReactNode }) {
  return <footer className="catalogo-rodape">{children}</footer>;
}

export function CatalogoCategorias({ categorias, selecionada, onEscolher, rotulo }: {
  categorias: string[]; selecionada: string | null; onEscolher: (v: string | null) => void; rotulo: string;
}) {
  return <div className="catalogo-filtros" role="group" aria-label={rotulo}>
    {[null, ...categorias].map((c) => <button key={c ?? "__todas"} type="button" className={`min-h-11 shrink-0 px-3 text-xs ${selecionada === c ? "concave-3d" : "btn-3d-soft"}`}
      aria-pressed={selecionada === c} onClick={() => onEscolher(c)}>{c ?? "Todas"}</button>)}
  </div>;
}
