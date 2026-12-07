import { useMemo, useState, type ReactNode } from "react";
import {
  Activity, AlertTriangle, Beaker, Check, ChevronDown, Clock3, Ellipsis,
  FlaskConical, Package, Pencil, Plus, Search, Star, Syringe, Truck, X,
} from "lucide-react";
import "./_group.css";
import "./substancias-reforma.css";

type SupplierPrice = { fornecedor: string; marca: string; custo: string; menor?: boolean; maior?: boolean };
type Substance = {
  id: number;
  name: string;
  category: string;
  route: string;
  rating: number;
  blend: boolean;
  inactive: boolean;
  color: string;
  ampola: string;
  dose: string;
  interval: string;
  duration: string;
  stock: number;
  unit: string;
  suppliers: SupplierPrice[];
  note: string;
};

const initialSubstances: Substance[] = [
  {
    id: 1, name: "Tirzepatida", category: "Metabólica", route: "Subcutânea", rating: 5, blend: false, inactive: false, color: "#b68b3f",
    ampola: "R$ 428,00", dose: "2,5 mg", interval: "7 dias", duration: "20 min", stock: 8, unit: "un.",
    suppliers: [
      { fornecedor: "Vitta Pharma", marca: "TirzePen", custo: "R$ 386,40", menor: true },
      { fornecedor: "Essentia", marca: "Tirzepatida", custo: "R$ 412,00" },
      { fornecedor: "Oncofarma", marca: "Tirze 10 mg", custo: "R$ 449,90", maior: true },
    ],
    note: "Fracionamento conforme protocolo clínico. Manter refrigerada entre 2 °C e 8 °C.",
  },
  {
    id: 2, name: "Testosterona pellet", category: "Hormonal", route: "Implante", rating: 4, blend: false, inactive: false, color: "#65758a",
    ampola: "R$ 690,00", dose: "100 mg", interval: "180 dias", duration: "35 min", stock: 14, unit: "un.",
    suppliers: [
      { fornecedor: "Farmácia Artesanal", marca: "Pellet 100 mg", custo: "R$ 625,00", menor: true },
      { fornecedor: "Vitta Pharma", marca: "Testo Bio", custo: "R$ 671,50" },
      { fornecedor: "Magistral Sul", marca: "Testosterona", custo: "R$ 702,00", maior: true },
    ],
    note: "Implante subcutâneo. Conferir lote e validade antes do procedimento.",
  },
  {
    id: 3, name: "Coenzima Q10", category: "Mitocondrial", route: "Intramuscular", rating: 4, blend: true, inactive: false, color: "#7b8d72",
    ampola: "R$ 86,50", dose: "100 mg", interval: "14 dias", duration: "15 min", stock: 23, unit: "amp.",
    suppliers: [
      { fornecedor: "Essentia", marca: "CoQ10 100 mg", custo: "R$ 64,90", menor: true },
      { fornecedor: "Vitta Pharma", marca: "Ubiquinona", custo: "R$ 72,00" },
    ],
    note: "Composição em blend: CoQ10 + veículo lipossolúvel.",
  },
  {
  id: 4, name: "Acetil L-Carnitina", category: "Energia celular", route: "Intramuscular", rating: 3, blend: false, inactive: false, color: "#8c716c",
    ampola: "—", dose: "500 mg", interval: "—", duration: "15 min", stock: 0, unit: "amp.",
    suppliers: [
      { fornecedor: "Magistral Sul", marca: "ALCAR 500 mg", custo: "R$ 39,80", menor: true },
      { fornecedor: "Farmácia Artesanal", marca: "Acetil Carnitina", custo: "R$ 46,20", maior: true },
    ],
    note: "Cadastro desativado para revisão de disponibilidade junto aos fornecedores.",
  },
];

function Modal({ title, children, onClose, onSave }: { title: string; children: ReactNode; onClose: () => void; onSave: () => void }) {
  return (
    <div className="sr-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="sr-modal panel-3d" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sr-modal-head">
          <div><span className="sr-kicker">PAXMED · CADASTRO</span><h2>{title}</h2></div>
          <button className="sr-icon-button btn-3d-soft" onClick={onClose} aria-label="Fechar"><X size={17} /></button>
        </header>
        <div className="sr-modal-fields">{children}</div>
        <footer className="sr-modal-actions">
          <button className="btn-3d-soft sr-button" onClick={onClose}>Cancelar</button>
          <button className="btn-3d sr-button" onClick={onSave}><Check size={15} /> Salvar cadastro</button>
        </footer>
      </section>
    </div>
  );
}

function MetaCell({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className="sr-meta-cell">
      <span className="sr-meta-label">{label}</span>
      <span className={`sr-meta-value ${alert ? "is-low" : ""}`}>
        {alert && <AlertTriangle size={13} aria-hidden="true" />}{value || "—"}
      </span>
    </div>
  );
}

export function SubstanciasReforma() {
  const [tab, setTab] = useState<"substancias" | "insumos" | "fornecedores">("substancias");
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [items, setItems] = useState(initialSubstances);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [modal, setModal] = useState<"new" | "edit" | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftCategory, setDraftCategory] = useState("");
  const [draftRoute, setDraftRoute] = useState("");
  const [notice, setNotice] = useState("");

  const filtered = useMemo(() => items.filter((item) => (
    (showInactive || !item.inactive) &&
    `${item.name} ${item.category} ${item.route}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))
  )), [items, query, showInactive]);

  const openNew = () => {
    setEditing(null);
    setDraftName("");
    setDraftCategory("");
    setDraftRoute("");
    setModal("new");
  };

  const openEdit = (item: Substance) => {
    setEditing(item.id);
    setDraftName(item.name);
    setDraftCategory(item.category);
    setDraftRoute(item.route);
    setModal("edit");
    setMenu(null);
  };

  const saveDraft = () => {
    if (!draftName.trim()) {
      setNotice("Informe o nome da substância para salvar.");
      return;
    }
    if (modal === "edit" && editing !== null) {
      setItems((current) => current.map((item) => item.id === editing ? { ...item, name: draftName.trim(), category: draftCategory || "Sem categoria", route: draftRoute || "—" } : item));
      setNotice("Cadastro atualizado.");
    } else {
      const newItem: Substance = {
        id: Math.max(...items.map((item) => item.id), 0) + 1, name: draftName.trim(), category: draftCategory || "Sem categoria",
        route: draftRoute || "—", rating: 0, blend: false, inactive: false, color: "#8a784f", ampola: "—", dose: "—",
        interval: "—", duration: "—", stock: 0, unit: "un.", suppliers: [], note: "Complete os dados clínicos e comerciais deste cadastro.",
      };
      setItems((current) => [newItem, ...current]);
      setNotice("Substância incluída. Complete os dados clínicos e os fornecedores.");
    }
    setModal(null);
  };

  const toggleActive = (item: Substance) => {
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, inactive: !entry.inactive } : entry));
    setMenu(null);
    setNotice(item.inactive ? "Substância reativada." : "Substância desativada; os dados foram preservados.");
  };

  const tabs = [
    { id: "substancias" as const, label: "Substâncias", count: items.length, icon: Syringe },
    { id: "insumos" as const, label: "Insumos", count: 54, icon: Package },
    { id: "fornecedores" as const, label: "Fornecedores", count: null, icon: Truck },
  ];

  return (
    <main className="sr-page">
      <div className="sr-topline">
        <div className="sr-brand-mark"><span className="sr-brand-dot" /><span>PAXMED</span><i>CLÍNICA DE ENDOCRINOLOGIA</i></div>
        <div className="sr-top-status"><span className="paxter-led paxter-led-green" /> CADASTRO CLÍNICO <span className="sr-top-divider" /> ATUALIZADO AGORA</div>
      </div>

      <header className="sr-page-heading">
        <div>
          <div className="sr-eyebrow"><span>GESTÃO CLÍNICA</span><span className="sr-eyebrow-rule" /><span>CATÁLOGO</span></div>
          <h1>Substâncias e Fornecedores <em>— Cadastro</em></h1>
          <p>Uma visão clara de ativos, estoque e custo por fornecedor.</p>
        </div>
        <div className="sr-heading-index"><span>REGISTRO</span><strong>01 <small>/ 03</small></strong></div>
      </header>

      <nav className="sr-tabs" role="tablist" aria-label="Seções do cadastro">
        {tabs.map(({ id, label, count, icon: Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`sr-tab ${tab === id ? "is-active" : ""}`} onClick={() => setTab(id)}>
            <Icon size={16} /><span>{label}</span>{count !== null && <span className="sr-tab-count">{count}</span>}
          </button>
        ))}
      </nav>

      {tab === "substancias" ? (
        <>
          <section className="sr-toolbar panel-3d-sub" aria-label="Ferramentas de substâncias">
            <button type="button" className="btn-3d sr-button sr-new-button" onClick={openNew}><Plus size={16} /> Nova substância</button>
            <label className="sr-search field-engraved">
              <Search size={16} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar substância, categoria ou via..." aria-label="Buscar substância" />
              {query && <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca"><X size={14} /></button>}
            </label>
            <label className="sr-inactive concave-3d">
              <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
              <span className="sr-checkbox-face" aria-hidden="true">{showInactive && <Check size={11} />}</span>
              <span>Mostrar desativadas</span><b>01</b>
            </label>
          </section>
          {notice && <div className="sr-notice panel-3d-sub" role="status"><span className="paxter-led paxter-led-green" />{notice}<button type="button" onClick={() => setNotice("")}>Dispensar</button></div>}
          <div className="sr-list-heading">
            <div><span className="sr-section-eyebrow">CATÁLOGO ATIVO</span><h2>Substâncias cadastradas <span>{filtered.length.toString().padStart(2, "0")}</span></h2></div>
            <div className="sr-sort-note"><Activity size={14} /> ORDENADO POR RELEVÂNCIA</div>
          </div>

          {filtered.length > 0 ? (
            <div className="sr-card-list">
              {filtered.map((item, index) => (
                <article className={`sr-card panel-3d-sub ${item.inactive ? "is-inactive" : ""}`} key={item.id}>
                  <span className="sr-status-strip" style={{ backgroundColor: item.inactive ? "#9c736b" : item.color }} />
                  {index === 0 && (
                    <div className="sr-zone-guides" aria-hidden="true">
                      <span><b>1</b><i>CONTEXTO</i></span>
                      <span><b>2</b><i>IDENTIDADE</i></span>
                      <span><b>3</b><i>PARÂMETROS</i></span>
                      <span><b>4</b><i>FORNECEDORES</i></span>
                      <span><b>5</b><i>AÇÕES</i></span>
                    </div>
                  )}
                  <div className="sr-card-content">
                    {/* Zona 1 — faixa de contexto com altura fixa */}
                    <div className="sr-zone-one">
                      <span className="sr-category-icon bevel-3d" style={{ color: item.color }}><Beaker size={16} /></span>
                      <span className="sr-category-label">{item.category}</span>
                      <span className="sr-route-chip concave-3d"><Syringe size={12} />{item.route}</span>
                      <span className="sr-rating" aria-label={`Avaliação ${item.rating} de 5`}>
                        {Array.from({ length: 5 }, (_, star) => <Star key={star} size={13} fill={star < item.rating ? "currentColor" : "none"} className={star < item.rating ? "is-filled" : ""} />)}
                      </span>
                      <button className="sr-menu-trigger btn-3d-soft" type="button" aria-label={`Ações de ${item.name}`} aria-expanded={menu === item.id} onClick={() => setMenu(menu === item.id ? null : item.id)}><Ellipsis size={19} /></button>
                      {menu === item.id && (
                        <div className="sr-menu panel-3d-sub">
                          <button onClick={() => openEdit(item)}><Pencil size={14} /> Editar cadastro</button>
                          <button onClick={() => toggleActive(item)}><Activity size={14} />{item.inactive ? "Reativar" : "Desativar"}</button>
                        </div>
                      )}
                    </div>

                    {/* Zona 2 — nome em linha própria e três slots constantes */}
                    <div className="sr-zone-two">
                      <h3 title={item.name}>{item.name}</h3>
                      <div className="sr-badge-row">
                        <span className="sr-identity-badge concave-3d"><Syringe size={11} />{item.route}</span>
                        <span className={`sr-identity-badge concave-3d ${item.blend ? "is-tagged" : "is-empty"}`}>{item.blend ? "BLEND" : "—"}</span>
                        <span className={`sr-identity-badge concave-3d ${item.inactive ? "is-disabled" : "is-empty"}`}>{item.inactive ? "DESATIVADA" : "—"}</span>
                      </div>
                    </div>

                    {/* Zona 3 — cinco colunas funcionais fixas */}
                    <div className="sr-meta-grid">
                      <MetaCell label="Valor ampola" value={item.ampola} />
                      <MetaCell label="Dose padrão" value={item.dose} />
                      <MetaCell label="Intervalo" value={item.interval} />
                      <MetaCell label="Duração" value={item.duration} />
                      <MetaCell label="Estoque" value={`${item.stock} ${item.unit}`} alert={item.stock <= 10} />
                    </div>

                    {/* Zona 4 — tabela de preços com colunas invariáveis */}
                    <section className="sr-suppliers concave-3d" aria-label={`Fornecedores de ${item.name}`}>
                      <div className="sr-supplier-title"><span>PREÇOS POR FORNECEDOR</span><span>{item.suppliers.length.toString().padStart(2, "0")} COTAÇÕES</span></div>
                      <div className="sr-supplier-head"><span>FORNECEDOR</span><span>MARCA / APRESENTAÇÃO</span><span>CUSTO UNITÁRIO</span><span>POSIÇÃO</span></div>
                      {item.suppliers.length ? item.suppliers.map((supplier) => (
                        <div className="sr-supplier-row" key={`${item.id}-${supplier.fornecedor}`}>
                          <span className="sr-supplier-name"><span className="sr-supplier-led" />{supplier.fornecedor}</span>
                          <span className="sr-supplier-brand">{supplier.marca}</span>
                          <span className="sr-supplier-price">{supplier.custo}</span>
                          <span className={`sr-price-marker ${supplier.menor ? "is-lowest" : supplier.maior ? "is-highest" : ""}`}>
                            {supplier.menor ? "MENOR" : supplier.maior ? "MAIOR" : "—"}
                          </span>
                        </div>
                      )) : <div className="sr-supplier-empty">Nenhum fornecedor vinculado</div>}
                    </section>

                    {expanded === item.id && <div className="sr-detail-note screen-3d"><span>NOTA DE CADASTRO</span><p>{item.note}</p></div>}

                    {/* Zona 5 — ações em faixa única, sempre alinhadas à direita */}
                    <footer className="sr-zone-five">
                      <div className="sr-card-state"><span className={`paxter-led ${item.inactive ? "paxter-led-amber" : "paxter-led-green"}`} />{item.inactive ? "INATIVA" : "ATIVA"}</div>
                      <div className="sr-actions">
                        <button className="btn-3d-soft sr-action" onClick={() => setExpanded(expanded === item.id ? null : item.id)}><span>{expanded === item.id ? "Fechar detalhes" : "Detalhes"}</span><ChevronDown size={13} className={expanded === item.id ? "is-open" : ""} /></button>
                        <button className="btn-3d-soft sr-action" onClick={() => openEdit(item)}><Pencil size={13} /><span>Editar</span></button>
                        <button className="btn-3d-soft sr-action" onClick={() => toggleActive(item)}><Activity size={13} /><span>{item.inactive ? "Reativar" : "Desativar"}</span></button>
                      </div>
                    </footer>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <section className="sr-empty panel-3d">
              <div className="sr-empty-icon bevel-3d"><FlaskConical size={23} /></div>
              <span className="sr-section-eyebrow">NENHUM RESULTADO</span>
              <h2>Não encontramos essa substância.</h2>
              <p>Revise os termos da busca ou limpe o filtro para ver todos os cadastros.</p>
              <button className="btn-3d-soft sr-button" onClick={() => { setQuery(""); setShowInactive(true); }}>Limpar filtros</button>
            </section>
          )}
          <footer className="sr-page-footer"><span>USO INTERNO · PAXMED</span><span>CATÁLOGO DE SUBSTÂNCIAS <b>•</b> REVISÃO 08/2026</span></footer>
        </>
      ) : (
        <section className="sr-other-tab panel-3d">
          <div className="sr-other-icon bevel-3d">{tab === "insumos" ? <Package size={22} /> : <Truck size={22} />}</div>
          <span className="sr-section-eyebrow">{tab === "insumos" ? "MATERIAIS DA CLÍNICA" : "REDE DE PARCEIROS"}</span>
          <h2>{tab === "insumos" ? "Insumos" : "Fornecedores"}</h2>
          <p>{tab === "insumos" ? "Acompanhe materiais de aplicação, unidades e níveis de estoque." : "Consulte parceiros, condições comerciais e últimas cotações."}</p>
          <div className="sr-other-summary concave-3d"><span>{tab === "insumos" ? "ITENS CADASTRADOS" : "FORNECEDORES ATIVOS"}</span><strong>{tab === "insumos" ? "54" : "12"}</strong></div>
          <button className="btn-3d sr-button" onClick={() => setNotice(tab === "insumos" ? "Visão de insumos selecionada." : "Visão de fornecedores selecionada.")}><Plus size={15} />{tab === "insumos" ? "Novo insumo" : "Novo fornecedor"}</button>
        </section>
      )}

      {modal && (
        <Modal title={modal === "new" ? "Nova substância" : "Editar substância"} onClose={() => setModal(null)} onSave={saveDraft}>
          <label><span>Nome da substância</span><input autoFocus className="field-engraved" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Ex.: Vitamina B12" /></label>
          <div className="sr-form-pair">
            <label><span>Categoria</span><input className="field-engraved" value={draftCategory} onChange={(event) => setDraftCategory(event.target.value)} placeholder="Ex.: Metabólica" /></label>
            <label><span>Via / apresentação</span><input className="field-engraved" value={draftRoute} onChange={(event) => setDraftRoute(event.target.value)} placeholder="Ex.: Intramuscular" /></label>
          </div>
          <p className="sr-modal-hint"><Clock3 size={13} /> Os campos clínicos e comerciais podem ser completados após salvar.</p>
        </Modal>
      )}
    </main>
  );
}
