import { Check, Clock3, Lock } from 'lucide-react';

import { Field } from '../../../shared/ui/form-controls';
import { LockableField } from '../../../shared/ui/LockableField';
import { ReadinessButton } from '../../../shared/ui/ReadinessButton';
import { SearchableSelector } from '../../../shared/ui/SearchableSelector';
import { getReadiness } from '../../../shared/validation/readiness';
import { formatCompactDateTimeBR, formatOperationalDateTimeBR } from '../../../shared/utils/date';
import { listActiveUsers } from '../../auth/security/service';
import { getServiceOrderBudgetLines } from '../model';
import { ServiceEntrySection } from './common';

const formatQuantity = (value) => {
  const quantity = String(value ?? '').trim();
  if (!quantity) return '—';

  const numericQuantity = Number(quantity.replace(',', '.'));
  return Number.isFinite(numericQuantity) ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 }).format(numericQuantity) : quantity;
};

const isTimeUnit = (unit) =>
  ['h', 'hr', 'hora', 'horas'].includes(
    String(unit || '')
      .trim()
      .toLocaleLowerCase('pt-BR'),
  );

const formatElapsedTime = (totalSeconds) => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} min ${String(seconds).padStart(2, '0')} seg`;
};

export const ServiceOrderRepairStep = ({ form, set, stageLocked = false, saving = false, onSaveMechanic, onStartRepair, onCompleteBudgetLine }) => {
  const assigned = Boolean(form.repairMechanicAssignedAt);
  const started = Boolean(form.repairTimingVersion);
  const legacyAdvanced = form.stage === 'entrega' && !started;
  const repairLocked = stageLocked || legacyAdvanced || Boolean(form.repairCompletedAt);
  const checklist = Array.isArray(form.disassemblyChecklist) ? form.disassemblyChecklist : [];
  const tasks = checklist
    .filter((item) => item.status === 'Não conforme')
    .flatMap((item) =>
      getServiceOrderBudgetLines(item)
        .map((line, lineIndex) => ({ component: item.component, line, lineIndex }))
        .filter(({ line }) => line.budgetItem?.trim()),
    );
  const taskGroups = Array.from(
    tasks.reduce((groups, task) => {
      if (!groups.has(task.component)) groups.set(task.component, []);
      groups.get(task.component).push(task);
      return groups;
    }, new Map()),
    ([component, items]) => ({ component, items }),
  );
  const completedTasks = tasks.filter(({ line }) => line.repairCompletedAt).length;
  const repairStartedAt = Date.parse(form.repairStartedAt || '');
  const elapsedByTask = new Map();
  const completedTasksByTime = tasks
    .map(({ component, line, lineIndex }) => ({
      key: `${component}-${lineIndex}`,
      component,
      line,
      completedAt: Date.parse(line.repairCompletedAt || ''),
    }))
    .filter(({ completedAt }) => Number.isFinite(completedAt))
    .sort((first, second) => first.completedAt - second.completedAt);
  let previousCompletionAt = Number.isFinite(repairStartedAt) ? repairStartedAt : null;
  completedTasksByTime.forEach(({ key, completedAt }, index) => {
    if (previousCompletionAt !== null) {
      const elapsedSeconds = Math.max(0, Math.floor((completedAt - previousCompletionAt) / 1000));
      elapsedByTask.set(key, {
        label: index === 0 ? 'desde o início da execução' : 'desde o item anterior',
        duration: formatElapsedTime(elapsedSeconds),
      });
    }
    previousCompletionAt = completedAt;
  });
  const mechanicReadiness = getReadiness([
    ...(!form.id ? ['ordem de serviço'] : []),
    ...(!form.repairMechanic?.trim() ? ['mecânico responsável'] : []),
  ]);
  const startRepairReadiness = getReadiness(tasks.length ? [] : ['item definido no orçamento']);

  return (
    <ServiceEntrySection title="Execução" description="Acompanhe e marque os serviços definidos no orçamento.">
      <Field label="Mecânico responsável pela execução *" className="md:col-span-2">
        {assigned || legacyAdvanced ? (
          <LockableField locked>
            <div className="rkm-input zenit-field" aria-label={`Mecânico da execução: ${form.repairMechanic || 'não registrado'}. Campo bloqueado.`}>
              {form.repairMechanic || 'Não registrado'}
            </div>
          </LockableField>
        ) : (
          <SearchableSelector
            value={form.repairMechanic || ''}
            loadOptions={listActiveUsers}
            getOptionKey={(user) => user.id}
            getOptionLabel={(user) => user.name}
            getOptionDescription={(user) => `${user.roleLabel} · ${user.email}`}
            placeholder="Nome, e-mail ou perfil"
            listLabel="Mecânicos ativos"
            filterOption={(user, search) =>
              (!search || `${user.name} ${user.email} ${user.roleLabel}`.toLocaleLowerCase('pt-BR').includes(search)) && user.role === 'mechanic'
            }
            onSelect={(user) => set('repairMechanic', user.name)}
            onClear={() => set('repairMechanic', '')}
          />
        )}
      </Field>
      {!assigned && !legacyAdvanced && (
        <div className="flex items-end">
          <ReadinessButton readiness={mechanicReadiness} disabled={assigned} busy={saving} className="btn btn-primary" onClick={onSaveMechanic}>
            {saving ? 'Salvando...' : 'Salvar mecânico'}
          </ReadinessButton>
        </div>
      )}

      {assigned && !started && !legacyAdvanced && (
        <div className="md:col-span-3 flex flex-wrap items-center gap-3">
          <ReadinessButton readiness={startRepairReadiness} busy={saving} className="btn btn-primary" onClick={onStartRepair}>
            {saving ? 'Registrando início...' : 'Iniciar execução'}
          </ReadinessButton>
          <span className="text-xs text-slate-500">O horário de início será registrado pelo servidor.</span>
        </div>
      )}
      {started && (
        <div className="md:col-span-3 flex flex-wrap items-center gap-3 text-sm text-slate-300">
          <Lock size={14} className="text-slate-400" aria-hidden="true" />
          Execução iniciada em {formatOperationalDateTimeBR(form.repairStartedAt)} por {form.repairMechanic}.
        </div>
      )}

      <div className="md:col-span-3 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-300">Itens da execução</span>
            {started ? (
              <p className="mt-1 text-xs text-slate-500">Marque cada item quando o serviço ou material tiver sido aplicado.</p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                <Lock size={12} aria-hidden="true" />
                Checklist bloqueada até iniciar a execução.
              </p>
            )}
          </div>
          <span className="text-xs text-slate-400">
            {completedTasks}/{tasks.length} concluídos
          </span>
        </div>
        {taskGroups.length > 0 ? (
          <div className={`service-entry-repair-groups${started ? '' : ' is-locked'}`}>
            {taskGroups.map(({ component, items }) => (
              <section key={component} className="service-entry-repair-group">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-200">{component}</h3>
                  <span className="text-xs text-slate-400">
                    {items.length} {items.length === 1 ? 'item' : 'itens'}
                  </span>
                </div>
                <div className="service-entry-repair-list">
                  {items.map(({ component: taskComponent, line, lineIndex }) => {
                    const timeUnit = isTimeUnit(line.budgetUnit);
                    const quantity = formatQuantity(line.budgetQuantity);
                    const elapsed = elapsedByTask.get(`${taskComponent}-${lineIndex}`);

                    return (
                      <label
                        key={`${taskComponent}-${lineIndex}`}
                        className={`service-entry-repair-task${line.repairCompletedAt ? ' is-complete' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(line.repairCompletedAt)}
                          disabled={!started || repairLocked || saving || Boolean(line.repairCompletedAt)}
                          onChange={() => onCompleteBudgetLine(taskComponent, lineIndex)}
                        />
                        <span className="service-entry-repair-task-name">
                          <strong>{line.budgetItem}</strong>
                          {line.repairCompletedAt && (
                            <span className="service-entry-repair-completion">
                              <small className="service-entry-repair-completion-date">
                                Concluído — {formatCompactDateTimeBR(line.repairCompletedAt)}
                              </small>
                              {elapsed && (
                                <small>
                                  {elapsed.duration} {elapsed.label}
                                </small>
                              )}
                              {line.repairCompletedBy?.name && <small>{line.repairCompletedBy.name}</small>}
                            </span>
                          )}
                        </span>
                        <span className="service-entry-repair-quantity">
                          {timeUnit && <Clock3 size={14} aria-hidden="true" />}
                          {quantity} {line.budgetUnit}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-rkmborder px-3 py-4 text-sm text-slate-500">
            Nenhum item de execução foi definido no orçamento.
          </p>
        )}
      </div>

      {started && (
        <section className="md:col-span-3 service-entry-repair-timeline" aria-label="Linha do tempo da execução">
          <h3 className="text-sm font-semibold text-slate-200">Linha do tempo</h3>
          <ol className="service-entry-repair-timeline-list">
            <li className="service-entry-repair-timeline-event is-start">
              <span className="service-entry-repair-timeline-marker" aria-hidden="true" />
              <div>
                <strong>Execução iniciada</strong>
                <p>
                  {formatOperationalDateTimeBR(form.repairStartedAt)} por {form.repairMechanic}.
                </p>
              </div>
            </li>
            {completedTasksByTime.map(({ key, component, line }) => {
              const elapsed = elapsedByTask.get(key);

              return (
                <li key={key} className="service-entry-repair-timeline-event">
                  <span className="service-entry-repair-timeline-marker is-complete" aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                  <div>
                    <strong>{line.budgetItem}</strong>
                    <p>
                      {formatCompactDateTimeBR(line.repairCompletedAt)} · {component}
                    </p>
                    {elapsed && <p>Concluído em {elapsed.duration}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </ServiceEntrySection>
  );
};
