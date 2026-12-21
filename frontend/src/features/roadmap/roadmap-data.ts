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
      description:
        'Acompanhar OS atrasadas ou paradas, gargalos, prazo previsto e realizado, tempo por etapa, indicadores, alertas e treinamentos próximos do vencimento.',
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
    title: 'Ciclo operacional',
    question: 'Dá para acompanhar uma OS de cilindro do início ao fim só usando o sistema?',
    questions: [
      'A OS foi recebida e identificada?',
      'O orçamento foi aprovado?',
      'O serviço básico foi executado?',
      'A OS foi entregue e finalizada?',
    ],
    description:
      '• O sistema acompanha a OS de cilindro da entrada até a entrega.\n• O orçamento usa as informações da peritagem.\n• Retrabalho, garantia e análises técnicas mais detalhadas ficam para versões futuras.',
    areas: [
      {
        id: 'pcp',
        title: 'PCP',
        objective: 'Receber a peça, abrir a OS e encaminhá-la pelo fluxo normal.',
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
            'Acompanhamento básico da OS',
            'O PCP consegue localizar uma OS na lista de acompanhamento.\nO PCP consegue consultar a etapa e o status atuais da OS.',
            undefined,
            [0, 1],
          ),
          feature(
            'pcp/orcamento',
            'Orçamento da OS',
            'A etapa de orçamento lista os componentes não conformes e as soluções registradas na peritagem.\nO PCP consegue adicionar itens do catálogo de preços e informar suas quantidades.\nO PCP consegue registrar mais de uma linha de orçamento para Vedação.\nO sistema calcula o subtotal de cada linha e o total do orçamento a partir de quantidade e preço unitário.\nO orçamento fica salvo na OS e pode ser consultado ao reabri-la.',
            undefined,
            [0, 1, 2, 3, 4],
          ),
          feature(
            'pcp/aprovacao-orcamento',
            'Acompanhamento da aprovação do orçamento',
            'O PCP registra se o cliente aprovou ou recusou o orçamento.\nA solicitação de peças só pode ser registrada depois da aprovação do cliente; orçamentos recusados não seguem para a fila de peças nem de execução.',
            'Em andamento',
            [0, 1],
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
            'Desmontagem e peritagem mínima',
            'A oficina identifica o equipamento e seleciona um usuário ativo com perfil Mecânico como responsável pela desmontagem.\nNa V0, a peritagem começa validando o fluxo para cilindros, com uma lista simples de componentes e campos manuais para observações.\nA implementação não exige regras automáticas, interpretação do diagnóstico ou checklist técnico detalhado para outros equipamentos.\nO responsável pela desmontagem é selecionado na etapa 3, junto ao registro da desmontagem.\nCada componente não conforme tem campos separados para diagnóstico e solução. Em Vedação, a solução aceita vários itens em linhas separadas.',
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
            'O stepper e as telas identificam a etapa 5 como “Execução”.\nA OS distingue uma execução ainda não iniciada, em andamento e concluída.\nA oficina consegue identificar na execução os serviços e materiais definidos no orçamento.\nA OS registra o mecânico responsável pela execução.\nA oficina consegue marcar como concluída cada linha de serviço do orçamento.',
            undefined,
            [0, 1, 2, 3, 4],
            'features/pcp/fila',
          ),
        ],
      },
      {
        id: 'finalizacao',
        title: 'Finalização',
        objective: 'Registrar a saída do material e encerrar a OS.',
        features: [
          feature(
            'finalizacao/encerramento',
            'Saída e encerramento',
            'A OS pode ser finalizada por uma ação da etapa Entrega e seu status final fica salvo.\nA forma de entrega e os dados de envio informados ficam salvos na OS.\nA OS registra explicitamente que o material saiu para entrega.\nO encerramento preserva os dados produzidos nas etapas anteriores.',
            undefined,
            [0, 1, 2, 3],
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
      'O equipamento exige uma peritagem diferente do fluxo básico de cilindros?',
      'Quais componentes, medidas e intervenções precisam ser detalhados?',
      'A OS finalizada precisa de uma nova intervenção?',
      'A intervenção é garantia, retrabalho ou reabertura?',
    ],
    title: 'Mais situações da oficina',
    question: 'Além de cilindros, o sistema atende bombas, motores hidráulicos e outros equipamentos?',
    description: 'Ampliar a peritagem para outros equipamentos e completar a documentação em PDF da ordem de serviço.',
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
            'A oficina reúne os resultados da peritagem, identifica o que precisa ser recuperado ou substituído e conclui o diagnóstico técnico para subsidiar o orçamento.\nO diagnóstico é registrado separadamente da solução indicada para cada componente e pode ser consultado pelo PCP ao montar o orçamento.',
          ),
        ],
      },
      {
        id: 'finalizacao',
        title: 'Finalização',
        objective: 'Disponibilizar os documentos da OS e tratar novas intervenções preservando o ciclo original.',
        features: [
          feature(
            'finalizacao/documentos-pdf',
            'PDFs da ordem de serviço',
            'A OS disponibiliza três documentos em PDF com finalidade e conteúdo adequados a cada etapa:\nUm documento interno para acompanhamento da equipe.\nUm orçamento apresentado ao cliente para aprovação antes da execução.\nUm laudo de entrega com o serviço realizado e as informações técnicas relevantes.',
          ),
          feature(
            'finalizacao/garantia',
            'Garantia da OS',
            'Uma OS finalizada informa se ainda está dentro do prazo de garantia de 90 dias.\nUm usuário autorizado consegue acionar a garantia enquanto o prazo estiver vigente.\nA garantia fica vinculada à OS original.\nO acionamento registra data, motivo e responsável.\nO serviço original e seu histórico não são apagados nem sobrescritos.',
          ),
          feature(
            'finalizacao/reabertura',
            'Reabertura e retrabalho',
            'Uma OS finalizada pode originar uma nova intervenção sem apagar o ciclo anterior.\nA reabertura registra motivo e responsável.\nA nova intervenção mantém vínculo explícito com a OS/ciclo anterior.\nO histórico permite distinguir claramente serviço original de intervenção posterior.\nUm Admin consegue reiniciar a execução para tratar retrabalho sem apagar o ciclo registrado.',
          ),
        ],
      },
    ],
  },

  {
    id: 'V2',
    title: 'Controle operacional',
    question: 'O que está impedindo a OS de avançar e quem precisa agir?',
    questions: [
      'O que está faltando para começar ou continuar?',
      'Há quanto tempo essa OS está parada?',
      'Quem precisa tomar uma providência?',
      'Qual serviço deve ter prioridade?',
      'Quem precisa aprovar ou liberar a próxima etapa?',
    ],
    description: 'Controlar prioridades, prazos, materiais, bloqueios, exceções e liberações da operação.',
    areas: [
      {
        id: 'pcp',
        title: 'PCP',
        objective: 'Priorizar as OS, controlar prazos e identificar bloqueios e responsáveis pelas ações.',
        features: [
          feature(
            'controle/pendencias',
            'Pendências e motivo de parada',
            'O usuário PCP:\nAbre uma OS parada.\nInforma o motivo da parada.\nInforma desde quando ela está parada.\nInforma quem precisa tomar uma providência para o serviço continuar.\nRegistra o próximo passo necessário para a OS avançar.',
          ),
          feature(
            'controle/fila',
            'Acompanhamento e encaminhamento da fila',
            'A fila identifica o responsável atual por cada OS quando atribuído.\nO PCP consegue encaminhar uma OS para um mecânico selecionado pelo nome.\nFiltros permitem acompanhar etapa, status, decisão do orçamento e finalização.',
          ),
          feature(
            'pcp/prazos',
            'Prazo e prioridade',
            'O PCP acessa uma OS, define sua prioridade e o prazo previsto. Depois, consegue consultar essas informações durante o acompanhamento do serviço.',
          ),
          feature(
            'controle/materiais',
            'Materiais necessários',
            'O PCP consegue registrar e consultar os materiais necessários para uma OS e acompanhar se estão disponíveis ou ainda pendentes. A definição de requisição, reserva, baixa de estoque e demais controles será detalhada quando esse fluxo for validado com a RKM.',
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
            'O comercial revisa o orçamento montado pelo PCP na V0, ajustando serviços e valores quando necessário antes do envio ao cliente.\nO orçamento revisado pode ser impresso em PDF para apresentação ao cliente.',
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
    title: 'Rastreabilidade e qualidade',
    question: 'Consigo reconstruir e comprovar tecnicamente tudo que aconteceu com essa OS?',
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
            'Em andamento',
          ),
          feature(
            'oficina/testes',
            'Resultados de testes',
            'É possível registrar resultados e observações dos testes realizados antes da liberação do equipamento.',
          ),
          feature(
            'oficina/qualidade',
            'Decisão de qualidade',
            'Um usuário autorizado registra a aprovação ou reprovação do serviço.\nUma reprovação pode devolver o serviço para correção.\nA decisão registra o responsável e o momento em que ocorreu.',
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
            'Em andamento',
          ),
          feature(
            'finalizacao/relatorio-pdf',
            'Resumo final imprimível da OS',
            'O sistema gera um resumo final imprimível da OS.\nO resumo contém os dados principais da OS, do cliente e do equipamento.\nO resumo descreve o trabalho efetivamente realizado, sem se limitar ao orçamento aprovado.',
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

// Capacidades transversais: exibidas fora das versões e excluídas de seus gates/progresso.
export const FOUNDATION_FEATURES: RoadmapFeature[] = [
  feature(
    'admin/usuarios',
    'Gestão de usuários',
    'O administrador consegue cadastrar, consultar, editar e desativar usuários do sistema.\nCada funcionário possui seu próprio login e um perfil de acesso: Admin, Mecânico, PCP, Comercial ou Supervisor de oficina.\nO perfil Supervisor de oficina pode ser atribuído a um usuário.\nUsuários ativos com perfil Mecânico ficam disponíveis para seleção como responsáveis nas telas da oficina.\nNa tela de usuários, cada mecânico fica associado a uma das três bancadas fixas da oficina.\nComo regra temporária, o perfil PCP recebe as mesmas permissões do perfil Admin.',
    'Em andamento',
    [0, 1, 2],
  ),
  feature(
    'arquivos/upload',
    'Upload e armazenamento de arquivos',
    'O usuário autenticado consegue enviar um arquivo para o armazenamento do sistema e consultar os metadados do upload.\nO registro informa o nome original, tipo, tamanho, chave de armazenamento, usuário responsável e data do upload.\nNo escopo atual, o arquivo não precisa estar vinculado a uma OS ou outra entidade do domínio.',
    undefined,
    [0, 1, 2],
  ),
];

const BRANCH_TOOLTIP_FEATURE_IDS: Record<string, string> = {
  'features/pcp/fila': 'oficina/diagnostico-minimo',
};

export function getRoadmapFeatureForBranch(branch: string): RoadmapFeature | undefined {
  const candidates = [
    ...ROADMAP.flatMap((version) => version.areas.flatMap((area) => area.features.filter((item) => item.branch === branch))),
    ...FOUNDATION_FEATURES.filter((item) => item.branch === branch),
  ];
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
