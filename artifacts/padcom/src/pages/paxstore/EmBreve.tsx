// Botao independente ainda sem site publicado (PAXHOME, PAXPRICE).
export default function EmBreve({ nome, descricao }: { nome: string; descricao: string }) {
  return (
    <section className="panel-3d rounded-xl p-6 space-y-2" data-testid={`embreve-${nome.toLowerCase()}`}>
      <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>{nome}</h1>
      <p className="text-sm">{descricao}</p>
      <p className="text-xs text-muted-foreground">O site do {nome} ainda não foi publicado no Lovable. Assim que for publicado, abre aqui.</p>
    </section>
  );
}
