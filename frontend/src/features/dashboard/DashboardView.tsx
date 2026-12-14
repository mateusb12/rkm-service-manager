// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCachedServiceEntries, getCachedServiceEntryStages, loadServiceEntries, loadServiceEntryStages } from '../service-orders/service';
import { mapServiceOrderToServiceOrderListItem } from '../service-orders/service-order-list-item';
import { ServiceOrderListTable } from '../service-orders/ServiceOrderListTable';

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
  const [entries, setEntries] = useState(() => getCachedServiceEntries() || []);
  const [stages, setStages] = useState(() => getCachedServiceEntryStages() || []);
  const [loadingEntries, setLoadingEntries] = useState(() => !getCachedServiceEntries());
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
          if (active && !getCachedServiceEntries()) setEntries([]);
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

  const orderListItems = useMemo(() => entries.map((entry) => mapServiceOrderToServiceOrderListItem(entry, stages)), [entries, stages]);
  const awaitingDisassembly = orderListItems.filter((item) => item.awaitingDisassembly).length;
  const awaitingCustomerApproval = orderListItems.filter((item) => item.awaitingCustomerApproval).length;
  const awaitingRepair = orderListItems.filter((item) => item.awaitingRepair).length;
  const repairItemsCompleted = orderListItems.filter((item) => item.repairItemsCompleted).length;
  const visibleOrderListItems = selectedFilter ? orderListItems.filter((item) => item[selectedFilter]) : orderListItems;
  const selectedFilterLabel = {
    awaitingDisassembly: 'aguardando desmontagem',
    awaitingCustomerApproval: 'aguardando aprovação do cliente',
    awaitingRepair: 'aguardando execução',
    repairItemsCompleted: 'com execução finalizada',
  }[selectedFilter];

  return (
    <div className="p-4 md:p-6 space-y-6">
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
          <div className="dashboard-section-title text-sm font-semibold flex-1">Acompanhamento de OS</div>
          <span className="dashboard-section-count text-xs text-slate-500">
            {selectedFilter
              ? `${visibleOrderListItems.length} OS ${selectedFilterLabel} · ${orderListItems.length} OS no total`
              : `${orderListItems.length} OS cadastrada${orderListItems.length === 1 ? '' : 's'}`}
          </span>
        </div>
        <ServiceOrderListTable
          items={visibleOrderListItems}
          loading={loadingEntries}
          onOpen={(item) => navigate(`/receiving?order=${encodeURIComponent(item.id)}`)}
          emptyMessage={
            orderListItems.length === 0
              ? 'Nenhuma OS cadastrada ainda. Crie uma ordem de serviço para acompanhar o andamento aqui.'
              : `Nenhuma OS ${selectedFilterLabel}.`
          }
        />
      </div>
    </div>
  );
};
