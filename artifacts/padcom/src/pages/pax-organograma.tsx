import PaxMapaEstrategico from "@/components/pax-mapa/PaxMapaEstrategico";

// PAX Organograma: tela única que explica como tudo está organizado (PADCOM, PAX MEMBER, PAXCARE, PAXMED, PAXONE, contrato e ZapSign).
// Conteúdo explicativo e estático; números reais ficam em "PAX Member (Corporate)".
type Linha = string[];
function Quadro({ titulo, cab, linhas, ariaLabel }: { titulo: string; cab: string[]; linhas: Linha[]; ariaLabel: string }) {
  return (
    <section className="panel-3d rounded-xl overflow-hidden" aria-label={ariaLabel}>
      <div className="login-card-topbar px-4 py-2"><h2 className="text-primary font-black text-xs uppercase tracking-widest">{titulo}</h2></div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead><tr>{cab.map((c) => <th key={c} scope="col" className="text-left px-3 py-2 font-black uppercase tracking-widest text-[9px] bg-[#F1E4C9] text-[#293342] border border-[#B39865]/40">{c}</th>)}</tr></thead>
          <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((c, j) => <td key={j} className={`px-3 py-2 align-top border border-[#B39865]/30 ${j === 0 ? "font-black" : ""}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
const Caixa = ({ t, s, forte }: { t: string; s?: string; forte?: boolean }) => (
  <div className={`${forte ? "bevel-3d" : "concave-3d"} rounded-lg px-4 py-3 text-center`}><p className="font-black text-sm">{t}</p>{s && <p className="text-[10px] text-muted-foreground max-w-[190px] mx-auto">{s}</p>}</div>
);
const Seta = ({ t }: { t?: string }) => <div aria-hidden className="text-center text-xl leading-none">↓{t && <span className="text-[10px] ml-2 align-middle text-muted-foreground">{t}</span>}</div>;

export default function PaxOrganogramaPage() {
  return (
    <div className="space-y-4 max-w-5xl" data-testid="pax-organograma">
      <header className="panel-3d rounded-xl overflow-hidden"><div className="login-card-topbar px-5 py-4">
        <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">ECOSSISTEMA PAX</p>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Mapa PAX · PAX Organograma</h1>
        <p className="text-muted-foreground text-xs mt-1">Como tudo está organizado: quem é quem, como a pessoa entra, o que é contrato e o que é convite. Ambiente de desenvolvimento.</p>
      </div></header>

      <PaxMapaEstrategico />

      <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Organograma geral">
        <h2 className="font-black text-xs uppercase tracking-widest">1. Quem é quem</h2>
        <div className="flex flex-col items-center gap-2">
          <div className="bevel-3d px-6 py-3 font-black tracking-widest">PADCOM (holding)</div>
          <Seta />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Caixa forte t="PAX MEMBER" s="Empresa do cadastro único e do contrato" />
            <span aria-hidden className="text-xl">↔</span>
            <Caixa t="PAXCARE" s="Portal do cliente (B2C)" />
            <span aria-hidden className="text-xl">↔</span>
            <Caixa t="PAXMED" s="Sistema clínico licenciado" />
          </div>
          <Seta t="convite do PAXCARE, um a um" />
          <Caixa forte t="PAXONE" s="Círculo exclusivo de membros, com ferramentas exclusivas (a definir)" />
          <Seta />
        </div>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Como a pessoa entra">
        <h2 className="font-black text-xs uppercase tracking-widest">2. Como a pessoa vira PAX Member e chega ao PAXONE</h2>
        <div className="flex flex-col items-center gap-2">
          <Caixa t="Passo A: entra em qualquer empresa PAX" s="Cadastro único, uma ficha por pessoa" />
          <Seta />
          <Caixa forte t="Passo B: clica ACEITO AS CONDIÇÕES" s="Vale na hora. Vira PAX Member por vontade própria" />
          <Seta />
          <Caixa t="Passo C: ZapSign vai ao e-mail do cadastro" s="Mesmo texto do aceite. Se não assinar, fica pendente e continua membro, sem prejuízo" />
          <Seta t="só com ZapSign ASSINADA" />
          <Caixa t="Passo D: PAXCARE convida para o PAXONE" s="Decisão do titular da plataforma, um a um" />
          <Seta />
          <Caixa forte t="Passo E: o membro aceita o convite" s="Pode sair do PAXONE sem sair do PAX Member. Revogar o PAX Member encerra o PAXONE" />
        </div>
      </section>

      <Quadro ariaLabel="Grupos" titulo="1.1 Grupos do organograma (validado com o Dr. Caio em 16/12/2026)" cab={["Grupo", "Unidades"]} linhas={[
        ["Núcleo", "PADCOM"],
        ["Negócios", "PAX MEMBER, PAXCARE, PAXMED, PAXONE, PAXODONTO, PAXPROTÉTICO, PAXHOME"],
        ["Comércio e cotação", "PAXSTORE, PAXLAB, PAXPHARMA, PAXPRICE"],
        ["Bem-estar", "PAXFIT, PAXBEAUTY, PAXSENSE"],
        ["Financeiro", "PAXFINANCE, PAXINVEST"],
        ["Marketing e comunicação", "PAXMKT. Clientes dele, fora das unidades PAX: DRESTEVES, DOUTOR CAIO PADUA"],
        ["Impacto", "PAXIMPACTO"],
        ["Clínicas independentes", "Conectadas ao PAXMED. Lista completa e números reais: PAX Member (Corporate)"],
      ]} />

      <Quadro ariaLabel="Regras" titulo="3. Regras que valem para tudo" cab={["Regra", "Significa"]} linhas={[
        ["Uma pessoa, uma identidade", "Um PAX ID por CPF; vários relacionamentos independentes."],
        ["Cadastro único", "PAXCARE, PAX MEMBER e PAXMED usam a mesma ficha. Mudou num, mudou nos outros ao mesmo tempo. Não se guarda dado antigo. CPF e nascimento não mudam."],
        ["Adesão não é compra", "Ser membro é gratuito, voluntário e não vira paciente nem comprador de outra empresa."],
        ["Membro não é PAXONE", "PAXONE exige ZapSign assinada, convite e aceite."],
        ["Vínculo não é autorização clínica", "Exames, laudos e documentos médicos nunca saem por este caminho."],
        ["Benefício não é publicidade", "Ofertas só por escolha do cliente, canal por canal."],
        ["Catálogo não é permissão", "Aparecer no organograma não dá acesso a dados nem cria empresa."],
      ]} />

      <Quadro ariaLabel="Onde fica cada peça" titulo="4. Onde fica cada peça no sistema" cab={["Peça", "Onde está", "Quem usa"]} linhas={[
        ["Dados cadastrais", "Área do cliente > aba PAXCARE > cartão PAX MEMBER · Dados cadastrais", "Cliente"],
        ["Contrato e aceite", "Área do cliente > PAXCARE > cartão Contrato e adesão > LER AS CONDIÇÕES E ACEITAR", "Cliente"],
        ["PAXONE (convite, aceite, sair)", "Área do cliente > PAXCARE > cartão PAXONE", "Cliente"],
        ["Convidar para o PAXONE", "Menu PAX Member (Corporate) > Convites PAXONE", "Titular da plataforma"],
        ["Recepção (pedir vínculo)", "Menu PAX Member > Recepção", "Equipe da clínica"],
        ["Números e catálogo de marcas", "Menu PAX Member (Corporate)", "Titular da plataforma"],
      ]} />

      <Quadro ariaLabel="Situação" titulo="5. Situação real da construção (ambiente de desenvolvimento)" cab={["Item", "Situação", "Observação"]} linhas={[
        ["Cadastro único sem histórico antigo", "Pronto e testado", "Aba de histórico removida."],
        ["Aceite por clique e membro ativo", "Pronto e testado", "Telas compiladas; não vistas logadas."],
        ["ZapSign automática por e-mail", "Na fila, sem envio real", "Depende do token de produção e de ordem escrita."],
        ["PAXONE por convite", "Pronto e testado", "Ferramentas exclusivas ainda não definidas."],
        ["Texto jurídico novo do chat", "Recebido em anexo", "Ainda não comparado com o termo v1.1 em uso."],
        ["Botão de aceite nas outras empresas PAX", "Falta", "Hoje só na área do cliente do PAXCARE."],
      ]} />
    </div>
  );
}
