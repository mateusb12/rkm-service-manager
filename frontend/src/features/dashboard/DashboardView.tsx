// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadServiceEntries, loadServiceEntryStages } from '../service-orders/service';
import { mapServiceEntryToDashboardService } from './model';
import { StatusTag } from '../../shared/ui/tags';
import { LizyReferenceCard } from '../../shared/dev/lizy-reference';
import { useLocalDevelopment } from '../../shared/dev/local-development';
import { RainbowBadge } from '../../shared/ui/RainbowBadge';

const serviceOrderNumberCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const KPICard = ({ label, value, accent, icon, onClick, active = false, illustrated = false }) => {
  const content = (
    <>
      <div className={`kpi-icon rounded-lg flex items-center justify-center ${accent}${illustrated ? ' kpi-icon-illustrated' : ''}`}>{icon}</div>
      <div className="kpi-content">
        <div className="kpi-label">{label}</div>
        <div className="kpi-value">{value}</div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={`rkm-card kpi-card kpi-card-selectable${active ? ' is-selected' : ''}`}
        onClick={onClick}
        aria-pressed={active}
      >
        {content}
      </button>
    );
  }

  return <div className="rkm-card kpi-card">{content}</div>;
};

export const DashboardView = () => {
  const navigate = useNavigate();
  const showDevGuides = useLocalDevelopment();
  const [entries, setEntries] = useState([]);
  const [stages, setStages] = useState([]);
  const [loadingEntries, setLoadingEntries] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState(null);

  useEffect(() => {
    let active = true;
    const refreshServiceOrders = () => {
      Promise.all([loadServiceEntries(), loadServiceEntryStages()])
        .then(([loadedEntries, loadedStages]) => {
          if (!active) return;
          setEntries(loadedEntries);
          setStages(loadedStages);
        })
        .catch(() => {
          if (active) setEntries([]);
        })
        .finally(() => {
          if (active) setLoadingEntries(false);
        });
    };
    refreshServiceOrders();
    window.addEventListener('service-orders-changed', refreshServiceOrders);
    return () => {
      active = false;
      window.removeEventListener('service-orders-changed', refreshServiceOrders);
    };
  }, []);

  const services = useMemo(() => entries.map((entry) => mapServiceEntryToDashboardService(entry, stages)), [entries, stages]);
  const awaitingDisassembly = services.filter((service) => service.awaitingDisassembly).length;
  const awaitingCustomerApproval = services.filter((service) => service.awaitingCustomerApproval).length;
  const awaitingRepair = services.filter((service) => service.awaitingRepair).length;
  const repairItemsCompleted = services.filter((service) => service.repairItemsCompleted).length;
  const visibleServices = selectedFilter ? services.filter((service) => service[selectedFilter]) : services;
  const sortedVisibleServices = useMemo(
    () => [...visibleServices].sort((left, right) => serviceOrderNumberCollator.compare(right.id.replace(/\s+/g, ''), left.id.replace(/\s+/g, ''))),
    [visibleServices],
  );
  const selectedFilterLabel = {
    awaitingDisassembly: 'aguardando desmontagem',
    awaitingCustomerApproval: 'aguardando aprovação do cliente',
    awaitingRepair: 'aguardando execução',
    repairItemsCompleted: 'com execução finalizada',
  }[selectedFilter];

  return (
    <div className="p-4 md:p-6 space-y-6">
      {showDevGuides && (
        <LizyReferenceCard
          source="Serviços → Desmontagem"
          detail="Referência para visão geral das OS, status, técnico responsável e andamento operacional."
        />
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard
          label="Aguardando desmontagem"
          value={awaitingDisassembly}
          accent="bg-blue-500/20 text-blue-300"
          icon={<img className="kpi-illustration" src="/assets/desmontagem.png" alt="" />}
          onClick={() => setSelectedFilter((selected) => (selected === 'awaitingDisassembly' ? null : 'awaitingDisassembly'))}
          active={selectedFilter === 'awaitingDisassembly'}
          illustrated
        />
        <KPICard
          label="Aguardando aprovação do cliente"
          value={awaitingCustomerApproval}
          accent="bg-amber-500/20 text-amber-300"
          icon={<img className="kpi-illustration" src="/assets/cliente-aprovou.png" alt="" />}
          onClick={() => setSelectedFilter((selected) => (selected === 'awaitingCustomerApproval' ? null : 'awaitingCustomerApproval'))}
          active={selectedFilter === 'awaitingCustomerApproval'}
          illustrated
        />
        <KPICard
          label="Aguardando execução"
          value={awaitingRepair}
          accent="bg-violet-500/20 text-violet-300"
          icon={<img className="kpi-illustration" src="/assets/reparo.png?v=2" alt="" />}
          onClick={() => setSelectedFilter((selected) => (selected === 'awaitingRepair' ? null : 'awaitingRepair'))}
          active={selectedFilter === 'awaitingRepair'}
          illustrated
        />
        <KPICard
          label="Finalizadas"
          value={repairItemsCompleted}
          accent="bg-emerald-500/20 text-emerald-300"
          icon={<img className="kpi-illustration" src="/assets/finalizados.png" alt="" />}
          onClick={() => setSelectedFilter((selected) => (selected === 'repairItemsCompleted' ? null : 'repairItemsCompleted'))}
          active={selectedFilter === 'repairItemsCompleted'}
          illustrated
        />
      </div>

      <div className="rkm-card overflow-hidden">
        <div className="dashboard-section-header px-5 py-3.5 border-b border-rkmborder flex items-center gap-2 flex-wrap">
          <span className="sec-bullet" />
          <div className="dashboard-section-title text-sm font-semibold flex-1">Serviços — Acompanhamento Operacional</div>
          <span className="dashboard-section-count text-xs text-slate-500">
            {selectedFilter
              ? `${visibleServices.length} OS ${selectedFilterLabel} · ${services.length} OS no total`
              : `${services.length} OS cadastrada${services.length === 1 ? '' : 's'}`}
          </span>
        </div>
        {loadingEntries ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">Carregando OS...</div>
        ) : visibleServices.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            {services.length === 0
              ? 'Nenhuma OS cadastrada ainda. Crie uma ordem de serviço para acompanhar o andamento aqui.'
              : `Nenhuma OS ${selectedFilterLabel}.`}
          </div>
        ) : (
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
                  ].map(({ label, className }) => (
                    <th key={label} className={`text-left font-medium px-5 py-3 ${className}`}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedVisibleServices.map((service) => (
                  <tr
                    key={service.id}
                    className="cursor-pointer border-t border-rkmborder hover:bg-rkmcard2/40 transition"
                    tabIndex={0}
                    aria-label={`Abrir OS ${service.id}`}
                    onClick={() => navigate(`/receiving?order=${encodeURIComponent(service.id)}`)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      navigate(`/receiving?order=${encodeURIComponent(service.id)}`);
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
