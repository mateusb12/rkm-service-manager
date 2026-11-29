import { getServiceOrderBudgetLines, isCylinderOrderType } from './model';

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
    ['receivedBy', 'Responsável pelo recebimento'],
  ],
  desmontagem: [['disassemblyOperator', 'Responsável pela desmontagem']],
  orcamento: [],
  entrega: [['dispatchMethod', 'Forma de entrega']],
};

export const getMissingServiceEntryFields = (form, stageId) => {
  if (
    stageId === 'desmontagem' &&
    isCylinderOrderType(form.orderType) &&
    !form.disassemblyTimingVersion &&
    ['orcamento', 'reparo', 'entrega'].includes(form.stage)
  )
    return [];
  const missing = (REQUIRED_FIELDS_BY_STAGE[stageId] || []).filter(([key]) => !String(form[key] || '').trim()).map(([, label]) => label);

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
      });
  }

  if (stageId === 'desmontagem' && isCylinderOrderType(form.orderType)) {
    const checklist = Array.isArray(form.disassemblyChecklist) ? form.disassemblyChecklist : [];
    const selectedComponents = Array.isArray(form.cylinderOptionalItems) ? form.cylinderOptionalItems : [];
    if (!form.disassemblyTimingVersion) missing.push('início da desmontagem');
    if (form.disassemblyTimingVersion && !form.disassemblyComplete) missing.push('conclusão do checklist');
    if (!selectedComponents.length) missing.push('componentes do cilindro');
    selectedComponents.forEach((component) => {
      const item = checklist.find((checklistItem) => checklistItem.component === component) || { component, status: '', notes: '' };
      if (!item.confirmedAt) missing.push(`${component}: avaliação`);
      if (item.status === 'Não conforme' && !String(item.notes || '').trim()) {
        missing.push(`${component}: motivo da não conformidade`);
      }
    });
  }

  if (stageId === 'desmontagem' && isCylinderOrderType(form.orderType)) {
    [
      ['cylinderInternalDiameter', 'Diâmetro interno do cilindro'],
      ['cylinderExternalDiameter', 'Diâmetro externo do cilindro'],
      ['cylinderLength', 'Comprimento do cilindro'],
      ['cylinderStroke', 'Curso do cilindro'],
      ['cylinderRodDiameter', 'Diâmetro da haste'],
    ].forEach(([key, label]) => {
      if (!Number.isFinite(Number(form[key])) || Number(form[key]) <= 0) missing.push(label);
    });
  }

  return missing;
};
