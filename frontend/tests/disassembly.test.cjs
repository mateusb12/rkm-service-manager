const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourceRoot = path.join(__dirname, '..', 'src');
const cache = new Map();
function loadModule(name) {
  if (cache.has(name)) return cache.get(name);
  const source = fs.readFileSync(path.join(sourceRoot, `${name}.ts`), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(
    compiled,
    {
      module,
      exports: module.exports,
      require: (id) => {
        if (!id.startsWith('.')) throw new Error(`Unexpected import: ${id}`);
        return loadModule(path.join(path.dirname(name), id));
      },
      Date,
      Math,
      String,
      Number,
      Set,
      Array,
      Object,
    },
    { filename: name },
  );
  cache.set(name, module.exports);
  return module.exports;
}

const {
  changeStartedComponents,
  createEmptyServiceEntry,
  createEmptyDisassemblyChecklist,
  getBudgetLineSolution,
  getDisassemblySnapshot,
  getManualBudgetItem,
  getServiceOrderBudgetLines,
  getSolutionQuantity,
  selectCylinderComponents,
} = loadModule('features/service-orders/model');
const { getMissingServiceEntryFields } = loadModule('features/service-orders/validation');

function prepared() {
  return {
    ...createEmptyServiceEntry(),
    orderType: 'Cilindro hidráulico',
    disassemblyOperator: 'Mecânico',
    cylinderInternalDiameter: '80',
    cylinderExternalDiameter: '95',
    cylinderLength: '500',
    cylinderStroke: '300',
    cylinderRodDiameter: '50',
    cylinderOptionalItems: ['Haste'],
    disassemblyChecklist: createEmptyDisassemblyChecklist(['Haste']),
  };
}

test('new orders have no fictitious disassembly time', () => {
  assert.equal(createEmptyServiceEntry().disassemblyStartedAt, '');
});

test('dimensions, components and start are required before advancing', () => {
  const form = prepared();
  form.cylinderStroke = '';
  assert.ok(getMissingServiceEntryFields(form, 'desmontagem').includes('Curso do cilindro'));
  assert.ok(getMissingServiceEntryFields(form, 'desmontagem').includes('início da desmontagem'));
  form.cylinderStroke = '300';
  form.cylinderOptionalItems = [];
  assert.ok(getMissingServiceEntryFields(form, 'desmontagem').includes('componentes do cilindro'));
});

test('only confirmed selected components complete the checklist', () => {
  const form = prepared();
  form.disassemblyStartedAt = '2026-01-01T12:00:00+00:00';
  form.disassemblyChecklist[0].status = 'Conforme';
  assert.ok(getMissingServiceEntryFields(form, 'desmontagem').includes('Haste: avaliação'));
  form.disassemblyChecklist[0].confirmedAt = '2026-01-01T12:00:00+00:00';
  assert.equal(getMissingServiceEntryFields(form, 'desmontagem').length, 0);
});

test('non-cylinder orders need no disassembly checklist', () => {
  assert.equal(getMissingServiceEntryFields({ ...prepared(), orderType: 'Acumulador' }, 'desmontagem').length, 0);
});

test('changing the selection keeps the data of components that stay and merges legacy names', () => {
  const previous = [
    { component: 'Garfo', status: '', budgetItem: 'Garfo novo' },
    { component: 'Haste', status: '' },
  ];
  const { cylinderOptionalItems, disassemblyChecklist } = selectCylinderComponents(['Garfo', 'Olhal', 'Camisa'], previous);
  assert.equal(cylinderOptionalItems.join(), 'Articulação,Camisa');
  assert.equal(disassemblyChecklist.map((item) => item.component).join(), 'Articulação,Camisa');
  assert.equal(disassemblyChecklist[0].budgetItem, 'Garfo novo');
});

test('the disassembly snapshot sees corrections but ignores budget edits', () => {
  const form = prepared();
  const [item] = form.disassemblyChecklist;
  const snapshot = getDisassemblySnapshot(form);
  assert.equal(getDisassemblySnapshot({ ...form, disassemblyChecklist: [{ ...item, budgetItem: 'Haste nova' }] }), snapshot);
  for (const correction of [
    { disassemblyChecklist: [{ ...item, diagnosis: 'Riscada' }] },
    { photos: { 'disassemblyChecklist-0': [{ id: 'photo' }] } },
    { cylinderStroke: '310' },
    { disassemblyOperator: 'Outro' },
  ]) {
    assert.notEqual(getDisassemblySnapshot({ ...form, ...correction }), snapshot);
  }
});

test('changing components after the start moves photos with their component and can be undone', () => {
  const saved = {
    ...prepared(),
    disassemblyChecklist: createEmptyDisassemblyChecklist(['Haste', 'Vedação']).map((item) => ({ ...item, status: 'Conforme' })),
    photos: { arrival: ['a'], 'disassemblyChecklist-0': ['haste'], 'disassemblyChecklist-1': ['vedacao'] },
  };
  const removed = { ...saved, ...changeStartedComponents(saved, ['Vedação'], saved) };
  assert.equal(removed.cylinderOptionalItems.join(), 'Vedação');
  assert.equal(
    JSON.stringify(removed.photos),
    JSON.stringify({ arrival: ['a'], 'disassemblyChecklist-0': ['vedacao'], 'disassemblyChecklist-1': [] }),
  );
  const restored = changeStartedComponents(removed, ['Vedação', 'Haste', 'Camisa'], saved);
  assert.equal(restored.disassemblyChecklist.map((item) => item.component + ':' + item.status).join(), 'Vedação:Conforme,Haste:Conforme,Camisa:');
  assert.equal(restored.photos['disassemblyChecklist-1'].join(), 'haste');
});

test('a component added during the budget must be assessed before advancing', () => {
  const form = { ...prepared(), disassemblyStartedAt: '2026-01-01T12:00:00+00:00' };
  assert.equal(getMissingServiceEntryFields(form, 'orcamento').join(), 'Haste: avaliação na desmontagem');
});

test('budget advancement requires an item and positive quantity for every nonconforming component', () => {
  const form = {
    disassemblyChecklist: [
      { component: 'Haste', status: 'Não conforme', budgetItem: 'Haste nova', budgetQuantity: '1', stockReceived: true },
      {
        component: 'Vedação',
        status: 'Não conforme',
        budgetItems: [
          { budgetItem: 'Retentor', budgetQuantity: '1', stockReceived: true },
          { budgetItem: 'Anel O-ring', budgetQuantity: '2', stockReceived: true },
        ],
      },
    ],
  };

  assert.equal(getMissingServiceEntryFields(form, 'orcamento').join(', '), '');

  form.disassemblyChecklist[0].stockReceived = false;
  assert.equal(getMissingServiceEntryFields(form, 'orcamento').join(', '), 'Haste — Haste nova: confirmar estoque');
  form.disassemblyChecklist[0].stockReceived = true;

  form.disassemblyChecklist[1].budgetItems[1].budgetQuantity = '0';
  assert.equal(getMissingServiceEntryFields(form, 'orcamento').join(', '), 'Vedação: quantidade');

  form.disassemblyChecklist[1].budgetItems[1] = { budgetItem: '', budgetQuantity: '2' };
  assert.equal(getMissingServiceEntryFields(form, 'orcamento').join(', '), 'Vedação: item do orçamento');
});

test('budget quantity comes from the disassembly solution until the user changes it', () => {
  for (const [solution, quantity] of [
    ['1-Raspador 155x174x7', '1'],
    ['2- raspador', '2'],
    ['3 parafusos', '3'],
    ['1,5- tubo', '1.5'],
    ['Substituir\n2- camisa nova 171x190x700', '2'],
    ['Usinagem', '1'],
    ['1-tarugo 175x50 1-tarugo 142x55', ''],
    ['', ''],
  ]) {
    assert.equal(getSolutionQuantity(solution), quantity, solution);
  }

  assert.equal(getManualBudgetItem('1- camisa nova 171x190x700').budgetItem, 'camisa nova 171x190x700');
  assert.equal(getManualBudgetItem('Brunimento').budgetItem, 'Brunimento');

  const quantities = (item) => getServiceOrderBudgetLines(item).map((line) => line.budgetQuantity);
  assert.equal(quantities({ component: 'Vedação', solution: '2- raspador\n4- anel' }).join(), '2,4');
  assert.equal(quantities({ component: 'Haste', solution: '2- haste', budgetQuantity: '' })[0], '2');
  assert.equal(quantities({ component: 'Haste', solution: '2- haste', budgetQuantity: '5' })[0], '5');
  assert.equal(quantities({ component: 'Haste', solution: '2- haste', budgetQuantity: null })[0], null);
});

test('untouched budget lines are named after the solution, but only when asked and never after being cleared', () => {
  const item = { component: 'Vedação', solution: '• 02 RASPADOR 90X100X5.4\n• 04 DH 90X102X4' };
  const describe = (budgetItem, options) =>
    getServiceOrderBudgetLines(budgetItem, options)
      .map((line) => `${line.budgetQuantity}|${line.budgetUnit}|${line.budgetItem}`)
      .join('; ');
  const suggest = { suggestItems: true };
  assert.equal(describe(item, suggest), '02|un|RASPADOR 90X100X5.4; 04|un|DH 90X102X4');
  assert.equal(describe(item), '02||; 04||');

  const cleared = { ...item, budgetItems: [{ budgetItem: null, budgetUnit: '', budgetQuantity: '2', solutionIndex: 0 }] };
  const [line] = getServiceOrderBudgetLines(cleared, suggest);
  assert.equal(line.budgetItem, null);
  assert.equal(getServiceOrderBudgetLines({ ...cleared, budgetItems: [line] }, suggest)[0].budgetItem, null);

  assert.equal(getServiceOrderBudgetLines({ component: 'Haste', solution: 'Substituir' }, suggest)[0].budgetItem, '');
  assert.equal(getServiceOrderBudgetLines({ ...item, budgetItems: [{ budgetItem: '', solutionIndex: null }] }, suggest)[0].budgetItem, '');
});

test('every component has one budget line per solution line, except budgets already saved as a single line', () => {
  const item = { component: 'Camisa', solution: 'Substituir\n2- camisa nova 171x190x700\n1- brunir camisa' };
  const lines = getServiceOrderBudgetLines(item);
  const describe = (budgetLines) => budgetLines.map((line) => `${line.budgetQuantity}|${getBudgetLineSolution(item, line)}`).join('; ');
  assert.equal(describe(lines), '2|2- camisa nova 171x190x700; 1|1- brunir camisa');

  // After removing the first line, the other keeps its own text.
  assert.equal(describe(getServiceOrderBudgetLines({ ...item, budgetItems: lines.slice(1) })), '1|1- brunir camisa');

  assert.equal(getServiceOrderBudgetLines({ component: 'Êmbolo', solution: '1-tarugo 175x50 1-tarugo 142x55 1-tarugo 120x50' }).length, 3);

  const saved = getServiceOrderBudgetLines({ ...item, budgetItem: 'Camisa', budgetQuantity: '1' });
  assert.equal(saved.length, 1);
  assert.equal(getBudgetLineSolution(item, saved[0]), '2- camisa nova 171x190x700');
});
