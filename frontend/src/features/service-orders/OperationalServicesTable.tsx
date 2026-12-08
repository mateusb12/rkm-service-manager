import React from 'react';
import { Plus } from 'lucide-react';
import { StatusTag } from '../../shared/ui/tags';
import { RainbowBadge } from '../../shared/ui/RainbowBadge';

const orderNumberCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

export const OperationalServicesTable = ({ services, loading, onOpen, selectedId, renderActions, onCreate, emptyMessage }) => {
  if (loading) return <div className="px-5 py-10 text-center text-sm text-slate-500">Carregando OS...</div>;

  if (services.length === 0 && !onCreate) {
    return (
      <div className="px-5 py-10 text-center text-sm text-slate-500">
        {emptyMessage || 'Nenhuma OS cadastrada ainda. Crie uma ordem de serviço para acompanhar o andamento aqui.'}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="dashboard-services-table w-full table-fixed text-sm">
        <thead>
          <tr className="text-slate-400 text-xs uppercase tracking-wide">
            {[
              { label: 'OS / Laudo', className: 'dashboard-order-column' },
              { label: 'Cliente', className: 'dashboard-client-column' },
              { label: 'Equipamento', className: 'dashboard-equipment-column' },
              { label: 'Vendedor', className: 'dashboard-seller-column' },
              { label: 'Data', className: 'dashboard-date-column' },
              { label: 'Idade', className: 'dashboard-age-column' },
              { label: 'Etapa', className: 'dashboard-stage-column' },
              { label: 'Status', className: 'dashboard-status-column' },
              ...(renderActions ? [{ label: 'Ações', className: 'dashboard-actions-column' }] : []),
            ].map(({ label, className }) => (
              <th key={label} className={`text-left font-medium px-5 py-3 ${className}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {services.length === 0 && (
            <tr>
              <td colSpan={renderActions ? 9 : 8} className="px-5 py-10 text-center text-sm text-slate-500">
                {emptyMessage || 'Nenhuma OS cadastrada ainda.'}
              </td>
            </tr>
          )}
          {[...services]
            .sort((left, right) => orderNumberCollator.compare(right.id.replace(/\s+/g, ''), left.id.replace(/\s+/g, '')))
            .map((service) => (
              <tr
                key={service.id}
                className={`cursor-pointer border-t border-rkmborder hover:bg-rkmcard2/40 transition${selectedId === service.entryId ? ' is-selected' : ''}`}
                tabIndex={0}
                aria-label={`Abrir OS ${service.id}`}
                aria-current={selectedId === service.entryId ? 'true' : undefined}
                onClick={() => onOpen(service)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  if (event.target !== event.currentTarget) return;
                  event.preventDefault();
                  onOpen(service);
                }}
              >
                <td className="px-5 py-3 font-medium text-slate-100">{service.id}</td>
                <td className="px-5 py-3 text-slate-300">
                  <RainbowBadge colorKey={service.client} className="dashboard-client-badge">
                    {service.client}
                  </RainbowBadge>
                </td>
                <td className="px-5 py-3 text-slate-300 dashboard-equipment-cell" title={service.equipment}>
                  {service.equipment}
                </td>
                <td className="px-5 py-3 text-slate-300 dashboard-seller-cell" title={service.seller}>
                  {service.seller}
                </td>
                <td className="px-5 py-3 text-slate-400">{service.date}</td>
                <td className="px-5 py-3 text-slate-400">{service.age}</td>
                <td className="px-5 py-3">
                  <div
                    className="dashboard-mini-stepper"
                    role="img"
                    aria-label={`Etapa ${service.step} de ${service.stepTotal}: ${service.stageLabel}`}
                  >
                    {Array.from({ length: service.stepTotal }, (_, index) => (
                      <span
                        key={index}
                        className={`dashboard-mini-stepper-dot${index + 1 < service.step ? ' is-complete' : ''}${index + 1 === service.step ? ` is-current is-current-step-${service.step}` : ''}`}
                        title={service.stageLabels[index] || `Etapa ${index + 1}`}
                      />
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3 text-center">
                  <StatusTag status={service.status} className="table-tag table-status" />
                </td>
                {renderActions && (
                  <td className="px-5 py-3" onClick={(event) => event.stopPropagation()}>
                    {renderActions(service)}
                  </td>
                )}
              </tr>
            ))}
          {onCreate && (
            <tr
              className="service-entry-add-row"
              tabIndex={0}
              onClick={onCreate}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onCreate();
                }
              }}
            >
              <td colSpan={renderActions ? 9 : 8}>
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
  );
};
