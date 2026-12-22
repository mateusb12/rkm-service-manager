import { useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';

import { Field, TextInput } from '../../../shared/ui/form-controls';
import { LockableField } from '../../../shared/ui/LockableField';
import { SearchableSelector } from '../../../shared/ui/SearchableSelector';
import { ReadinessButton } from '../../../shared/ui/ReadinessButton';
import { listActiveUsers } from '../../auth/security/service';
import { formatOperationalDateTimeBR } from '../../../shared/utils/date';
import { getCylinderDisassemblyStartReadiness } from '../validation';
import { CYLINDER_DIMENSIONS, isCylinderOrderType } from '../model';
import { SERVICE_ENTRY_ORDER_TYPE_ICONS } from './constants';
import { ServiceEntryChecklistFileField, ServiceEntrySection } from './common';
import { useServiceOrderAdminUnlock } from './useServiceOrderAdminUnlock';

const elapsedTime = (start, end) => {
  if (!start || !end) return '—';
  const elapsedMinutes = Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 60_000);
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return '—';
  const days = Math.floor(elapsedMinutes / 1440);
  const hours = Math.floor((elapsedMinutes % 1440) / 60);
  const minutes = elapsedMinutes % 60;
  if (days) return `${days}d ${hours}h ${minutes}min`;
  if (hours) return `${hours}h ${minutes}min`;
  return `${minutes} min`;
};

const parseSolutionRows = (solution = '') =>
  String(solution)
    .split(/[\n;]/)
    .map((line) => {
      const normalized = line.replace(/^\s*[•*-]\s*/, '').trim();
      const match = normalized.match(/^(\d+(?:[.,]\d+)?)\s*[-–]\s*(.*)$/);
      return match ? { quantity: match[1], description: match[2] } : { quantity: normalized ? '1' : '', description: normalized };
    })
    .filter((row) => row.description.toLocaleLowerCase('pt-BR') !== 'substituir');

const formatSolutionRows = (rows) =>
  rows.map(({ quantity, description }) => `${quantity.trim() ? `${quantity.trim()}- ` : ''}${description.trim()}`).join('\n');

const SolutionTable = ({ value, onChange, disabled, component }) => {
  // Estado local: reconverter o texto a cada tecla apagaria espaços e valores ainda incompletos.
  const [rows, setRows] = useState(() => {
    const parsed = parseSolutionRows(value);
    return parsed.length ? parsed : [{ description: '', quantity: '' }];
  });
  const updateRows = (next) => {
    setRows(next);
    onChange(formatSolutionRows(next));
  };
  const updateRow = (index, changes) => updateRows(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...changes } : row)));

  return (
    <>
      <div className="overflow-hidden rounded-md border border-rkmborder">
        <table className="w-full table-fixed text-left">
          <thead className="bg-slate-950/30">
            <tr>
              <th className="px-3 py-2 text-xs font-semibold text-slate-300">Componente/Serviço</th>
              <th className="w-20 px-3 py-2 text-center text-xs font-semibold text-slate-300">Qtd.</th>
              <th className="w-10 px-2 py-2">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-rkmborder">
                <td className="p-1.5 pl-2">
                  <input
                    type="text"
                    className="rkm-input zenit-field w-full"
                    value={row.description}
                    disabled={disabled}
                    onChange={(event) => updateRow(rowIndex, { description: event.target.value })}
                    placeholder="Descreva o item ou serviço"
                    aria-label={`Componente ou serviço ${rowIndex + 1} em ${component}`}
                  />
                </td>
                <td className="p-1.5">
                  <input
                    type="text"
                    inputMode="decimal"
                    className="rkm-input zenit-field w-full text-center"
                    value={row.quantity}
                    disabled={disabled}
                    onChange={(event) => updateRow(rowIndex, { quantity: event.target.value })}
                    aria-label={`Quantidade do item ${rowIndex + 1} em ${component}`}
                  />
                </td>
                <td className="p-1 text-center">
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-slate-400 hover:bg-rose-400/10 hover:text-rose-300 disabled:opacity-40"
                    disabled={disabled || rows.length === 1}
                    onClick={() => updateRows(rows.filter((_, entryIndex) => entryIndex !== rowIndex))}
                    aria-label={`Remover item ${rowIndex + 1}`}
                    title="Remover linha"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="mt-2 text-xs font-medium text-sky-300 hover:text-sky-200 disabled:opacity-40"
        disabled={disabled}
        onClick={() => updateRows([...rows, { description: '', quantity: '' }])}
      >
        + Adicionar item
      </button>
    </>
  );
};

const DisassemblySummary = ({ form }) => {
  const checklist = form.disassemblyChecklist;

  return (
    <section className="rounded-lg border border-rkmborder bg-rkmcard2/30 p-3" aria-labelledby="disassembly-summary-title">
      <h3 id="disassembly-summary-title" className="text-sm font-semibold text-slate-200">
        Resumo da desmontagem
      </h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <div className="rounded-md bg-slate-950/25 px-3 py-2">
          <span className="block text-xs text-slate-400">Início</span>
          <time className="mt-0.5 block text-sm text-slate-200">{formatOperationalDateTimeBR(form.disassemblyStartedAt)}</time>
        </div>
        <div className="rounded-md bg-slate-950/25 px-3 py-2">
          <span className="block text-xs text-slate-400">Fim</span>
          <time className="mt-0.5 block text-sm text-slate-200">{formatOperationalDateTimeBR(form.disassemblyEndedAt)}</time>
        </div>
        <div className="rounded-md bg-slate-950/25 px-3 py-2">
          <span className="block text-xs text-slate-400">Duração total</span>
          <span className="mt-0.5 block text-sm text-slate-200">{elapsedTime(form.disassemblyStartedAt, form.disassemblyEndedAt)}</span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {checklist.map((item, index) => (
          <div key={item.component} className="rounded-md border border-rkmborder/70 px-3 py-2">
            <span className="block truncate text-xs text-slate-400" title={item.component}>
              {item.component}
            </span>
            <span className="mt-0.5 block text-sm text-slate-200">
              {elapsedTime(index === 0 ? form.disassemblyStartedAt : checklist[index - 1].confirmedAt, item.confirmedAt)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};

export const ServiceOrderDisassemblyStep = ({
  form,
  set,
  addChecklistPhotos,
  removeChecklistPhoto,
  onStart,
  onSaveComponentStatus,
  saving,
  photoBusy,
  canUnlock = false,
}) => {
  const [unlockedAssessments, setUnlockedAssessments] = useState({});
  const started = Boolean(form.disassemblyStartedAt);
  // Um clique errado pode ser corrigido até a OS avançar para o orçamento.
  const stageLocked = form.stage !== 'desmontagem';
  const { locked: preparationLocked, onUnlock } = useServiceOrderAdminUnlock(form.id, started && stageLocked, canUnlock);
  const checklist = form.disassemblyChecklist;
  const detailsLocked = (index) => stageLocked && !unlockedAssessments[index];
  const unlockAssessment = (index) => setUnlockedAssessments((current) => ({ ...current, [index]: true }));

  const updateItem = (index, key, value) =>
    set(
      'disassemblyChecklist',
      checklist.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)),
    );
  const startReadiness = getCylinderDisassemblyStartReadiness(form);

  return (
    <ServiceEntrySection title="Desmontagem" description="Preserve a identidade da OS e registre como os componentes foram encontrados.">
      <Field label="Responsável pela desmontagem" required>
        <LockableField locked={preparationLocked} onUnlock={onUnlock} className="lockable-field-icon-left">
          <SearchableSelector
            value={form.disassemblyOperator}
            loadOptions={listActiveUsers}
            getOptionKey={(user) => user.id}
            getOptionLabel={(user) => user.name}
            getOptionDescription={(user) => `${user.roleLabel} · ${user.email}`}
            placeholder="Nome, e-mail ou perfil"
            listLabel="Mecânicos ativos"
            filterOption={(user, search) =>
              (!search || `${user.name} ${user.email} ${user.roleLabel}`.toLocaleLowerCase('pt-BR').includes(search)) && user.role === 'mechanic'
            }
            onSelect={(user) => set('disassemblyOperator', user.name)}
            onClear={() => set('disassemblyOperator', '')}
          />
        </LockableField>
      </Field>
      {!isCylinderOrderType(form.orderType) && (
        <div className="md:col-span-3 flex items-center gap-3 rounded-lg border border-amber-400/25 bg-amber-400/5 px-4 py-3" role="status">
          <img
            src={SERVICE_ENTRY_ORDER_TYPE_ICONS[form.orderType] || SERVICE_ENTRY_ORDER_TYPE_ICONS.Outro}
            alt=""
            aria-hidden="true"
            className="h-12 w-12 shrink-0 object-contain"
          />
          <div>
            <p className="text-sm font-medium text-amber-200">Desmontagem de {form.orderType || 'Outro'} ainda não disponível.</p>
          </div>
        </div>
      )}
      {isCylinderOrderType(form.orderType) && (
        <>
          <div className="md:col-span-3 mt-2 border-t border-rkmborder pt-4">
            <h3 className="text-sm font-semibold text-slate-200">Dimensões do cilindro</h3>
            <p className="mt-1 text-xs text-slate-500">Preencha as medidas em milímetros antes de começar a desmontagem.</p>
          </div>
          <div className="md:col-span-3">
            {[
              { title: 'Camisa', icon: '/assets/componentes-cilindro/camisa.png', fields: CYLINDER_DIMENSIONS.slice(0, 3) },
              { title: 'Haste', icon: '/assets/componentes-cilindro/haste.png', fields: CYLINDER_DIMENSIONS.slice(3) },
            ].map(({ title, icon, fields }, index) => (
              <div key={title} className={index === 1 ? 'mt-4 border-t border-dotted border-rkmborder pt-4' : ''}>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-sky-300">
                  <img src={icon} alt="" aria-hidden="true" className="h-8 w-8 shrink-0 object-contain" />
                  {title}
                </h4>
                <div className="grid gap-4 md:grid-cols-3">
                  {fields.map(({ key, label, placeholder }) => (
                    <Field key={key} label={`${label.replace(' da camisa', '').replace(' da haste', '')} (mm)`} required>
                      <LockableField locked={preparationLocked} onUnlock={onUnlock}>
                        <TextInput
                          type="number"
                          value={form[key]}
                          disabled={saving}
                          onChange={(value) => set(key, value)}
                          placeholder={placeholder}
                        />
                      </LockableField>
                    </Field>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            {!started && (
              <ReadinessButton readiness={startReadiness} busy={saving} className="btn btn-primary" onClick={onStart}>
                {saving ? 'Salvando...' : 'Começar desmontagem'}
              </ReadinessButton>
            )}
            {started && <span className="text-sm text-slate-300">Início: {formatOperationalDateTimeBR(form.disassemblyStartedAt)}</span>}
            {form.disassemblyEndedAt && (
              <span className="text-sm text-emerald-300">Concluída: {formatOperationalDateTimeBR(form.disassemblyEndedAt)}</span>
            )}
            {!started && <span className="text-xs text-slate-500">O checklist será liberado após salvar o início.</span>}
          </div>
          <div className="md:col-span-3 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <span className="block text-xs font-semibold uppercase tracking-wide text-slate-300">Checklist de saúde do cilindro *</span>
                <p className="mt-1 text-xs text-slate-500">
                  Avalie todos os itens. A foto é opcional; a justificativa é obrigatória quando estiver não conforme.
                </p>
              </div>
              <span className="service-entry-checklist-progress">
                {checklist.filter((item) => item.confirmedAt).length}/{checklist.length} registrados
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {checklist.map((item, index) => {
                return (
                  <div
                    key={item.component}
                    className={`service-entry-checklist-card relative flex flex-col rounded-lg border border-rkmborder bg-rkmcard2/40 ${item.confirmedAt ? 'min-h-0 p-3' : 'p-4'}`}
                  >
                    {((Boolean(item.confirmedAt) && stageLocked) || !started) &&
                      (canUnlock && item.confirmedAt ? (
                        <button
                          type="button"
                          className="absolute right-3 top-3 z-10 text-slate-400 hover:text-amber-300 disabled:cursor-wait"
                          disabled={saving || photoBusy}
                          onClick={() => setUnlockedAssessments((current) => ({ ...current, [index]: !current[index] }))}
                          aria-label={
                            unlockedAssessments[index] ? `Bloquear avaliação de ${item.component}` : `Desbloquear avaliação de ${item.component}`
                          }
                          title={unlockedAssessments[index] ? 'Bloquear avaliação' : 'Desbloquear avaliação'}
                        >
                          {unlockedAssessments[index] ? <LockOpen size={14} /> : <Lock size={14} />}
                        </button>
                      ) : (
                        <span className="absolute right-3 top-3 text-slate-400" title="Avaliação bloqueada">
                          <Lock size={14} aria-label="Avaliação bloqueada" />
                        </span>
                      ))}
                    <div className="flex min-h-6 items-start justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium text-slate-200">{item.component}</span>
                    </div>
                    {item.confirmedAt && (
                      <small className="mt-1 text-slate-500">
                        Registrado em <time className="text-slate-200">{formatOperationalDateTimeBR(item.confirmedAt)}</time>
                      </small>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Resultado de ${item.component}`}>
                      {['Conforme', 'Não conforme'].map((status) => (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={item.status === status}
                          disabled={(Boolean(item.confirmedAt) && detailsLocked(index)) || !started || saving || photoBusy}
                          onClick={() => (item.status !== status || !item.confirmedAt) && onSaveComponentStatus(index, status)}
                          className={`rounded-md border px-3 py-2 text-xs font-semibold transition ${
                            item.status === status
                              ? status === 'Conforme'
                                ? 'border-emerald-400/70 bg-emerald-400/15 text-emerald-300'
                                : 'border-rose-400/70 bg-rose-400/15 text-rose-300'
                              : 'border-rkmborder text-slate-400 hover:border-blue-400/50 hover:text-slate-200'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                    {!item.confirmedAt && started && item.status && (
                      <small className="mt-2 text-amber-300">Avaliação antiga: selecione o resultado para registrar.</small>
                    )}
                  </div>
                );
              })}
            </div>
            {started && checklist.some((item) => item.status === 'Não conforme') && (
              <div className="service-entry-checklist-details space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-200">Detalhamento das não conformidades</h3>
                  <p className="mt-1 text-xs text-slate-500">Informe o motivo e, se necessário, adicione uma foto para cada item não conforme.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {checklist
                    .map((item, index) => ({ item, index }))
                    .filter(({ item }) => item.status === 'Não conforme')
                    .map(({ item, index }) => {
                      const photoCategory = `disassemblyChecklist-${index}`;
                      const photos = form.photos[photoCategory] || [];
                      const locked = detailsLocked(index);
                      return (
                        <div
                          key={item.component}
                          className="service-entry-checklist-detail-card flex h-full flex-col rounded-lg border border-rkmborder bg-rkmcard2/40 p-4"
                        >
                          <span className="service-entry-checklist-status service-entry-checklist-detail-badge is-pending">Não conforme</span>
                          <div className="service-entry-checklist-detail-body">
                            <div className="service-entry-checklist-upload">
                              <div className="service-entry-checklist-detail-heading">
                                <span className="service-entry-checklist-detail-title">{item.component}</span>
                                {photos[0]?.name && (
                                  <small className="service-entry-checklist-detail-file" title={photos[0].name}>
                                    {photos[0].name}
                                  </small>
                                )}
                              </div>
                              <ServiceEntryChecklistFileField
                                label="Evidência fotográfica"
                                files={photos}
                                category={`desmontagem (${item.component.toLowerCase()})`}
                                readOnly={Boolean(saving || photoBusy || locked)}
                                onFiles={(files) => addChecklistPhotos(photoCategory, item.component, files)}
                                onRemove={(file) => removeChecklistPhoto(photoCategory, file, { keepFile: Boolean(item.confirmedAt) })}
                                onSelectExisting={(file) => set('photos', { ...form.photos, [photoCategory]: [file] })}
                              />
                            </div>
                            <div className="service-entry-checklist-notes">
                              <div>
                                <label className="service-entry-checklist-notes-label" htmlFor={`disassembly-diagnosis-${index}`}>
                                  Diagnóstico <span aria-hidden="true">*</span>
                                </label>
                                <LockableField locked={locked} onUnlock={canUnlock ? () => unlockAssessment(index) : null}>
                                  <textarea
                                    id={`disassembly-diagnosis-${index}`}
                                    rows={3}
                                    className="rkm-input zenit-field service-entry-checklist-notes-input w-full resize-y"
                                    value={item.diagnosis || ''}
                                    disabled={saving || photoBusy}
                                    onChange={(event) => updateItem(index, 'diagnosis', event.target.value)}
                                    placeholder="O que foi encontrado?"
                                    aria-label={`Diagnóstico da não conformidade em ${item.component}`}
                                  />
                                </LockableField>
                              </div>
                              <div>
                                <SolutionTable
                                  key={`${form.id}-${item.component}`}
                                  value={item.solution}
                                  onChange={(value) => updateItem(index, 'solution', value)}
                                  disabled={saving || photoBusy || locked}
                                  component={item.component}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
            {started && <DisassemblySummary form={form} />}
          </div>
        </>
      )}
    </ServiceEntrySection>
  );
};
