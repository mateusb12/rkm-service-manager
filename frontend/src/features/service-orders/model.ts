// @ts-nocheck

/*
 * Shared Service Entry domain primitives.
 *
 * Keep this module free from React and browser persistence so
 * ServiceOrderView and import/populator workflows can reuse
 * the same defaults and normalization rules.
 */

export const generateOrderNumber = () => String(Math.floor(100000 + Math.random() * 900000));

export const SERVICE_ENTRY_DEFAULT_STAGES = [
  { id: 'recebimento', label: 'Recebimento', status: 'Recebido', canView: true },
  { id: 'identificacao', label: 'Identificação', status: 'Em identificação', canView: true },
  { id: 'desmontagem', label: 'Desmontagem', status: 'Em desmontagem', canView: true },
  { id: 'orcamento', label: 'Orçamento', status: 'Em orçamento', canView: true },
  { id: 'reparo', label: 'Execução', status: 'Em execução', canView: true },
  { id: 'entrega', label: 'Entrega', status: 'Em entrega', canView: true },
];

export const SERVICE_ENTRY_STAGE_RESPONSIBILITIES = {
  recebimento: 'PCP',
  identificacao: 'PCP',
  desmontagem: 'Mecânico',
  orcamento: 'Comercial',
  reparo: 'Mecânico',
  entrega: 'Comercial',
};

export const CYLINDER_HEALTH_COMPONENTS = ['Camisa', 'Haste', 'Êmbolo', 'Cabeçote', 'Vedação', 'Articulação', 'Pintura'];

export const CYLINDER_OPTIONAL_ITEMS = CYLINDER_HEALTH_COMPONENTS;

export const CYLINDER_ORDER_TYPES = ['Cilindro hidráulico', 'Cilindro pneumático'];

export const isCylinderOrderType = (orderType) => orderType === 'Cilindro' || CYLINDER_ORDER_TYPES.includes(orderType);

const LEGACY_CYLINDER_COMPONENTS = {
  'Cabeçote dianteiro': 'Cabeçote',
  'Cabeçote traseiro': 'Cabeçote',
  Vedações: 'Vedação',
  'Articulação dianteira': 'Articulação',
  'Articulação traseira': 'Articulação',
  Garfo: 'Articulação',
  Conexão: 'Articulação',
  Olhal: 'Articulação',
  Munhão: 'Articulação',
  Outros: null,
  Outro: null,
};

export const normalizeCylinderComponent = (component) => LEGACY_CYLINDER_COMPONENTS[component] || component;

export const normalizeCylinderComponents = (components = []) => [
  ...new Set(components.map(normalizeCylinderComponent).filter((component) => CYLINDER_HEALTH_COMPONENTS.includes(component))),
];

export const createEmptyDisassemblyChecklist = (components = []) =>
  components.map((component) => ({
    component,
    status: '',
    diagnosis: '',
    solution: '',
    firstAssessedAt: null,
    confirmedAt: null,
    confirmedBy: null,
    budgetItem: '',
    budgetItemId: null,
    budgetUnit: '',
    budgetUnitPriceCents: 0,
    budgetQuantity: '',
    stockReceived: false,
    budgetItems: [],
  }));

export const normalizeDisassemblyChecklist = (checklist = []) =>
  checklist.map((item) => ({
    ...item,
    diagnosis: item.diagnosis ?? item.notes ?? '',
    solution: item.solution ?? '',
  }));

export const updateDisassemblyStatus = (item, status) => ({
  ...item,
  status,
  ...(status === 'Conforme' ? { diagnosis: '', solution: '' } : {}),
});

export const formatDisassemblySolution = (item) =>
  item.component === 'Vedação'
    ? String(item.solution || '')
        .split('\n')
        .map((line) => line.replace(/^\s*(?:•|[-*])\s*/, '').trim())
        .filter(Boolean)
        .join('; ')
    : item.solution || '';

export const getDisassemblySolutionLines = (item) => {
  if (item.component !== 'Vedação') return [formatDisassemblySolution(item) || '—'];

  const lines = String(item.solution || '')
    .split(/[\n;]/)
    .map((line) => line.replace(/^\s*(?:•|[-*])\s*/, '').trim())
    .filter(Boolean);
  return lines.length ? lines : ['—'];
};

export const getServiceOrderBudgetLines = (item) => {
  const emptyLine = {
    budgetItem: '',
    budgetItemId: null,
    budgetUnit: '',
    budgetUnitPriceCents: 0,
    budgetQuantity: '',
    stockReceived: false,
  };

  if (item.component === 'Vedação') {
    if (Array.isArray(item.budgetItems) && item.budgetItems.length > 0) return item.budgetItems;
    if (item.budgetItem) return [{ ...emptyLine, ...item }];
    return getDisassemblySolutionLines(item)
      .filter((line) => line !== '—')
      .map(() => ({ ...emptyLine }));
  }

  return [
    {
      ...emptyLine,
      budgetItem: item.budgetItem || '',
      budgetItemId: item.budgetItemId || null,
      budgetUnit: item.budgetUnit || '',
      budgetUnitPriceCents: item.budgetUnitPriceCents || 0,
      budgetQuantity: item.budgetQuantity || '',
      stockReceived: Boolean(item.stockReceived),
      repairCompletedAt: item.repairCompletedAt || null,
      repairCompletedBy: item.repairCompletedBy || null,
    },
  ];
};

export const createEmptyServiceEntry = () => ({
  orderType: '',
  orderNumber: generateOrderNumber(),
  previousOrderNumber: '',
  expectedDeliveryDate: '',
  urgent: false,

  client: '',
  clientId: null,
  clientReference: '',
  requester: '',
  openingDate: new Date().toISOString().slice(0, 10),
  invoiceNumber: '',
  invoiceFileId: null,
  invoiceFile: null,

  equipment: '',
  claimedDefect: '',
  cylinderInternalDiameter: '',
  cylinderExternalDiameter: '',
  cylinderLength: '',
  cylinderStroke: '',
  cylinderRodDiameter: '',
  cylinderOptionalItems: [],
  cylinderOptionalItemsOther: '',

  shippingNotes: '',
  equipmentLocation: '',
  serviceResponsible: '',
  expertTechnician: '',

  hydraulic: true,
  pneumatic: false,
  fluidApplication: '',
  arrivalMethod: '',
  receivedBy: '',
  seller: '',
  deliveredBy: '',
  receivedAccessories: '',
  disassemblyOperator: '',
  disassemblyStartedAt: '',
  disassemblyEndedAt: '',
  disassemblyComplete: false,
  disassemblyControlled: false,
  repairMechanic: '',
  repairMechanicAssignedAt: '',
  repairMechanicAssignedBy: null,
  repairStartedAt: '',
  repairTimingVersion: 0,
  repairCompletedAt: '',
  partsSeparated: false,
  oilCollected: false,
  disassemblyNotes: '',
  disassemblyChecklist: createEmptyDisassemblyChecklist(),
  partsDisposition: '',
  diagnosis: '',
  measurements: '',
  repairRecommendation: '',
  approvalRequired: false,
  approvalStatus: 'Pendente',
  approvalDecisionAt: '',
  materialStatus: 'A verificar',
  approvalReference: '',
  workPerformed: '',
  testResult: '',
  qualityApproved: false,
  dispatchMethod: '',
  dispatchReference: '',
  dispatchNotes: '',
  dispatched: false,
  photos: { arrival: [], disassembly: [], diagnosis: [], execution: [], dispatch: [] },
});

export const normalizeOrderNumber = (value) => {
  const clean = String(value || '')
    .trim()
    .toUpperCase();

  if (!clean) return '';

  return clean.startsWith('OS-') ? clean : `OS-${clean}`;
};

export const getServiceEntryStageIndex = (stages, stage) => {
  const index = stages.findIndex((item) => item.id === stage);
  return index < 0 ? 0 : index;
};
