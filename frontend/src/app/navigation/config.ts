// @ts-nocheck

export const viewFromPath = (pathname) => {
  const view = pathname.replace(/^\/+/, '').split('/')[0];
  if (view === 'delete') return 'receiving'; // tela de exclusão de OS fica sob Recebimento
  return view && SIDEBAR_ITEMS.some((item) => item.key === view) ? view : 'dashboard';
};

export const SIDEBAR_ITEMS = [
  /* VISÃO GERAL */
  {
    key: 'dashboard',
    label: 'Painel',
    group: 'Visão geral',
    status: 'incomplete',
    permissions: ['ui.dashboard'],
    icon: 'M3 12l2-2 4 4 8-8 4 4',
  },

  /* CICLO OPERACIONAL */
  {
    key: 'receiving',
    label: 'Recebimento / Entrada',
    group: 'Operação',
    status: 'incomplete',
    placeholder: true,
    source: 'Serviços → Ordens de serviço',
    description: 'Entrada da peça/equipamento, abertura da OS e identificação inicial.',
    permissions: ['ui.receiving'],
    icon: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5',
  },
  {
    key: 'inspection',
    label: 'Peritagem',
    group: 'Oficina',
    status: 'missing',
    placeholder: true,
    source: 'Serviços → Ordens de serviço → Peritagem',
    description: 'Peritagem, inspeção, diagnóstico e decisão técnica.',
    permissions: ['ui.inspection'],
    icon: 'M9 3h6M10 3v4M8 8h8l2 12H6L8 8z',
  },
  {
    key: 'execution',
    label: 'Em Execução',
    group: 'Oficina',
    status: 'missing',
    placeholder: true,
    source: 'Ordens de serviço e fluxo operacional',
    description: 'Execução técnica do serviço e acompanhamento do progresso.',
    permissions: ['ui.execution'],
    icon: 'M5 12h14M12 5v14',
  },
  {
    key: 'finished',
    label: 'Finalizados',
    group: 'Operação',
    status: 'missing',
    placeholder: true,
    source: 'Serviços → Finalizados',
    description: 'Histórico de serviços concluídos e encerrados.',
    permissions: ['ui.finished'],
    icon: 'M5 13l4 4L19 7',
  },

  /* OFICINA */
  {
    key: 'workshop-benches',
    label: 'Bancadas',
    group: 'Oficina',
    status: 'incomplete',
    disabled: true,
    description: 'Cadastro de bancadas e acompanhamento da ocupação.',
    permissions: ['ui.workshop_benches'],
    icon: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
  },

  /* PLANEJAMENTO */
  {
    key: 'roadmap',
    label: 'Roadmap',
    group: 'Planejamento',
    status: 'ok',
    placeholder: true,
    description: 'hello world',
    permissions: ['ui.roadmap'],
    icon: 'M4 5h16M4 12h16M4 19h10',
  },

  /* ITs */

  /* GESTÃO */
  {
    key: 'files',
    label: 'Arquivos',
    group: 'Gestão',
    status: 'incomplete',
    placeholder: true,
    description: 'Centralização dos arquivos e documentos da operação.',
    permissions: ['ui.files'],
    icon: 'M4 5a2 2 0 012-2h4l2 2h6a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V5z',
  },
  {
    key: 'users',
    label: 'Usuários',
    group: 'Gestão',
    status: 'ok',
    permissions: ['ui.users'],
    icon: 'users-round',
  },
  {
    key: 'pcp-clients',
    label: 'Clientes',
    group: 'PCP',
    status: 'ok',
    permissions: ['ui.pcp_clients'],
    icon: 'users-round',
  },
  /* COMERCIAL */
  {
    key: 'commercial-price-catalog',
    label: 'Tabela de preços',
    group: 'Comercial',
    status: 'incomplete',
    permissions: ['ui.price_catalog'],
    icon: 'table-properties',
  },

  /* FERRAMENTAS */
  {
    key: 'populator',
    label: 'Populador',
    group: 'Ferramentas',
    status: 'ok',
    permissions: ['ui.populator'],
    icon: 'M4 6c0-2 16-2 16 0s-16 2-16 0Zm0 0v12c0 2 16 2 16 0V6M4 12c0 2 16 2 16 0',
  },
];

export const SIDEBAR_STATUS_LABEL = {
  ok: 'OK',
  incomplete: 'INCOMPLETO',
  missing: 'INEXISTENTE',
};
