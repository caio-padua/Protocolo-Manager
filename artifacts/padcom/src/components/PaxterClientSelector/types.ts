/**
 * PaxterClientSelector — tipos públicos compartilhados entre os módulos.
 */

export interface PaxterClientOption {
  id: number;
  name: string;
  cpf?: string | null;
  phone?: string | null;
  /** URL da foto do cliente (object-storage). Exibida como mini-avatar no trigger e na lista. */
  photoUrl?: string | null;
  status?: string | null;
  deletedAt?: string | null;
  /**
   * Linha de apoio opcional (ex.: categoria e clínicas de um colaborador). Quando presente, substitui o CPF na
   * linha e no trigger, e também entra na busca por texto. Telas de cliente não usam: nada muda para elas.
   */
  detail?: string | null;
}

export interface PaxterClientSelectorProps {
  /** Lista local de clientes (modo client-side). Omita ao usar serverSearch. */
  clientes?: PaxterClientOption[];

  /** Quando true, busca via GET /api/clients?search=...&limit=20 (debounce 300ms, mín. 2 chars). */
  serverSearch?: boolean;

  /** ID do cliente selecionado (controlado pelo pai). */
  value: number | null;

  /** Chamado com o novo ID ao selecionar, ou null ao limpar. */
  onChange: (id: number | null) => void;

  /**
   * "popover" (padrão) — trigger button + popover com barra A–Z.
   * "search" — input sempre visível + dropdown (para cabeçalhos compactos).
   */
  variant?: "popover" | "search";

  /** Texto exibido quando nenhum cliente está selecionado. */
  placeholder?: string;

  /**
   * Se fornecido, exibe uma primeira opção com esse texto que define value=null.
   * Útil para telas de filtro ("Todos os clientes").
   */
  allOptionLabel?: string;

  /** Texto do campo de busca dentro da lista. Padrão: "Buscar por nome, CPF ou telefone…". */
  searchPlaceholder?: string;

  /** Texto quando a busca não encontra ninguém. Padrão: "Nenhum cliente encontrado.". */
  emptyLabel?: string;

  /** Avisa o texto digitado pelo usuário no campo de busca (opcional; permite filtrar também a lista da tela). */
  onSearchChange?: (texto: string) => void;

  /** Esconde o segundo campo de busca de dentro da lista (variante "search" já tem o campo no topo). */
  hideInnerSearch?: boolean;

  /** Visual do campo na variante "search" para fundo claro (o padrão é para cabeçalhos escuros). */
  inputClassName?: string;

  /** Desabilita o seletor. */
  disabled?: boolean;

  /** Classe CSS extra para o elemento raiz. */
  className?: string;
}
