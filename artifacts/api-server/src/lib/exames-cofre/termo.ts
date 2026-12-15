// Termo de responsabilidade, ciência e autorização de envio ao cofre pessoal do PaxCare.
// Há um termo por nível de conferência de identidade; o texto é montado no servidor, é o mesmo que o
// cliente lê na tela e o mesmo que vai para o PDF assinado (o hash é calculado sobre este texto final).
import type { Rigor } from "./conferencia-identidade";

export const VERSAO_TERMO = "2026-12-15.2";
export interface Clausula { numero: number; titulo: string; itens: string[] }
export interface TermoMontado { versao: string; rigor: Rigor; titulo: string; clausulas: Clausula[]; fecho: string; texto: string }

const NIVEL: Record<Rigor, { rotulo: string; itens: (nomeCli: string) => string[] }> = {
  nome: {
    rotulo: "NÍVEL 1 — CONFERÊNCIA PELO NOME",
    itens: (n) => [
      "3.1. Para este envio, a conferência de identidade exige apenas o NOME COMPLETO do TITULAR (" + n + "). O sistema não exige que o CPF nem a data de nascimento constem dos arquivos enviados.",
      "3.2. Esse nível foi definido pela regra da plataforma ou da clínica, foi apresentado ao TITULAR antes do envio, e o TITULAR toma ciência dele e aceita prosseguir com ele.",
      "3.3. O TITULAR reconhece que, neste nível, a ausência de CPF e de data de nascimento nos arquivos não impede o envio, e que a titularidade dos exames passa a se apoiar de forma especial na declaração de responsabilidade prestada na Cláusula 4.",
      "3.4. Quando o arquivo trouxer CPF ou data de nascimento diferentes dos do cadastro, o sistema registra o arquivo como NÃO CONFIRMADO, e o TITULAR responde pela divergência.",
    ],
  },
  nome_cpf: {
    rotulo: "NÍVEL 2 — CONFERÊNCIA PELO NOME E PELO CPF",
    itens: (n) => [
      "3.1. Para este envio, a conferência de identidade exige o NOME COMPLETO do TITULAR (" + n + ") e o número do seu CPF nos arquivos enviados, ou nos documentos que os acompanham.",
      "3.2. Esse nível foi definido pela regra da plataforma ou da clínica, foi apresentado ao TITULAR antes do envio, e o TITULAR toma ciência dele e aceita prosseguir com ele.",
      "3.3. O TITULAR reconhece que arquivo sem o nome e o CPF corretos não é gravado no cofre, e que a data de nascimento não é exigida neste nível.",
      "3.4. O TITULAR autoriza a leitura automática do nome e do CPF contidos nos arquivos, exclusivamente para essa conferência.",
    ],
  },
  completo: {
    rotulo: "NÍVEL 3 — CONFERÊNCIA COMPLETA",
    itens: (n) => [
      "3.1. Para este envio, a conferência de identidade exige, ao mesmo tempo, o NOME COMPLETO do TITULAR (" + n + "), o número do seu CPF e a sua DATA DE NASCIMENTO nos arquivos enviados, ou nos documentos que os acompanham.",
      "3.2. Esse nível foi definido pela regra da plataforma ou da clínica, foi apresentado ao TITULAR antes do envio, e o TITULAR toma ciência dele e aceita prosseguir com ele.",
      "3.3. O TITULAR reconhece que arquivo sem os três dados corretos não é gravado no cofre, e que a data de nascimento é aceita em formatos variados (por exemplo 07/03/1988, 07/03/88 e 7 de março de 1988), mas nunca apenas pelo ano.",
      "3.4. O TITULAR autoriza a leitura automática do nome, do CPF e da data de nascimento contidos nos arquivos, exclusivamente para essa conferência.",
    ],
  },
};

export function montarTermo(o: { rigor: Rigor; nome: string; cpf: string | null; clinica: string }): TermoMontado {
  const cpf = (o.cpf ?? "").replace(/\D/g, "");
  const cpfFmt = cpf.length === 11 ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : "não informado";
  const nivel = NIVEL[o.rigor];
  const clausulas: Clausula[] = [
    { numero: 1, titulo: "DAS PARTES E DO OBJETO", itens: [
      `1.1. Este termo é firmado entre ${o.nome.toUpperCase()}, inscrito(a) no CPF sob o nº ${cpfFmt}, usuário(a) do aplicativo PaxCare (o "TITULAR"), e a plataforma PaxMed, operada em favor da clínica ${o.clinica} (a "CLÍNICA"), doravante denominadas, em conjunto, a "PLATAFORMA".`,
      "1.2. O objeto deste termo é autorizar e disciplinar o envio, pelo TITULAR, de exames, laudos e documentos de saúde ao seu cofre pessoal no PaxCare, sob o nível de conferência de identidade descrito na Cláusula 3, com a responsabilidade e a ciência do TITULAR.",
    ] },
    { numero: 2, titulo: "DO COFRE PESSOAL E DA LIBERAÇÃO DE ACESSO", itens: [
      "2.1. O cofre pertence ao TITULAR. Os arquivos nele guardados são do TITULAR e permanecem sob o seu controle.",
      "2.2. A clínica e o profissional somente acessam o que o TITULAR liberar, conforme as liberações que o TITULAR configurar no PaxCare, e o TITULAR pode revogar a liberação a qualquer momento, com efeito a partir da leitura seguinte.",
      "2.3. O envio ao cofre não equivale, por si só, a prescrição, a laudo, a diagnóstico ou a ato médico ou odontológico.",
    ] },
    { numero: 3, titulo: `DO NÍVEL DE CONFERÊNCIA DE IDENTIDADE — ${nivel.rotulo}`, itens: nivel.itens(o.nome.toUpperCase()) },
    { numero: 4, titulo: "DA DECLARAÇÃO DE TITULARIDADE, VERACIDADE E RESPONSABILIDADE", itens: [
      "4.1. O TITULAR declara, sob sua exclusiva responsabilidade, que enviará SOMENTE exames, laudos e documentos que sejam seus, ou de pessoa sobre a qual exerça representação legal comprovável, como filho(a) menor ou pessoa sob sua curatela.",
      "4.2. O TITULAR declara que não enviará arquivos de terceiros sem autorização expressa e legítima do titular dos dados, e que os arquivos que enviar são autênticos, íntegros, não adulterados e livres de código malicioso.",
      "4.3. O TITULAR assume, de forma integral e pessoal, a responsabilidade civil, administrativa e penal decorrente do envio de arquivo que não seja seu, que seja falso ou que tenha sido adulterado, bem como de qualquer dano que dele resulte a si, à PLATAFORMA, à CLÍNICA ou a terceiros.",
      "4.4. O TITULAR isenta a PLATAFORMA e a CLÍNICA de responsabilidade pelo conteúdo, pela origem e pela titularidade dos arquivos que enviar, e reconhece o direito de regresso de ambas contra si em caso de condenação ou de prejuízo causado por descumprimento desta Cláusula.",
      "4.5. O TITULAR declara que enviará os arquivos de forma livre, consciente e informada, ciente do nível de conferência aplicado e das consequências desta declaração.",
    ] },
    { numero: 5, titulo: "DA AUDITORIA INDEPENDENTE", itens: [
      "5.1. Sem prejuízo da responsabilidade do TITULAR, a PLATAFORMA realiza auditoria independente e contínua dos arquivos enviados, por meios automatizados, que compreendem: leitura do nome, do CPF e da data de nascimento contidos nos arquivos; comparação com o cadastro do TITULAR; verificação de integridade e de formato; detecção de duplicidade; e geração de impressão digital (hash) de cada arquivo.",
      "5.2. A auditoria observa os princípios da finalidade, da adequação, da necessidade, da transparência, da segurança, da prevenção e da responsabilização e prestação de contas da Lei Geral de Proteção de Dados Pessoais (a LGPD).",
      "5.3. O resultado da auditoria (identidade CONFIRMADA ou NÃO CONFIRMADA, com os dados encontrados) é gravado junto ao arquivo e fica visível ao TITULAR e à CLÍNICA. A auditoria não substitui nem reduz a responsabilidade assumida pelo TITULAR neste termo.",
      "5.4. Arquivo com divergência de identidade pode ser sinalizado, retido ou ter o acesso suspenso, preservado o histórico do ocorrido.",
    ] },
    { numero: 6, titulo: "DO TRATAMENTO DE DADOS PESSOAIS SENSÍVEIS (LGPD)", itens: [
      "6.1. Exames, laudos e documentos de saúde são dados pessoais sensíveis, nos termos da LGPD. O TITULAR fornece, por este termo, consentimento livre, informado, inequívoco, específico e destacado para o tratamento desses dados com as seguintes finalidades: armazená-los no cofre pessoal; conferir a identidade do TITULAR; realizar a auditoria da Cláusula 5; e disponibilizá-los às clínicas e aos profissionais que o TITULAR liberar, para a tutela da sua saúde.",
      "6.2. O TITULAR tem os direitos previstos na LGPD: confirmação da existência do tratamento; acesso; correção; anonimização, bloqueio ou eliminação de dados desnecessários; portabilidade; eliminação dos dados tratados com consentimento, ressalvados os prazos legais de guarda; informação sobre as entidades com as quais os dados são compartilhados; e revogação do consentimento.",
      "6.3. A PLATAFORMA adota medidas técnicas e administrativas de segurança: armazenamento privado dos arquivos, acesso apenas mediante autenticação, isolamento entre clínicas e registro de acessos.",
      "6.4. Os arquivos são conservados enquanto o cofre estiver ativo e pelos prazos legais de guarda de documentos de saúde. A revogação do consentimento tem efeito daí em diante e não alcança o tratamento já realizado.",
      "6.5. O TITULAR pode exercer seus direitos pelos canais de atendimento da CLÍNICA no PaxCare.",
    ] },
    { numero: 7, titulo: "DO REGISTRO E DA PROVA", itens: [
      "7.1. No ato da assinatura são registrados: a data e a hora oficiais de Brasília; o endereço de rede (IP); o navegador e o dispositivo utilizados; o nome digitado pelo TITULAR; o código de autenticidade; e o hash SHA-256 do texto integral deste termo.",
      "7.2. As partes reconhecem esses registros como prova da autoria, da integridade e da data do aceite,, como assinatura eletrônica livremente pactuada entre elas.",
    ] },
    { numero: 8, titulo: "DA ASSINATURA DIGITAL E DA GUARDA DO TERMO", itens: [
      "8.1. O TITULAR, autenticado no PaxCare por credenciais pessoais e intransferíveis (CPF e data de nascimento), assina este termo digitando o seu nome completo e confirmando o aceite. Esse ato equivale à assinatura de próprio punho.",
      "8.2. A via assinada, em PDF, fica guardada pela PLATAFORMA e permanece disponível para download pelo TITULAR, no PaxCare, e pela PLATAFORMA e pela CLÍNICA, no PaxMed.",
    ] },
    { numero: 9, titulo: "DA VIGÊNCIA, DA REVOGAÇÃO E DA ALTERAÇÃO", itens: [
      "9.1. Este termo vigora por prazo indeterminado e vale para todos os envios feitos ao cofre sob o mesmo nível de conferência e a mesma versão do texto.",
      "9.2. O TITULAR pode revogá-lo a qualquer momento, com efeito para os envios futuros.",
      "9.3. Qualquer mudança no nível de conferência ou no texto exige nova assinatura; o aceite de um nível ou de uma versão não se estende aos demais.",
    ] },
    { numero: 10, titulo: "DAS DISPOSIÇÕES GERAIS", itens: [
      "10.1. Este termo reúne o entendimento integral das partes sobre o seu objeto. A nulidade de uma cláusula não afeta as demais.",
      "10.2. Aplica-se a legislação brasileira, e fica eleito o foro do domicílio do TITULAR para as questões dele decorrentes.",
    ] },
  ];
  const fecho = "O TITULAR declara que leu, compreendeu e aceita integralmente os termos acima, e assina digitalmente este documento.";
  const titulo = `TERMO DE RESPONSABILIDADE, CIÊNCIA E AUTORIZAÇÃO PARA ENVIO DE EXAMES AO COFRE PESSOAL — ${nivel.rotulo} — VERSÃO ${VERSAO_TERMO}`;
  const texto = [titulo, ...clausulas.flatMap((c) => [`CLÁUSULA ${c.numero} — ${c.titulo}`, ...c.itens]), fecho].join("\n");
  return { versao: VERSAO_TERMO, rigor: o.rigor, titulo, clausulas, fecho, texto };
}
