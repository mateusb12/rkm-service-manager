// @ts-nocheck

/*
 * Shared Service Entry domain primitives.
 *
 * Keep this module free from React and browser persistence so
 * ServiceOrderView and import workflows can reuse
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

export const CYLINDER_DIMENSIONS = [
  { key: 'cylinderInternalDiameter', label: 'Diâmetro interno', placeholder: 'Ex.: 80' },
  { key: 'cylinderExternalDiameter', label: 'Diâmetro externo', placeholder: 'Ex.: 95' },
  { key: 'cylinderLength', label: 'Comprimento da camisa', placeholder: 'Ex.: 500' },
  { key: 'cylinderRodDiameter', label: 'Diâmetro externo da haste', placeholder: 'Ex.: 50' },
  { key: 'cylinderRodLength', label: 'Comprimento da haste', placeholder: 'Ex.: 600' },
  { key: 'cylinderStroke', label: 'Curso da haste', placeholder: 'Ex.: 300' },
];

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

const normalizeCylinderComponent = (component) => LEGACY_CYLINDER_COMPONENTS[component] || component;

const normalizeCylinderComponents = (components = []) => [
  ...new Set(components.map(normalizeCylinderComponent).filter((component) => CYLINDER_HEALTH_COMPONENTS.includes(component))),
];

export const createEmptyDisassemblyChecklist = (components = []) =>
  components.map((component) => ({
    component,
    status: '',
    diagnosis: '',
    solution: '',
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

export const selectCylinderComponents = (selected, checklist) => {
  const cylinderOptionalItems = normalizeCylinderComponents(selected);
  return {
    cylinderOptionalItems,
    disassemblyChecklist: cylinderOptionalItems.map((component) => {
      const existing = checklist.find((item) => normalizeCylinderComponent(item.component) === component);
      return existing ? { ...existing, component } : createEmptyDisassemblyChecklist([component])[0];
    }),
  };
};

/** Everything the disassembly step can change, to tell whether someone else corrected it meanwhile. */
export const getDisassemblySnapshot = (entry) => {
  const checklist = entry.disassemblyChecklist || [];
  return JSON.stringify([
    entry.disassemblyOperator || '',
    CYLINDER_DIMENSIONS.map(({ key }) => String(entry[key] || '')),
    checklist.map((item, index) => [
      item.component,
      item.status || '',
      item.diagnosis || '',
      item.solution || '',
      item.confirmedAt || '',
      (entry.photos?.[`disassemblyChecklist-${index}`] || []).map((photo) => photo.id),
    ]),
  ]);
};

export const hasBudget = (item) => Boolean(item.budgetItem || (item.budgetItems || []).some((line) => line.budgetItem));

/**
 * Changes the components of a started disassembly. Photos are stored by checklist position, so they move with
 * their component; one removed and selected again before saving gets back what `saved` has for it.
 */
export const changeStartedComponents = (form, selected, saved) => {
  const checklistWithPhotos = (entry) =>
    (entry?.disassemblyChecklist || []).map((item, index) => ({ item, photos: entry.photos?.[`disassemblyChecklist-${index}`] || [] }));
  const current = checklistWithPhotos(form);
  const kept = current.filter(({ item }) => selected.includes(item.component));
  const added = selected
    .filter((component) => !kept.some(({ item }) => item.component === component))
    .map(
      (component) =>
        checklistWithPhotos(saved).find(({ item }) => item.component === component) || {
          item: createEmptyDisassemblyChecklist([component])[0],
          photos: [],
        },
    );
  const next = [...kept, ...added];
  const photos = { ...form.photos };
  current.forEach((_, index) => (photos[`disassemblyChecklist-${index}`] = []));
  next.forEach((entry, index) => (photos[`disassemblyChecklist-${index}`] = entry.photos));
  const disassemblyChecklist = next.map(({ item }) => item);
  return { cylinderOptionalItems: disassemblyChecklist.map((item) => item.component), disassemblyChecklist, photos };
};

export const updateDisassemblyStatus = (item, status) => ({
  ...item,
  status,
  ...(status === 'Conforme' ? { diagnosis: '', solution: '' } : {}),
});

export const getDisassemblySolutionLines = (item) => {
  const lines = String(item.solution || '')
    // Older solutions may have several "1-item" entries on the same text line.
    .split(/[\n;]|\s+(?=\d+(?:[.,]\d+)?[-–](?:\s|\p{L}))/u)
    .map((line) => line.replace(/^\s*(?:•|[-*])\s*/, '').trim())
    .filter(Boolean);
  return lines.length ? lines : ['—'];
};

/** Disassembly solution line a budget line refers to; none when the line was added by hand. */
export const getBudgetLineSolution = (item, line) => getDisassemblySolutionLines(item)[line.solutionIndex] || '—';

/**
 * Quantity written in a disassembly solution ("2- raspador", "2 raspadores"); text without one counts as 1.
 * Empty when the text has several quantities, because a single budget line cannot represent them.
 */
export const getSolutionQuantity = (solution) => {
  const text = String(solution || '').trim();
  if (!text || text === '—') return '';
  const quantities = [...text.matchAll(/(?:^|[\s;•*])(\d+(?:[.,]\d+)?)[-–](?=\s|\p{L})/gu)].map((match) => match[1]);
  if (quantities.length > 1) return '';
  const quantity = quantities[0] || text.match(/^(\d+(?:[.,]\d+)?)\s+(?:[-–]\s*)?(?=\p{L})/u)?.[1] || '1';
  return quantity.replace(',', '.');
};

/** Item name and quantity written in a disassembly solution, for lines without a catalog item. */
export const getManualBudgetItem = (description) => {
  const text = String(description || '').trim();
  const budgetQuantity = getSolutionQuantity(text);
  return {
    budgetItem: budgetQuantity ? text.replace(/^\d+(?:[.,]\d+)?(?:\s*[-–]\s*|\s+)(?=\S)/, '') : text,
    budgetQuantity: budgetQuantity || '1',
  };
};

/**
 * One budget line per disassembly solution line. Budgets saved as a single line per component stay that way.
 * `suggestItems` names the untouched lines after the solution. Use it only while the order is in the budget stage:
 * later stages must show what was saved.
 */
export const getServiceOrderBudgetLines = (item, { suggestItems = false } = {}) => {
  // A manual line (unit without catalog item) saved without a name takes the one written in the disassembly solution.
  // '' was never filled in; null was cleared by the user and must stay empty.
  const getSuggestedName = (line, solutionIndex) => {
    if (line.budgetItem || line.budgetItem === null || line.budgetItemId != null || !(line.budgetUnit || suggestItems)) return '';
    const solution = getBudgetLineSolution(item, { solutionIndex });
    return solution === '—' || solution.toLocaleLowerCase('pt-BR') === 'substituir' ? '' : getManualBudgetItem(solution).budgetItem;
  };
  const createNamedLine = (line, solutionIndex) => {
    const suggestedName = getSuggestedName(line, solutionIndex);
    return suggestedName
      ? { budgetItem: suggestedName, budgetUnit: line.budgetUnit || 'un' }
      : { budgetItem: line.budgetItem === null ? null : line.budgetItem || '', budgetUnit: line.budgetUnit || '' };
  };
  const createLine = (line, solutionIndex) => ({
    budgetItemId: null,
    budgetUnitPriceCents: 0,
    stockReceived: false,
    ...line,
    ...createNamedLine(line, solutionIndex),
    solutionIndex,
    // '' was never filled in; null was cleared by the user and must stay empty.
    budgetQuantity:
      line.budgetQuantity || (line.budgetQuantity === null ? null : getSolutionQuantity(getBudgetLineSolution(item, { solutionIndex }))),
  });

  if (Array.isArray(item.budgetItems) && item.budgetItems.length > 0)
    return item.budgetItems.map((line, index) => createLine(line, line.solutionIndex === undefined ? index : line.solutionIndex));

  const solutions = getDisassemblySolutionLines(item)
    .map((text, index) => ({ text, index }))
    .filter(({ text }) => text.toLocaleLowerCase('pt-BR') !== 'substituir');
  if (item.budgetItem || solutions.length <= 1) {
    return [
      createLine(
        {
          budgetItem: item.budgetItem,
          budgetItemId: item.budgetItemId || null,
          budgetUnit: item.budgetUnit || '',
          budgetUnitPriceCents: item.budgetUnitPriceCents || 0,
          budgetQuantity: item.budgetQuantity,
          stockReceived: Boolean(item.stockReceived),
          repairCompletedAt: item.repairCompletedAt || null,
          repairCompletedBy: item.repairCompletedBy || null,
        },
        solutions[0]?.index ?? 0,
      ),
    ];
  }
  return solutions.map(({ index }) => createLine({}, index));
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
  cylinderRodLength: '',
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
  photos: { arrival: [], disassembly: [], diagnosis: [], execution: [] },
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
