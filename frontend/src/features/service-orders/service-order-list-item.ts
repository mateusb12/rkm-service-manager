// @ts-nocheck
import { formatDateLabel } from '../../shared/utils/date';

export const formatServiceOrderAge = (value) => {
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

export const mapServiceOrderToServiceOrderListItem = (serviceOrder, stages = []) => {
  const stageIndex = stages.findIndex((stage) => stage.id === serviceOrder.stage);
  const currentStage = stageIndex < 0 ? null : stages[stageIndex];

  return {
    entryId: serviceOrder.id,
    id: serviceOrder.orderNumber || serviceOrder.id,
    client: serviceOrder.client || 'Cliente não informado',
    equipment: serviceOrder.equipment || 'Equipamento não informado',
    arrivalPhoto: (serviceOrder.photos?.arrival || []).find((photo) => photo?.key && photo.contentType?.startsWith('image/') && !photo.demo) || null,
    seller: serviceOrder.seller || '—',
    tech: serviceOrder.serviceResponsible || serviceOrder.expertTechnician || serviceOrder.disassemblyOperator || 'Não atribuído',
    date: formatDateLabel(serviceOrder.updatedAt || serviceOrder.openingDate),
    age: formatServiceOrderAge(serviceOrder.openingDate || serviceOrder.createdAt),
    status: serviceOrder.status || 'Recebido',
    awaitingDisassembly: Boolean(serviceOrder.awaitingDisassembly),
    awaitingCustomerApproval: Boolean(serviceOrder.awaitingCustomerApproval),
    awaitingRepair: Boolean(serviceOrder.awaitingRepair) && ['orcamento', 'reparo'].includes(serviceOrder.stage),
    repairItemsCompleted: Boolean(serviceOrder.repairItemsCompleted),
    priority: serviceOrder.urgent ? 'Alta' : 'Média',
    step: stageIndex < 0 ? 1 : stageIndex + 1,
    stepTotal: stages.length || 6,
    stageLabel: currentStage?.label || serviceOrder.stageLabel || 'Recebimento',
    stageLabels: stages.map((stage) => stage.label),
  };
};
