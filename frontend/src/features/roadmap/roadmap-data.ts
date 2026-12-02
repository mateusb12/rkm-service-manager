import type { RoadmapAreaProjection, RoadmapFeature, RoadmapFeatureState, RoadmapVersion } from './roadmap-model';

const feature = (
  id: string,
  title: string,
  acceptance: string,
  state: Exclude<RoadmapFeatureState, 'Concluída'> | undefined = 'Planejada',
  completedAcceptanceCriteria: number[] = [],
  branch = `features/${id}`,
): RoadmapFeature => {
  const criteria = acceptance.split('\n');
  const allCriteriaCompleted = criteria.length > 0 && criteria.every((_, index) => completedAcceptanceCriteria.includes(index));

  return {
    id,
    title,
    acceptance,
    state: allCriteriaCompleted ? 'Concluída' : (state ?? 'Planejada'),
    completedAcceptanceCriteria,
    branch,
  };
};

// RKM_V4_DEV_ONLY_CONSTRUCTION
const LOCAL_ONLY_ROADMAP_V4: RoadmapVersion | null = import.meta.env.DEV
  ? {
      id: 'V4',
      questions: [
        'Quais OS estão atrasadas ou exigem atenção?',
        'Onde estão os maiores gargalos da oficina?',
        'Quanto tempo os serviços permanecem em cada etapa?',
        'Os prazos previstos estão sendo cumpridos?',
        'Quais treinamentos estão próximos do vencimento?',
      ],
      title: 'Gestão e avisos',
      question: 'Como melhorar o desempenho da oficina?',
      description: 'Identificar gargalos, acompanhar indicadores e alertar sobre situações que exigem atenção.',
      areas: [
        {
          id: 'pcp',
          title: 'PCP',
          objective: 'Enxergar problemas da operação sem precisar procurar OS por OS.',
          features: [
            feature(
              'pcp/avisos',
              'Atrasos e OS paradas',
              'O PCP consegue identificar OS atrasadas, paradas ou com pendências que precisam de atenção.\nEsses avisos são exibidos no próprio sistema. Notificações externas dependem de definição específica.',
            ),
            feature(
              'pcp/indicadores',
              'Gargalos e indicadores',
              'A gestão consegue comparar o prazo previsto com o tempo efetivamente decorrido.\nConsegue visualizar há quanto tempo a OS está na etapa atual.\nO sistema ajuda a identificar pontos de acúmulo e gargalos da operação.',
            ),
          ],
        },
        {
          id: 'admin',
          title: 'Administração',
          objective: 'Avisar sobre treinamentos próximos do vencimento.',
          features: [
            feature(
              'admin/treinamentos',
              'Treinamentos próximos do vencimento',
              'O sistema exibe avisos quando treinamentos de funcionários estiverem próximos do vencimento, conforme as regras definidas com a RKM.',
            ),
          ],
        },
      ],
    }
  : null;

export const ROADMAP: RoadmapVersion[] = [
  {
    id: 'V0',
    title: 'Sistema básico',
    question: 'Onde está o serviço?',
    questions: [
      'Onde está a peça agora?',
      'A peça está com qual mecânico?',
      'O serviço já começou ou está parado? Por quê?',
      'Qual é a previsão de conclusão?',
      'A OS já foi finalizada?',
    ],
    description: 'Receber, acompanhar e finalizar uma OS do começo ao fim.',
    areas: [
      {
        id: 'pcp',
        title: 'PCP',
        objective: 'Receber a peça, abrir a OS e acompanhar sua situação atual.',
        features: [
          feature(
            'pcp/clientes',
            'Cadastro e busca de clientes',
            'O PCP consegue cadastrar e consultar clientes.\nDurante a abertura da OS, consegue localizar um cliente por CNPJ, razão social ou nome fantasia.',
            undefined,
            [0, 1],
          ),
          feature(
            'pcp/abertura-os',
            'Entrada e abertura da OS',
            'O PCP consegue abrir uma OS com o cliente selecionado e registrar o equipamento ou material recebido com os dados disponíveis na chegada.\nO sistema gera automaticamente um número único e aleatório para a OS, sem exigir preenchimento manual.\nA nota fiscal pode ser informada, marcada como N/A ou complementada posteriormente.\nO campo “Recebido por” é opcional e não impede salvar ou avançar a OS quando estiver vazio.',
            'Em andamento',
            [0, 1, 2, 3],
          ),
          feature(
            'pcp/fila',
            'Encaminhamento da OS ao mecânico',
            'O PCP consegue encaminhar uma OS para um mecânico pelo nome e consultar as OS em andamento.\nConsegue identificar a situação atual, com quem a OS está e se o serviço já começou.\nO filtro “Andamento” inclui OS nas etapas de recebimento, identificação ou desmontagem.\nO filtro “Aprovadas” inclui OS cujo orçamento foi aprovado pelo cliente.\nO filtro “Reprovadas” inclui OS cujo orçamento foi recusado pelo cliente; o rótulo “Bloqueadas” não é usado para representar essa decisão.\nO filtro “Pendente” identifica OS com estoque incompleto.\nO filtro “Finalizado” identifica serviços concluídos que aguardam entrega ao cliente.\nA navegação lateral continua visível e utilizável em telas responsivas.\nEm dispositivo móvel, o usuário consegue abrir a câmera e anexar uma foto à OS.',
            'Em andamento',
            [0, 1],
          ),
          feature(
            'pcp/orcamento',
            'Orçamento da OS',
            'Na etapa de orçamento, o PCP consulta em uma tabela compacta os componentes marcados como não conformes na desmontagem, com o motivo informado pelo mecânico (ex.: Haste com risco, vai precisar de brunimento), sem exibir fotos.\nO PCP adiciona à OS itens da tabela de preços com a quantidade necessária (ex.: 3 h de pintura) e o sistema calcula automaticamente o valor de cada item e o total.\nO orçamento fica salvo na OS e pode ser enviado ao cliente para decisão.',
          ),
          feature(
            'pcp/aprovacao-orcamento',
            'Acompanhamento da aprovação do orçamento',
            'O PCP registra quando o orçamento é enviado ao cliente, deixando a OS como “Aguardando aprovação”.\nO PCP registra se o cliente aprovou ou recusou o orçamento.\nA solicitação de peças só pode ser registrada depois da aprovação do cliente; orçamentos recusados não seguem para a fila de peças nem de reparo.',
          ),
        ],
      },
      {
        id: 'oficina',
        title: 'Oficina',
        objective: 'Registrar a peritagem inicial e o andamento básico do serviço.',
        features: [
          feature(
            'oficina/diagnostico-minimo',
            'Preparação da peritagem do cilindro',
            'A oficina identifica o equipamento e seleciona um usuário ativo com perfil Mecânico como responsável pela desmontagem.\nNa V0, a peritagem começa validando o fluxo para cilindros, com uma lista simples de componentes e campos manuais para observações e medidas.\nA implementação não exige regras automáticas, interpretação do diagnóstico ou checklist técnico detalhado para outros equipamentos.\nO responsável pela desmontagem aparece na etapa 2 do stepper.\nCada componente não conforme tem campos separados para diagnóstico e solução. Em Vedação, a solução aceita vários itens em linhas separadas.',
            'Em andamento',
            [0, 1, 2, 3, 4],
            'features/pcp/fila',
          ),
          feature(
            'oficina/peritagem-cilindro',
            'Registro dos componentes do cilindro',
            'O mecânico consegue abrir cada componente da lista de peritagem do cilindro e registrar manualmente sua condição e observações.\nO progresso pode ser salvo sem exigir regras automáticas, diagnóstico estruturado ou suporte imediato a outros equipamentos.',
            undefined,
            [0, 1],
          ),
          feature(
            'oficina/execucao-minima',
            'Andamento do serviço',
            'O stepper e as telas usam “Execução” no lugar de “Reparo”.\nA oficina consegue indicar que o serviço ainda não começou, está em execução ou foi concluído.\nÉ possível registrar o que está sendo feito, o responsável atual e o próximo passo necessário.\nO Admin consegue reiniciar a etapa 5 de execução.',
            undefined,
            [],
            'features/pcp/fila',
          ),
        ],
      },
      {
        id: 'finalizacao',
        title: 'Finalização',
        objective: 'Encerrar a OS e gerar o documento básico do serviço realizado.',
        features: [
          feature(
            'finalizacao/encerramento',
            'Saída e encerramento',
            'A OS pode ser finalizada e registrar a saída do material, preservando as informações produzidas ao longo do serviço.',
          ),
          feature(
            'finalizacao/relatorio-pdf',
            'Relatório básico em PDF',
            'O sistema gera um PDF com os principais dados da OS, cliente, equipamento, diagnóstico e serviço executado.\nFotos e anexos estão previstos para versões posteriores.',
          ),
        ],
      },
      {
        id: 'admin',
        title: 'Administração',
        objective: 'Gerenciar os usuários que acessam o sistema.',
        features: [
          feature(
            'admin/usuarios',
            'Gestão de usuários',
            'O administrador consegue cadastrar, consultar, editar e desativar usuários do sistema.\nCada funcionário possui seu próprio login e um perfil de acesso: Admin, Mecânico, PCP, Comercial ou Supervisor de oficina.\nO perfil Supervisor de oficina pode ser atribuído a um usuário.\nUsuários ativos com perfil Mecânico ficam disponíveis para seleção como responsáveis nas telas da oficina.\nNa tela de usuários, cada mecânico fica associado a uma das três bancadas fixas da oficina.\nComo regra temporária, o perfil PCP recebe as mesmas permissões do perfil Admin.',
            'Em andamento',
            [0, 1, 2],
          ),
        ],
      },
      {
        id: 'arquivos',
        title: 'Arquivos',
        objective: 'Disponibilizar um armazenamento centralizado para arquivos enviados pelos usuários.',
        features: [
          feature(
            'arquivos/upload',
            'Upload de arquivos',
            'O usuário autenticado consegue enviar um arquivo para o armazenamento do sistema e consultar os metadados do upload.\nO registro informa o nome original, tipo, tamanho, chave de armazenamento, usuário responsável e data do upload.\nNesta versão, o arquivo não precisa estar vinculado a uma OS ou outra entidade do domínio.',
            undefined,
            [0, 1, 2],
          ),
        ],
      },
      {
        id: 'comercial',
        title: 'Comercial',
        objective: 'Manter o cadastro de materiais e serviços com seus preços e unidades.',
        features: [
          feature(
            'comercial/tabela-precos',
            'Tabela de preços',
            'Os usuários autorizados conseguem cadastrar, consultar, editar e excluir materiais e serviços com seus respectivos valores e unidades (ex.: pintura a R$ 100,00/h).',
            'Planejada',
            [0],
          ),
        ],
      },
    ],
  },

  {
    id: 'V1',
    questions: [
      'Qual defeito foi identificado?',
      'Quais componentes estão danificados?',
      'O que precisa ser recuperado ou substituído?',
      'Quais medidas e verificações técnicas foram realizadas?',
    ],
    title: 'Detalhamento',
    question: 'O que exatamente precisa ser feito?',
    description: 'Aprofundar a peritagem, identificar componentes e registrar as intervenções necessárias.',
    areas: [
      {
        id: 'oficina',
        title: 'Oficina',
        objective: 'Registrar a peritagem de acordo com o tipo de equipamento.',
        features: [
          feature(
            'oficina/checklists',
            'Peritagem por equipamento',
            'A oficina identifica o tipo de equipamento e realiza uma peritagem estruturada com os campos e verificações adequados a cilindros, bombas, motores hidráulicos e outros equipamentos definidos com a RKM.',
          ),
          feature(
            'oficina/componentes',
            'Componentes e condições',
            'O mecânico identifica os componentes do equipamento e registra individualmente suas condições, defeitos e observações técnicas.',
          ),
          feature(
            'oficina/medicoes',
            'Medições técnicas',
            'O mecânico registra e consulta medidas, diâmetros, materiais e verificações técnicas associadas aos componentes inspecionados.',
          ),
          feature(
            'oficina/diagnostico-estruturado',
            'Diagnóstico consolidado',
            'A oficina reúne os resultados da peritagem, identifica o que precisa ser recuperado ou substituído e conclui o diagnóstico técnico para subsidiar o orçamento.',
          ),
        ],
      },
    ],
  },

  {
    id: 'V2',
    title: 'Controle',
    question: 'O que está impedindo o serviço de avançar?',
    questions: [
      'O que está faltando para começar ou continuar?',
      'Há quanto tempo essa OS está parada?',
      'Quem precisa tomar uma providência?',
      'Qual serviço deve ter prioridade?',
      'Quem precisa aprovar ou liberar a próxima etapa?',
    ],
    description: 'Gerenciar prioridades, pendências, exceções e aprovações entre os setores.',
    areas: [
      {
        id: 'pcp',
        title: 'PCP',
        objective: 'Priorizar as OS, controlar prazos e identificar bloqueios e responsáveis pelas ações.',
        features: [
          feature(
            'controle/pendencias',
            'Pendências e motivo de parada',
            'O usuário PCP:\nAbre uma OS parada.\nInforma o motivo da parada.\nInforma desde quando ela está parada.\nInforma quem precisa tomar uma providência para o serviço continuar.',
          ),
          feature(
            'pcp/prazos',
            'Prazo e prioridade',
            'O PCP acessa uma OS, define sua prioridade e o prazo previsto. Depois, consegue consultar essas informações durante o acompanhamento do serviço.',
          ),
        ],
      },
      {
        id: 'oficina',
        title: 'Oficina',
        objective: 'Dar mais controle ao fluxo sem tornar todas as etapas obrigatórias.',
        features: [
          feature(
            'oficina/bancadas',
            'Cadastro de bancadas',
            'A oficina possui três bancadas fixas.\nÉ possível identificar bancadas livres ou ocupadas e a OS atendida quando houver.',
          ),
          feature(
            'oficina/nao-aplicavel',
            'Etapas flexíveis',
            'O mecânico acessa a OS e marca como “Não aplicável” uma etapa que não será necessária naquele serviço, permitindo que o fluxo continue normalmente.',
          ),
          feature(
            'controle/liberacao',
            'Aprovações e liberações',
            'O usuário autorizado acessa a OS e registra uma decisão de aprovação ou liberação. O sistema mantém registrado quem tomou a decisão e quando.',
          ),
        ],
      },
      {
        id: 'comercial',
        title: 'Comercial',
        objective: 'Revisar o orçamento e registrar a decisão necessária para o serviço continuar.',
        features: [
          feature(
            'comercial/orcamento-minimo',
            'Revisão comercial do orçamento',
            'O comercial revisa o orçamento montado pelo PCP na V0, ajustando serviços e valores quando necessário antes do envio ao cliente.',
            'Planejada',
            [],
            'features/comercial/revisao-orcamento',
          ),
        ],
      },
    ],
  },

  {
    id: 'V3',
    title: 'Rastreabilidade',
    question: 'O que aconteceu com essa peça?',
    questions: [
      'Por quais etapas e responsáveis a peça passou?',
      'O que foi feito e quando?',
      'Quais fotos e evidências foram registradas?',
      'Quais testes foram realizados e quais os resultados?',
      'Como comprovar tecnicamente o serviço ao cliente?',
    ],
    description: 'Preservar o histórico, as evidências e a documentação técnica de cada serviço.',
    areas: [
      {
        id: 'pcp',
        title: 'PCP',
        objective: 'Consultar o que aconteceu com a OS ao longo do tempo.',
        features: [
          feature(
            'controle/auditoria',
            'Histórico da OS',
            'É possível consultar as principais mudanças ocorridas na OS, incluindo etapa, responsável, momento da alteração e o usuário que a realizou.',
          ),
        ],
      },
      {
        id: 'oficina',
        title: 'Oficina',
        objective: 'Guardar fotos, evidências e resultados produzidos durante a execução.',
        features: [
          feature(
            'oficina/evidencias',
            'Fotos e evidências por etapa',
            'Fotos e outras evidências podem ser registradas na etapa do serviço em que foram produzidas.',
          ),
          feature(
            'oficina/testes',
            'Resultados de testes',
            'É possível registrar resultados e observações dos testes realizados antes da liberação do equipamento.',
          ),
        ],
      },
      {
        id: 'finalizacao',
        title: 'Finalização',
        objective: 'Reunir a documentação do serviço em uma entrega técnica mais completa.',
        features: [
          feature(
            'finalizacao/anexos',
            'Anexos e documentos',
            'Arquivos importantes podem ser associados à OS e consultados junto das demais informações do serviço.',
          ),
          feature(
            'finalizacao/relatorio-tecnico',
            'Relatório técnico completo',
            'O relatório final reúne peritagem, medidas, fotos, testes, anexos e demais informações relevantes registradas durante o serviço.',
          ),
        ],
      },
    ],
  },

  ...(import.meta.env.DEV && typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname) && LOCAL_ONLY_ROADMAP_V4
    ? [LOCAL_ONLY_ROADMAP_V4]
    : []),
];

const BRANCH_TOOLTIP_FEATURE_IDS: Record<string, string> = {
  'features/pcp/fila': 'oficina/diagnostico-minimo',
};

export function getRoadmapFeatureForBranch(branch: string): RoadmapFeature | undefined {
  const candidates = ROADMAP.flatMap((version) => version.areas.flatMap((area) => area.features.filter((item) => item.branch === branch)));
  const preferredFeatureId = BRANCH_TOOLTIP_FEATURE_IDS[branch];
  return preferredFeatureId ? candidates.find((item) => item.id === preferredFeatureId) : candidates.length === 1 ? candidates[0] : undefined;
}

export function getIncompleteAcceptanceCriteriaForBranch(branch: string): string[] {
  const feature = getRoadmapFeatureForBranch(branch);
  if (!feature) return [];

  return feature.acceptance.split('\n').filter((_, index) => !feature.completedAcceptanceCriteria.includes(index));
}

export function getAreaProjections(roadmap: RoadmapVersion[]): RoadmapAreaProjection[] {
  const projections = new Map<string, RoadmapAreaProjection>();

  roadmap.forEach((version) => {
    version.areas.forEach((area) => {
      const projection = projections.get(area.id) ?? {
        id: area.id,
        title: area.title,
        versions: [],
      };

      projection.versions.push({
        id: version.id,
        title: version.title,
        description: version.description,
        objective: area.objective,
        features: area.features,
      });

      projections.set(area.id, projection);
    });
  });

  return Array.from(projections.values());
}
