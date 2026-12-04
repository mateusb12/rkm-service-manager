// @ts-nocheck
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ArrowLeft, ArrowRight, Check, Plus, Save } from 'lucide-react';
import { ReadinessButton } from '../../shared/ui/ReadinessButton';
import { getReadiness } from '../../shared/validation/readiness';

import {
  createEmptyServiceEntry,
  createEmptyDisassemblyChecklist,
  getServiceEntryStageIndex,
  normalizeOrderNumber,
  normalizeCylinderComponent,
  normalizeCylinderComponents,
  normalizeDisassemblyChecklist,
  updateDisassemblyStatus,
  SERVICE_ENTRY_DEFAULT_STAGES,
  SERVICE_ENTRY_STAGE_RESPONSIBILITIES,
} from './model';
import { getServiceEntry, loadServiceEntries, loadServiceEntryStages, saveServiceEntry } from './service';
import { deleteServiceEntryPhoto } from './photo-storage';
import { getMissingServiceEntryFields } from './validation';
import { createDemoServiceEntry } from './demo-fixture';
import { ServiceOrderStepNavigator } from './ServiceOrderStepNavigator';
import { LizyReferenceCard } from '../../shared/dev/lizy-reference';
import { useLocalDevelopment } from '../../shared/dev/local-development';
import { formatLongDateBR } from '../../shared/utils/date';
import { deleteFile, fetchFile, uploadFile } from '../files/service';
import { ServiceEntrySection } from './stages/common';
import { SERVICE_ENTRY_ORDER_TYPE_ICONS } from './stages/constants';
import { ServiceOrderReceptionStep } from './stages/ReceptionStep';
import { ServiceOrderIdentificationStep } from './stages/IdentificationStep';
import { ServiceOrderDisassemblyStep } from './stages/DisassemblyStep';
import { ServiceOrderBudgetStep } from './stages/BudgetStep';
import { ServiceOrderRepairStep } from './stages/RepairStep';
import { ServiceOrderDispatchStep } from './stages/DispatchStep';
import { can } from '../auth/security/capabilities';

const getFileFingerprint = async (fileOrBlob) => {
  const digest = await crypto.subtle.digest('SHA-256', await fileOrBlob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const getBudgetSnapshot = (entry) =>
  JSON.stringify(
    (entry.disassemblyChecklist || []).map((item) => ({
      component: item.component,
      budgetItem: item.budgetItem,
      budgetItemId: item.budgetItemId,
      budgetUnit: item.budgetUnit,
      budgetUnitPriceCents: item.budgetUnitPriceCents,
      budgetQuantity: item.budgetQuantity,
      stockReceived: item.stockReceived,
      budgetItems: item.budgetItems,
    })),
  );

const serviceOrderNumberCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const getOrderNumberLines = (orderNumber) => {
  const match = String(orderNumber || '').match(/^(.*?)(\d{4}-\d+)$/);
  return match ? [match[1], match[2]] : [String(orderNumber || '')];
};

const getNextOrderNumber = (entries) => {
  const latest = entries.reduce((currentLatest, entry) => {
    const match = String(entry.orderNumber || entry.id || '')
      .replace(/\s+/g, '')
      .match(/^OS-LD\.TC-(\d{4})-(\d+)$/i);
    if (!match) return currentLatest;

    const candidate = { year: Number(match[1]), sequence: Number(match[2]) };
    if (
      !currentLatest ||
      candidate.year > currentLatest.year ||
      (candidate.year === currentLatest.year && candidate.sequence > currentLatest.sequence)
    ) {
      return candidate;
    }
    return currentLatest;
  }, null);

  const year = latest?.year || new Date().getFullYear();
  const sequence = (latest?.sequence || 0) + 1;
  return `OS-LD.TC-${year}-${String(sequence).padStart(3, '0')}`;
};

export const ServiceOrderView = ({ user }) => {
  const canCreateOrder = can(user, 'service.create');
  const canEditBudget = can(user, 'service.budget.update');
  const canEditAssignedOrders = can(user, 'service.edit_assigned');
  const isBudgetOnlyUser = can(user, 'service.budget.view') && !canEditAssignedOrders;
  const canViewOrders = can(user, 'service.view_assigned') || can(user, 'service.view_status') || can(user, 'service.budget.view');
  const showDevGuides = useLocalDevelopment();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedOrderNumber = searchParams.get('order');
  const [form, setForm] = useState(() => ({ ...createEmptyServiceEntry(), orderNumber: '' }));
  const [invoiceFileIsExisting, setInvoiceFileIsExisting] = useState(false);
  const [entries, setEntries] = useState([]);
  const [stages, setStages] = useState(SERVICE_ENTRY_DEFAULT_STAGES);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [highlightMissingStock, setHighlightMissingStock] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [openingOrderId, setOpeningOrderId] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const orderNumberEditedRef = useRef(false);
  const persistEntryRef = useRef(null);
  const savedBudgetSnapshotRef = useRef('');
  const requestedOrderOpenedRef = useRef('');
  const [uploadingChecklist, setUploadingChecklist] = useState(false);
  const uploadingChecklistRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadingEntries(true);
    Promise.all([loadServiceEntries(), loadServiceEntryStages()])
      .then(([loadedEntries, loadedStages]) => {
        if (!active) return;
        setEntries(loadedEntries);
        setForm((previous) => {
          if (previous.id || orderNumberEditedRef.current) return previous;
          return { ...previous, orderNumber: getNextOrderNumber(loadedEntries) };
        });
        setStages(loadedStages.length > 0 ? loadedStages : SERVICE_ENTRY_DEFAULT_STAGES);
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar as ordens do servidor.');
      })
      .finally(() => {
        if (active) setLoadingEntries(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!error) return undefined;

    const timeoutId = window.setTimeout(() => setError(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [error]);

  useEffect(() => {
    if (!successMessage) return undefined;

    const timeoutId = window.setTimeout(() => setSuccessMessage(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [successMessage]);

  const set = (key, value) => {
    if (key === 'orderNumber') orderNumberEditedRef.current = true;
    setForm((prev) => {
      if (prev.disassemblyTimingVersion && (key === 'cylinderOptionalItems' || key === 'cylinderOptionalItemsOther')) return prev;
      if (key !== 'cylinderOptionalItems') return { ...prev, [key]: value };

      const selectedComponents = normalizeCylinderComponents(Array.isArray(value) ? value : []);
      const previousChecklist = Array.isArray(prev.disassemblyChecklist) ? prev.disassemblyChecklist : [];
      const disassemblyChecklist = selectedComponents.map((component) => {
        const existing = previousChecklist.find((item) => normalizeCylinderComponent(item.component) === component);
        return existing ? { ...existing, component } : createEmptyDisassemblyChecklist([component])[0];
      });

      return { ...prev, cylinderOptionalItems: selectedComponents, disassemblyChecklist };
    });

    if (error) setError('');
  };

  const reset = () => {
    orderNumberEditedRef.current = false;
    setForm({ ...createEmptyServiceEntry(), orderNumber: getNextOrderNumber(entries) });
    setInvoiceFileIsExisting(false);
    setStep(0);
    setError('');
  };

  const fillDemo = () => {
    setForm(createDemoServiceEntry());
    setStep(0);
    setError('');
  };

  const uploadInvoiceFile = async (file) => {
    try {
      const uploaded = await uploadFile(file, 'nota_fiscal');
      setForm((prev) => ({ ...prev, invoiceFileId: uploaded.id, invoiceFile: uploaded }));
      setInvoiceFileIsExisting(false);
      setError('');
    } catch {
      setError('Não foi possível enviar o arquivo da nota fiscal.');
      throw new Error('invoice_file_upload_failed');
    }
  };

  const removeInvoiceFile = async () => {
    const file = form.invoiceFile;
    try {
      if (file?.key) await deleteFile(file.key);
      setForm((prev) => ({ ...prev, invoiceFileId: null, invoiceFile: null }));
      setInvoiceFileIsExisting(false);
      setError('');
    } catch {
      setError('Não foi possível remover o arquivo da nota fiscal.');
    }
  };

  const persistEntry = async (statusOverride, stepOverride = step, changes = {}, { silent = false, optimistic = false } = {}) => {
    if (uploadingChecklistRef.current) {
      setError('Aguarde o envio da fotografia antes de salvar ou confirmar.');
      return false;
    }
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setSuccessMessage('');
    const normalizedId = form.id || normalizeOrderNumber(form.orderNumber);
    if (!normalizedId) {
      setError('Informe o número da OS antes de salvar o progresso.');
      savingRef.current = false;
      setSaving(false);
      return false;
    }
    const duplicate = entries.find(
      (entry) => entry.id !== form.id && normalizeOrderNumber(entry.orderNumber) === normalizeOrderNumber(form.orderNumber),
    );
    if (duplicate) {
      setError(`A ${normalizeOrderNumber(form.orderNumber)} já foi cadastrada nesta demonstração.`);
      savingRef.current = false;
      setSaving(false);
      return false;
    }

    const photos = { ...form.photos };

    const entry = {
      ...form,
      ...changes,
      id: normalizedId,
      orderNumber: normalizeOrderNumber(form.orderNumber),
      photos,
      status: statusOverride || stages[stepOverride].status,
      stage: stages[stepOverride].id,
      createdAt: form.createdAt || new Date().toISOString(),
    };
    const previousInvoiceFile = form.id ? entries.find((item) => item.id === form.id)?.invoiceFile : null;
    try {
      let persistedEntry;
      try {
        persistedEntry = await saveServiceEntry(entry, Boolean(form.id));
      } catch (saveError) {
        if (!optimistic || saveError.message !== 'stale_service_order') throw saveError;

        const latestEntry = await getServiceEntry(entry.id);
        if (getBudgetSnapshot(latestEntry) !== savedBudgetSnapshotRef.current) throw saveError;

        persistedEntry = await saveServiceEntry({ ...entry, updatedAt: latestEntry.updatedAt }, true);
      }
      if (previousInvoiceFile?.key && previousInvoiceFile.key !== persistedEntry.invoiceFile?.key) {
        await deleteFile(previousInvoiceFile.key).catch(() => undefined);
      }
      const next = [persistedEntry, ...entries.filter((item) => item.id !== normalizedId)];
      setEntries(next);
      if (!optimistic) {
        setForm((previous) => {
          const budgetChangedWhileSaving = getBudgetSnapshot(previous) !== getBudgetSnapshot(entry);

          return {
            ...previous,
            ...persistedEntry,
            ...(budgetChangedWhileSaving ? { disassemblyChecklist: previous.disassemblyChecklist } : {}),
            photos: { ...previous.photos, ...(persistedEntry.photos || {}) },
          };
        });
      } else if (persistedEntry.updatedAt) {
        setForm((previous) => ({ ...previous, updatedAt: persistedEntry.updatedAt }));
      }
      savedBudgetSnapshotRef.current = getBudgetSnapshot(entry);
      if (form.stage === 'reparo' && persistedEntry.stage === 'entrega') {
        setStep(getServiceEntryStageIndex(stages, 'entrega'));
      }
      if (!silent)
        setSuccessMessage(
          changes.disassemblyAction === 'start'
            ? 'Desmontagem iniciada e salva.'
            : changes.disassemblyAction === 'assess'
              ? 'Resultado registrado e travado.'
              : changes.repairAction === 'assign_mechanic'
                ? 'Mecânico da execução salvo e travado.'
                : changes.repairAction === 'start'
                  ? 'Execução iniciada e horário registrado.'
                  : changes.repairAction === 'complete_item'
                    ? persistedEntry.stage === 'entrega'
                      ? 'Execução concluída. OS avançada para entrega.'
                      : 'Execução do item registrada.'
                    : 'Alterações salvas com sucesso.',
        );
      window.dispatchEvent(new Event('service-orders-changed'));
      return true;
    } catch (saveError) {
      setError(
        saveError.message === 'service_order_already_exists'
          ? `A ${normalizeOrderNumber(form.orderNumber)} já foi cadastrada.`
          : {
              stale_service_order:
                'Conflito: esta OS foi alterada em outra sessão. Reabra a OS para carregar a versão atual; nenhuma alteração foi salva.',
              disassembly_already_started: 'Conflito: a desmontagem já foi iniciada. Reabra a OS para ver o horário registrado.',
              confirmed_evaluation_locked: 'Conflito: esta avaliação já foi confirmada e está travada. Reabra a OS.',
              disassembly_preparation_incomplete: 'Informe responsável, dimensões válidas e componentes antes de começar.',
              diagnosis_and_solution_required: 'Informe o diagnóstico e a solução de cada item não conforme antes de avançar.',
              customer_approval_required: 'Registre a aprovação do cliente antes de avançar para a próxima etapa.',
              approval_transition_requires_action: 'A decisão do cliente deve ser registrada pelos botões de aprovação.',
              evaluation_before_start: 'Comece a desmontagem antes de avaliar componentes.',
              disassembly_incomplete: 'Confirme todos os componentes antes de avançar.',
              disassembly_preparation_locked: 'Conflito: responsável ou dimensões foram alterados após o início. Reabra a OS.',
              disassembly_checklist_locked: 'Conflito: a composição ou ordem do checklist está travada. Reabra a OS.',
              disassembly_completion_locked: 'Conflito: o término é registrado automaticamente pelo servidor. Reabra a OS.',
              evaluation_requires_action: 'Conflito: selecione um resultado antes de editar esta avaliação. Reabra a OS.',
              invalid_assessment: 'Conflito: resultado inválido ou avaliação já confirmada. Reabra a OS.',
              disassembly_stage_required: 'Conflito: abra a etapa Desmontagem antes de iniciar.',
              repair_stage_required: 'Conflito: abra a etapa Execução antes de alterar seus dados.',
              client_required_or_not_found: 'Selecione um cliente válido antes de salvar a OS.',
              invoice_file_not_found: 'O arquivo da nota fiscal não foi encontrado. Anexe-o novamente.',
              validation_failed: 'Algum dado da OS foi rejeitado. Confira os campos e tente novamente.',
              invalid_json: 'Os dados da OS chegaram em um formato inválido. Tente novamente.',
              service_order_stage_restricted: 'Seu cargo não pode criar uma OS nesta etapa.',
              permission_denied: 'Seu cargo não tem permissão para criar uma OS.',
              repair_mechanic_required: 'Selecione e salve o mecânico responsável pela execução antes de iniciar.',
              repair_transition_requires_action: 'Conflito: os horários e conclusões são registrados pelo servidor. Reabra a OS.',
              repair_mechanic_already_assigned: 'O mecânico responsável já foi salvo e está bloqueado.',
              repair_mechanic_locked: 'O mecânico responsável pela execução está bloqueado após salvar.',
              repair_budget_locked: 'O orçamento está bloqueado após o início da execução.',
              repair_start_locked: 'O início da execução já foi registrado e não pode ser alterado.',
              repair_already_started: 'A execução já foi iniciada.',
              repair_not_started: 'Inicie a execução antes de registrar os itens.',
              invalid_repair_item: 'O item de orçamento informado não existe mais. Reabra a OS para carregar os dados atuais.',
              repair_item_already_completed: 'Este item já foi registrado como concluído.',
              repair_incomplete: 'Conclua todos os itens do orçamento antes de avançar.',
            }[saveError.message] ||
              (saveError.message === 'service_order_save_failed'
                ? 'Não foi possível salvar a OS no servidor.'
                : `Falha ao salvar a OS: ${saveError.message}.`),
      );
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  persistEntryRef.current = persistEntry;

  const startDisassembly = () => persistEntry(undefined, step, { disassemblyAction: 'start' });
  const assessComponent = (index, status) => {
    const checklist = form.disassemblyChecklist.map((item, position) => (position === index ? updateDisassemblyStatus(item, status) : item));
    return persistEntry(undefined, step, { disassemblyChecklist: checklist, disassemblyAction: 'assess', disassemblyIndex: index });
  };
  const saveRepairMechanic = () => persistEntry(undefined, step, { repairAction: 'assign_mechanic' });
  const startRepair = () => persistEntry(undefined, step, { repairAction: 'start' });
  const completeRepairBudgetLine = (component, lineIndex) =>
    persistEntry(undefined, step, { repairAction: 'complete_item', repairComponent: component, repairLineIndex: lineIndex });
  const addPhotos = async (category, files) => {
    try {
      const uploadCategory = category === 'arrival' ? 'recebimento' : category;
      const currentPhotos = form.photos[category] || [];
      const existingFingerprints = new Set(
        await Promise.all(currentPhotos.filter((photo) => photo.key).map(async (photo) => getFileFingerprint(await fetchFile(photo.key)))),
      );
      const batchFingerprints = new Set();
      const uniqueFiles = [];
      for (const file of files) {
        const fingerprint = await getFileFingerprint(file);
        if (existingFingerprints.has(fingerprint) || batchFingerprints.has(fingerprint)) continue;
        batchFingerprints.add(fingerprint);
        uniqueFiles.push(file);
      }
      if (uniqueFiles.length < files.length) setError('Essa foto já foi adicionada à OS.');
      if (!uniqueFiles.length) return;
      const uploaded = await Promise.all(uniqueFiles.map((file) => uploadFile(file, uploadCategory)));
      setForm((prev) => ({
        ...prev,
        photos: { ...prev.photos, [category]: [...(prev.photos[category] || []), ...uploaded] },
      }));
      if (uniqueFiles.length === files.length) setError('');
    } catch {
      setError('Não foi possível enviar as fotos para o sistema de arquivos.');
    }
  };

  const addChecklistPhotos = async (category, component, files) => {
    if (uploadingChecklistRef.current || savingRef.current) return;
    uploadingChecklistRef.current = true;
    setUploadingChecklist(true);
    try {
      const uploadCategory = `desmontagem (${component.toLowerCase()})`;
      const uploaded = await Promise.all(files.map((file) => uploadFile(file, uploadCategory)));
      setForm((prev) => ({
        ...prev,
        photos: { ...prev.photos, [category]: [...(prev.photos[category] || []), ...uploaded] },
      }));
      setError('');
    } catch {
      setError('Não foi possível enviar as fotos do checklist.');
    } finally {
      uploadingChecklistRef.current = false;
      setUploadingChecklist(false);
    }
  };

  const removeChecklistPhoto = async (category, file) => {
    try {
      if (file.key) await deleteFile(file.key);
      setForm((prev) => ({
        ...prev,
        photos: {
          ...prev.photos,
          [category]: (prev.photos[category] || []).filter((item) => item.id !== file.id),
        },
      }));
      setError('');
    } catch {
      setError('Não foi possível remover a foto do checklist.');
    }
  };

  const removePhoto = async (category, photo) => {
    try {
      if (photo.key) await deleteFile(photo.key);
      else await deleteServiceEntryPhoto(photo.id);
    } catch {}
    setForm((prev) => ({
      ...prev,
      photos: {
        ...prev.photos,
        [category]: (prev.photos[category] || []).filter((item) => item.id !== photo.id),
      },
    }));
  };

  const advance = async () => {
    if (step === budgetStepIndex) setHighlightMissingStock(true);
    if (currentStepMissingFields.length) {
      setError(`Para avançar, complete: ${currentStepMissingFields.join(', ')}.`);
      return;
    }
    if (step === budgetStepIndex && form.approvalStatus !== 'Aprovada') {
      setError('Registre a aprovação do cliente antes de avançar para a próxima etapa.');
      return;
    }
    setError('');
    if (step === stages.length - 1) {
      if (await persistEntry('Finalizado')) setError('');
      return;
    }
    const nextStep = step + 1;
    const canAdvanceToNextStep = nextStep < stages.length && nextStep <= progressStep + 1 && currentStep.canAdvanceTo !== false;
    if (await persistEntry(undefined, canAdvanceToNextStep ? nextStep : step)) {
      if (!canAdvanceToNextStep) return;
      if (!isBudgetOnlyUser && stages[nextStep]?.canView !== false) setStep(nextStep);
    }
  };

  const saveProgress = async () => {
    const persistedStep = form.id ? getServiceEntryStageIndex(stages, form.stage) : step;
    if (await persistEntry(undefined, persistedStep)) setError('');
  };

  const openEntry = useCallback(
    async (entry) => {
      setError('');
      setOpeningOrderId(entry.id);
      try {
        const detail = await getServiceEntry(entry.id);
        setInvoiceFileIsExisting(false);
        const emptyEntry = createEmptyServiceEntry();

        const previousChecklist = normalizeDisassemblyChecklist(Array.isArray(detail.disassemblyChecklist) ? detail.disassemblyChecklist : []);
        const legacyAdvanced = !detail.disassemblyTimingVersion && ['orcamento', 'reparo', 'entrega'].includes(detail.stage);
        const legacyWithAssessments = !detail.disassemblyTimingVersion && previousChecklist.some((item) => item.status);
        const preserveChecklist = legacyAdvanced || legacyWithAssessments || detail.disassemblyTimingVersion;
        const selectedComponents = preserveChecklist
          ? (detail.cylinderOptionalItems || []).length
            ? detail.cylinderOptionalItems
            : previousChecklist.map((item) => item.component)
          : normalizeCylinderComponents(detail.cylinderOptionalItems);
        const disassemblyChecklist = preserveChecklist
          ? previousChecklist
          : selectedComponents.map((component) => {
              const existing = previousChecklist.find((item) => normalizeCylinderComponent(item.component) === component);
              return existing ? { ...existing, component } : createEmptyDisassemblyChecklist([component])[0];
            });

        setForm({
          ...emptyEntry,
          ...detail,
          cylinderOptionalItems: selectedComponents,
          disassemblyChecklist,
          disassemblyStartedAt: detail.disassemblyStartedAt || '',
          photos: { ...emptyEntry.photos, ...(detail.photos || {}) },
        });
        savedBudgetSnapshotRef.current = getBudgetSnapshot({ ...detail, disassemblyChecklist });
        setStep(
          isBudgetOnlyUser
            ? getServiceEntryStageIndex(stages, 'orcamento')
            : getServiceEntryStageIndex(stages, detail.availableThroughStage || detail.stage),
        );
        requestAnimationFrame(() => document.querySelector('.service-entry-stepper')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      } catch {
        setError(`Não foi possível abrir a OS ${entry.orderNumber}.`);
      } finally {
        setOpeningOrderId('');
      }
    },
    [isBudgetOnlyUser, stages],
  );

  useEffect(() => {
    if (!requestedOrderNumber || loadingEntries || requestedOrderOpenedRef.current === requestedOrderNumber) return;

    const requestedEntry = entries.find((entry) => entry.orderNumber === requestedOrderNumber || entry.id === requestedOrderNumber);
    if (!requestedEntry) return;

    requestedOrderOpenedRef.current = requestedOrderNumber;
    void openEntry(requestedEntry);
  }, [requestedOrderNumber, loadingEntries, entries, openEntry]);

  const currentStep = stages[step] || { label: '', status: '' };
  const canEditCurrentStep = currentStep.canEdit !== false;
  const currentStepReadiness = getReadiness(getMissingServiceEntryFields(form, currentStep.id));
  const currentStepMissingFields = currentStepReadiness.blockers;
  const budgetStepIndex = getServiceEntryStageIndex(stages, 'orcamento');
  const canAdvanceCurrentStep = canEditCurrentStep && currentStep.canAdvanceTo !== false && currentStepReadiness.ready;
  const canShowAdvance = canEditCurrentStep && currentStep.canAdvanceTo !== false;
  const progressStep = form.id ? getServiceEntryStageIndex(stages, form.stage) : 0;
  const visibleProgressStep = form.id ? getServiceEntryStageIndex(stages, form.availableThroughStage || form.stage) : 0;
  const sortedEntries = [...entries].sort((left, right) =>
    serviceOrderNumberCollator.compare((right.orderNumber || right.id).replace(/\s+/g, ''), (left.orderNumber || left.id).replace(/\s+/g, '')),
  );

  useEffect(() => {
    if (!canEditBudget || !form.id || form.stage !== 'orcamento' || step !== budgetStepIndex || !canEditCurrentStep || saving) return undefined;

    const snapshot = getBudgetSnapshot(form);
    if (snapshot === savedBudgetSnapshotRef.current) return undefined;

    const timeoutId = window.setTimeout(() => {
      if (savingRef.current) return;
      void persistEntryRef.current(undefined, step, {}, { silent: true, optimistic: true });
    }, 700);
    return () => window.clearTimeout(timeoutId);
  }, [form, step, budgetStepIndex, canEditBudget, canEditCurrentStep, saving]);

  const changeStep = (nextStep) => {
    if (nextStep <= visibleProgressStep && stages[nextStep]?.canView) {
      setStep(nextStep);
      setError('');
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-5 service-entry-page">
      {showDevGuides && (
        <LizyReferenceCard
          source="Serviços → Ordens de serviço"
          detail="Fluxo operacional da chegada à expedição; fotos e registros ficam salvos no sistema."
        />
      )}

      <div className="service-entry-hero rkm-card">
        <div className="flex-1 min-w-0">
          <div className="service-entry-kicker">Ciclo operacional · Entrada</div>

          <h1>{form.id ? form.orderNumber : canViewOrders && !canCreateOrder ? 'Ordens de serviço' : 'Criar ordem de serviço'}</h1>

          <p>
            {canViewOrders && !canCreateOrder && !form.id
              ? isBudgetOnlyUser
                ? 'Consulte as ordens de serviço em acompanhamento.'
                : 'Selecione uma OS existente na tabela para acompanhar ou atualizar.'
              : 'Registre a entrada da peça ou equipamento e reúna as informações necessárias antes da peritagem.'}
          </p>
        </div>

        <div className="service-entry-hero-controls">
          {showDevGuides && canCreateOrder && (
            <button type="button" className="btn btn-ghost service-entry-demo-fill" onClick={fillDemo}>
              Preencher exemplo DEV
            </button>
          )}
          <div className="service-entry-hero-status">
            <span className="service-entry-status-dot" />

            {form.status || currentStep.status}
          </div>
        </div>
      </div>

      <section className="rkm-card service-entry-history">
        <div className="service-entry-history-head">
          <div>
            <div className="text-sm font-semibold">Ordens em acompanhamento</div>

            <div className="text-xs text-slate-500 mt-1">Registros criados nesta demonstração.</div>
          </div>

          <span className="service-entry-count">{entries.length}</span>
        </div>

        {loadingEntries ? (
          <div className="service-entry-skeleton-table" aria-label="Carregando ordens de serviço">
            <div className="service-entry-skeleton service-entry-skeleton-table-head" />
            {[1, 2].map((row) => (
              <div className="service-entry-skeleton-table-row" key={row}>
                <div className="service-entry-skeleton" />
                <div className="service-entry-skeleton" />
                <div className="service-entry-skeleton service-entry-skeleton-wide" />
                <div className="service-entry-skeleton" />
                <div className="service-entry-skeleton" />
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="service-entry-table">
              <thead>
                <tr>
                  <th>OS</th>
                  <th>Cliente</th>
                  <th>Equipamento</th>
                  <th>Criação</th>
                  <th>Vendedor</th>
                  <th>Status</th>
                  <th>Ações</th>
                </tr>
              </thead>

              <tbody>
                {entries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="service-entry-empty-cell">
                      Nenhuma ordem criada ainda.
                    </td>
                  </tr>
                )}
                {sortedEntries.slice(0, 8).map((entry) => {
                  const isSelected = form.id === entry.id;
                  const entryStep = Math.max(0, getServiceEntryStageIndex(stages, entry.stage));
                  const orderNumberLines = getOrderNumberLines(entry.orderNumber || entry.id);
                  return (
                    <tr
                      key={entry.id}
                      className={isSelected ? 'is-selected' : ''}
                      tabIndex={0}
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => {
                        if (!isSelected) openEntry(entry);
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          if (!isSelected) openEntry(entry);
                        }
                      }}
                    >
                      <td>
                        <strong>
                          {orderNumberLines.map((line, index) => (
                            <span key={`${line}-${index}`} className="block">
                              {line}
                            </span>
                          ))}
                        </strong>

                        {entry.urgent && <span className="service-entry-urgent-tag">URGENTE</span>}
                      </td>

                      <td>{entry.client}</td>

                      <td>
                        <div className="service-entry-equipment-cell">
                          {SERVICE_ENTRY_ORDER_TYPE_ICONS[entry.orderType] && (
                            <img src={SERVICE_ENTRY_ORDER_TYPE_ICONS[entry.orderType]} alt="" aria-hidden="true" />
                          )}
                          <div>
                            <div>{entry.equipment || 'A identificar'}</div>
                          </div>
                        </div>
                      </td>

                      <td className="service-entry-creation-cell">
                        <span className="tag tag-slate">
                          <span className="text-center">{entry.createdBy?.name || '—'}</span>
                        </span>
                        <small className="service-entry-creation-date">{formatLongDateBR(entry.createdAt)}</small>
                      </td>

                      <td>{entry.seller || '—'}</td>

                      <td className="service-entry-status-cell">
                        <span className={`tag ${entry.status === 'Bloqueado por segurança' ? 'tag-red' : 'tag-blue'}`}>
                          {entry.status || 'Recebido'}
                        </span>
                        <small className="service-entry-stage-count text-center">
                          {entryStep + 1}/{stages.length}
                        </small>
                      </td>
                      <td>
                        {isBudgetOnlyUser ? (
                          <button
                            type="button"
                            className="btn btn-ghost service-entry-open"
                            disabled={openingOrderId === entry.id}
                            onClick={(event) => {
                              event.stopPropagation();
                              openEntry(entry);
                            }}
                          >
                            {openingOrderId === entry.id ? 'Abrindo…' : isSelected ? 'Aberta' : 'Abrir OS'}
                          </button>
                        ) : (
                          <div className="service-entry-open-actions">
                            <button
                              type="button"
                              className="btn btn-ghost service-entry-open"
                              onClick={(event) => {
                                event.stopPropagation();
                                openEntry(entry);
                              }}
                              aria-pressed={isSelected}
                              disabled={isSelected}
                            >
                              {isSelected ? 'Selecionada' : 'Abrir OS'}
                            </button>
                            {isSelected && (
                              <button
                                type="button"
                                className="service-entry-deselect"
                                aria-label={`Desselecionar OS ${entry.orderNumber}`}
                                title="Desselecionar OS"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  reset();
                                }}
                              >
                                ×
                              </button>
                            )}
                            {canEditAssignedOrders && (
                              <button
                                type="button"
                                className="service-entry-delete w-9 h-9 !p-0 inline-flex items-center justify-center"
                                aria-label={`Excluir OS ${entry.orderNumber}`}
                                title={`Excluir OS ${entry.orderNumber}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  navigate(`/delete/${encodeURIComponent(entry.id)}`);
                                }}
                              >
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="M3 6h18" />
                                  <path d="M8 6V4h8v2" />
                                  <path d="M7 6l1 14h8l1-14" />
                                  <path d="M10 10v6" />
                                  <path d="M14 10v6" />
                                </svg>
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {canCreateOrder && (
                  <tr
                    className="service-entry-add-row"
                    tabIndex={0}
                    onClick={reset}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        reset();
                      }
                    }}
                  >
                    <td colSpan={7}>
                      <span className="service-entry-add-label">
                        <Plus size={16} aria-hidden="true" />
                        Adicionar nova OS
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {error && (
        <div role="alert" className="service-entry-toast alert-critical rounded-lg p-4 pr-10 text-sm">
          {error}
          <button type="button" className="service-entry-toast-close" aria-label="Fechar mensagem de erro" onClick={() => setError('')}>
            ×
          </button>
          <span className="service-entry-toast-progress" aria-hidden="true" />
        </div>
      )}

      {successMessage && (
        <div role="status" className="service-entry-toast service-entry-toast-success rounded-lg p-4 pr-10 text-sm">
          {successMessage}
          <button type="button" className="service-entry-toast-close" aria-label="Fechar mensagem de sucesso" onClick={() => setSuccessMessage('')}>
            ×
          </button>
          <span className="service-entry-toast-progress" aria-hidden="true" />
        </div>
      )}

      {canViewOrders && !canCreateOrder && !form.id ? (
        <div className="rkm-card p-5 text-sm text-slate-400">
          {isBudgetOnlyUser ? 'A listagem acima mostra as OS disponíveis para consulta.' : 'Selecione uma OS existente para acompanhar ou atualizar.'}
        </div>
      ) : (
        <>
          <ServiceOrderStepNavigator stages={stages} step={step} progressStep={progressStep} hasEntry={Boolean(form.id)} onChangeStep={changeStep} />

          <div className="service-entry-step-context has-advance-action">
            <span>
              ETAPA {step + 1} DE {stages.length}
            </span>
            <strong>{currentStep.label}</strong>
            <span className="service-entry-step-role-badge">{SERVICE_ENTRY_STAGE_RESPONSIBILITIES[currentStep.id] || '—'}</span>
            <div className="service-entry-action-group service-entry-context-actions">
              {step > 0 && (
                <button type="button" className="btn btn-ghost service-entry-action-back" onClick={() => changeStep(step - 1)}>
                  <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
                  Voltar
                </button>
              )}
              {!(isBudgetOnlyUser && step === budgetStepIndex) && (
                <button
                  type="button"
                  className="btn btn-primary service-entry-save service-entry-action-save"
                  disabled={!canEditCurrentStep || saving || uploadingChecklist}
                  onClick={saveProgress}
                >
                  <Save size={16} strokeWidth={2} aria-hidden="true" />
                  Salvar
                </button>
              )}
              {canShowAdvance && (
                <ReadinessButton
                  readiness={currentStepReadiness}
                  disabled={!canAdvanceCurrentStep}
                  busy={saving || uploadingChecklist}
                  readyHint={step === stages.length - 1 ? 'Finalizar OS' : `Avançar para ${stages[step + 1]?.label || 'próxima etapa'}`}
                  wrapperClassName="service-entry-context-advance"
                  className="btn btn-primary service-entry-advance"
                  onClick={advance}
                >
                  {step === stages.length - 1 ? 'Finalizar OS' : 'Avançar'}
                  {step === stages.length - 1 ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <ArrowRight size={17} strokeWidth={2.2} aria-hidden="true" />
                  )}
                </ReadinessButton>
              )}
            </div>
          </div>

          <form
            className="rkm-card service-entry-form"
            onSubmit={(event) => {
              event.preventDefault();
              advance();
            }}
          >
            {step === stages.length - 1 ? (
              <ServiceOrderDispatchStep form={form} set={set} addPhotos={addPhotos} removePhoto={removePhoto} photosLocked={!canEditCurrentStep} />
            ) : step === budgetStepIndex && currentStep.canView !== false ? (
              <ServiceOrderBudgetStep
                form={form}
                set={set}
                highlightMissingStock={highlightMissingStock}
                saving={saving}
                readOnly={!canEditCurrentStep}
                onStockReceivedChange={async (disassemblyChecklist) => {
                  const previousChecklist = form.disassemblyChecklist;
                  set('disassemblyChecklist', disassemblyChecklist);
                  if (!(await persistEntry(undefined, step, { disassemblyChecklist }))) {
                    set('disassemblyChecklist', previousChecklist);
                  }
                }}
                onApprovalDecisionChange={(approvalStatus) =>
                  persistEntry(undefined, step, { approvalAction: approvalStatus === 'Aprovada' ? 'approve' : 'reject' })
                }
              />
            ) : !canEditCurrentStep ? (
              <ServiceEntrySection
                title="Etapa somente para consulta"
                description="Você pode acompanhar os dados gerais da OS, mas não pode editar o conteúdo desta etapa."
              >
                <div className="md:col-span-3 text-sm text-slate-400">Selecione uma etapa permitida para continuar.</div>
              </ServiceEntrySection>
            ) : step === 0 ? (
              <ServiceOrderReceptionStep
                form={form}
                set={set}
                onInvoiceFileUpload={uploadInvoiceFile}
                onInvoiceFileRemove={removeInvoiceFile}
                invoiceFileIsExisting={invoiceFileIsExisting}
                onInvoiceFileSelectExisting={(existingFile) => {
                  set('invoiceFileId', existingFile.id);
                  set('invoiceFile', existingFile);
                  setInvoiceFileIsExisting(true);
                }}
                addPhotos={addPhotos}
                removePhoto={removePhoto}
                fieldsLocked={Boolean(form.id && progressStep > 0)}
                canUnlock={can(user, '*') || can(user, 'service.update_initial')}
              />
            ) : null}
            {!canEditCurrentStep ? null : step === 1 ? (
              <ServiceOrderIdentificationStep form={form} set={set} canUnlock={can(user, '*') || can(user, 'service.update_initial')} />
            ) : null}
            {canEditCurrentStep && currentStep.id === 'desmontagem' && (
              <ServiceOrderDisassemblyStep
                form={form}
                set={set}
                addChecklistPhotos={addChecklistPhotos}
                removeChecklistPhoto={removeChecklistPhoto}
                onStart={startDisassembly}
                onAssess={assessComponent}
                saving={saving}
                photoBusy={uploadingChecklist}
              />
            )}
            {canEditCurrentStep && step === 4 && (
              <ServiceOrderRepairStep
                form={form}
                set={set}
                stageLocked={progressStep > 4}
                saving={saving}
                onSaveMechanic={saveRepairMechanic}
                onStartRepair={startRepair}
                onCompleteBudgetLine={completeRepairBudgetLine}
              />
            )}
          </form>
        </>
      )}
    </div>
  );
};
