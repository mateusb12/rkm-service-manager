// @ts-nocheck
import { formatDateLabel } from '../../shared/utils/date';

export const formatOperationalDate = formatDateLabel;

export const formatOperationalAge = (value) => {
  if (!value) return '—';

  const source = String(value);
  const parts = source.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const openedAt = parts
    ? { year: Number(parts[1]), month: Number(parts[2]) - 1, day: Number(parts[3]) }
    : (() => {
        const parsed = new Date(source);
        return Number.isNaN(parsed.getTime()) ? null : { year: parsed.getFullYear(), month: parsed.getMonth(), day: parsed.getDate() };
      })();
  if (!openedAt) return '—';

  const today = new Date();
  let months = (today.getFullYear() - openedAt.year) * 12 + today.getMonth() - openedAt.month;
  if (today.getDate() < openedAt.day) months -= 1;
  if (months > 0) return `${months}m`;

  const openedDay = Date.UTC(openedAt.year, openedAt.month, openedAt.day);
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.max(0, Math.floor((todayDay - openedDay) / 86400000));
  return `${days}d`;
};

export const mapServiceEntryToOperationalService = (entry, stages = []) => {
  const stageIndex = stages.findIndex((stage) => stage.id === entry.stage);
  const currentStage = stageIndex < 0 ? null : stages[stageIndex];

  return {
    entryId: entry.id,
    id: entry.orderNumber || entry.id,
    client: entry.client || 'Cliente não informado',
    equipment: entry.equipment || 'Equipamento não informado',
    seller: entry.seller || '—',
    tech: entry.serviceResponsible || entry.expertTechnician || entry.disassemblyOperator || 'Não atribuído',
    date: formatOperationalDate(entry.updatedAt || entry.openingDate),
    age: formatOperationalAge(entry.openingDate || entry.createdAt),
    status: entry.status || 'Recebido',
    awaitingDisassembly: Boolean(entry.awaitingDisassembly),
    awaitingCustomerApproval: Boolean(entry.awaitingCustomerApproval),
    awaitingRepair: Boolean(entry.awaitingRepair) && ['orcamento', 'reparo'].includes(entry.stage),
    repairItemsCompleted: Boolean(entry.repairItemsCompleted),
    priority: entry.urgent ? 'Alta' : 'Média',
    step: stageIndex < 0 ? 1 : stageIndex + 1,
    stepTotal: stages.length || 6,
    stageLabel: currentStage?.label || entry.stageLabel || 'Recebimento',
    stageLabels: stages.map((stage) => stage.label),
  };
};
