import { getServiceOrderBudgetLines, isCylinderOrderType } from './model';
import { getReadiness } from '../../shared/validation/readiness';

const REQUIRED_FIELDS_BY_STAGE = {
  recebimento: [
    ['orderNumber', 'Nº da OS'],
    ['clientId', 'Cliente'],
    ['client', 'Cliente'],
  ],
  identificacao: [
    ['orderType', 'Categoria do equipamento'],
    ['equipment', 'Equipamento'],
    ['arrivalMethod', 'Como chegou'],
    ['disassemblyOperator', 'Responsável pela desmontagem'],
  ],
  desmontagem: [['disassemblyOperator', 'Responsável pela desmontagem']],
  orcamento: [],
  entrega: [['dispatchMethod', 'Forma de entrega']],
};

const getCylinderDisassemblySetupBlockers = (form) => {
  const operator = String(form.disassemblyOperator || '').trim() ? [] : ['Responsável pela desmontagem'];
  const selectedComponents = Array.isArray(form.cylinderOptionalItems) ? form.cylinderOptionalItems : [];
  const components = selectedComponents.length ? [] : ['componentes do cilindro'];
  const dimensions = [
    ['cylinderInternalDiameter', 'Diâmetro interno do cilindro'],
    ['cylinderExternalDiameter', 'Diâmetro externo do cilindro'],
    ['cylinderLength', 'Comprimento do cilindro'],
    ['cylinderStroke', 'Curso do cilindro'],
    ['cylinderRodDiameter', 'Diâmetro da haste'],
  ]
    .filter(([key]) => !Number.isFinite(Number(form[key])) || Number(form[key]) <= 0)
    .map(([, label]) => label);

  return { operator, components, dimensions };
};

export const getCylinderDisassemblyStartReadiness = (form, checklist) => {
  const setup = getCylinderDisassemblySetupBlockers(form);
  const blockers = [...setup.operator, ...setup.components, ...setup.dimensions];

  if (!form.id) blockers.unshift('ordem de serviço');
  if (!checklist.length || checklist.map((item) => item.component).join('|') !== (form.cylinderOptionalItems || []).join('|')) {
    blockers.push('checklist de componentes');
  }

  return getReadiness(blockers);
};

export const getMissingServiceEntryFields = (form, stageId) => {
  if (
    stageId === 'desmontagem' &&
    isCylinderOrderType(form.orderType) &&
    !form.disassemblyTimingVersion &&
    ['orcamento', 'reparo', 'entrega'].includes(form.stage)
  )
    return [];
  const cylinderDisassembly = stageId === 'desmontagem' && isCylinderOrderType(form.orderType);
  const missing = cylinderDisassembly
    ? []
    : (REQUIRED_FIELDS_BY_STAGE[stageId] || []).filter(([key]) => !String(form[key] || '').trim()).map(([, label]) => label);

  if (stageId === 'orcamento') {
    const checklist = Array.isArray(form.disassemblyChecklist) ? form.disassemblyChecklist : [];
    checklist
      .filter((item) => item.status === 'Não conforme')
      .forEach((item) => {
        const budgetLines = getServiceOrderBudgetLines(item);
        const namedBudgetLines = budgetLines.filter((line) => String(line.budgetItem || '').trim());

        if (namedBudgetLines.length === 0 || namedBudgetLines.length !== budgetLines.length) {
          missing.push(`${item.component}: item do orçamento`);
          return;
        }
        if (namedBudgetLines.some((line) => !Number.isFinite(Number(line.budgetQuantity)) || Number(line.budgetQuantity) <= 0)) {
          missing.push(`${item.component}: quantidade`);
        }
        namedBudgetLines
          .filter((line) => !line.stockReceived)
          .forEach((line) => missing.push(`${item.component} — ${line.budgetItem}: confirmar estoque`));
      });
  }

  if (stageId === 'reparo') {
    const checklist = Array.isArray(form.disassemblyChecklist) ? form.disassemblyChecklist : [];
    const tasks = checklist
      .filter((item) => item.status === 'Não conforme')
      .flatMap((item) =>
        getServiceOrderBudgetLines(item)
          .filter((line) => String(line.budgetItem || '').trim())
          .map((line) => ({ component: item.component, line })),
      );

    if (!form.repairMechanicAssignedAt) missing.push('mecânico responsável');
    if (!form.repairTimingVersion) missing.push('início da execução');
    if (!tasks.length) missing.push('itens definidos no orçamento');
    tasks.filter(({ line }) => !line.repairCompletedAt).forEach(({ component, line }) => missing.push(`${component}: ${line.budgetItem} concluído`));
  }

  if (stageId === 'desmontagem' && isCylinderOrderType(form.orderType)) {
    const checklist = Array.isArray(form.disassemblyChecklist) ? form.disassemblyChecklist : [];
    const selectedComponents = Array.isArray(form.cylinderOptionalItems) ? form.cylinderOptionalItems : [];
    const setup = getCylinderDisassemblySetupBlockers(form);
    missing.push(...setup.operator);
    if (!form.disassemblyTimingVersion) missing.push('início da desmontagem');
    if (form.disassemblyTimingVersion && !form.disassemblyComplete) missing.push('conclusão do checklist');
    missing.push(...setup.components);
    selectedComponents.forEach((component) => {
      const item = checklist.find((checklistItem) => checklistItem.component === component) || { component, status: '', diagnosis: '', solution: '' };
      if (!item.confirmedAt) missing.push(`${component}: avaliação`);
      if (item.status === 'Não conforme') {
        if (!String(item.diagnosis || '').trim()) missing.push(`${component}: diagnóstico`);
        if (!String(item.solution || '').trim()) missing.push(`${component}: solução`);
      }
    });

    missing.push(...setup.dimensions);
  }

  return missing;
};
