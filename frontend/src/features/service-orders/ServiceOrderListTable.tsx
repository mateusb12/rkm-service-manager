import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { StatusTag } from '../../shared/ui/tags';
import { RainbowBadge } from '../../shared/ui/RainbowBadge';
import { Tooltip } from '../../Tooltip';
import { getFilePreviewUrl, getFileThumbUrl } from '../files/service';

const orderNumberCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const ServicePhotoCell = ({ photo }) => {
  const [thumbnailUrl, setThumbnailUrl] = useState('');

  useEffect(() => {
    let active = true;
    setThumbnailUrl('');
    if (photo?.key) {
      void getFileThumbUrl(photo.key)
        .then((url) => {
          if (active) setThumbnailUrl(url);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [photo?.key]);

  if (!photo || !thumbnailUrl) {
    return (
      <span className="text-slate-500" aria-label={photo ? 'Carregando foto' : 'Sem foto'}>
        {photo ? '…' : '—'}
      </span>
    );
  }

  return (
    <Tooltip
      mode="anchor"
      targetClassName="inline-flex"
      content={<img className="dashboard-service-photo-preview" src={thumbnailUrl} alt={`Prévia da foto: ${photo.name || 'equipamento'}`} />}
    >
      <button
        type="button"
        className="dashboard-service-photo-button"
        title={`Abrir foto: ${photo.name || 'equipamento'}`}
        aria-label={`Abrir foto do equipamento: ${photo.name || 'imagem'}`}
        onClick={(event) => {
          event.stopPropagation();
          const opened = window.open('', '_blank');
          void getFilePreviewUrl(photo.key)
            .then((url) => {
              if (opened) opened.location.href = url;
            })
            .catch(() => opened?.close());
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <img src={thumbnailUrl} alt="" loading="lazy" />
      </button>
    </Tooltip>
  );
};

export const ServiceOrderListTable = ({ items, loading, onOpen, selectedId, renderActions, onCreate, emptyMessage }) => {
  if (loading) return <div className="px-5 py-10 text-center text-sm text-slate-500">Carregando OS...</div>;

  if (items.length === 0 && !onCreate) {
    return (
      <div className="px-5 py-10 text-center text-sm text-slate-500">
        {emptyMessage || 'Nenhuma OS cadastrada ainda. Crie uma ordem de serviço para acompanhar o andamento aqui.'}
      </div>
    );
  }

  const sortedItems = [...items].sort((left, right) => orderNumberCollator.compare(right.id.replace(/\s+/g, ''), left.id.replace(/\s+/g, '')));

  return (
    <>
      <div className="dashboard-orders-desktop overflow-x-auto">
        <table className="dashboard-services-table w-full table-fixed text-sm">
          <thead>
            <tr className="text-slate-400 text-xs uppercase tracking-wide">
              {[
                { label: 'OS / Laudo', className: 'dashboard-order-column' },
                { label: 'Cliente', className: 'dashboard-client-column' },
                { label: 'Equipamento', className: 'dashboard-equipment-column' },
                { label: 'Foto', className: 'dashboard-photo-column' },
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
            {items.length === 0 && (
              <tr>
                <td colSpan={renderActions ? 10 : 9} className="px-5 py-10 text-center text-sm text-slate-500">
                  {emptyMessage || 'Nenhuma OS cadastrada ainda.'}
                </td>
              </tr>
            )}
            {sortedItems.map((item) => (
              <tr
                key={item.id}
                className={`cursor-pointer border-t border-rkmborder hover:bg-rkmcard2/40 transition${selectedId === item.entryId ? ' is-selected' : ''}`}
                tabIndex={0}
                aria-label={`Abrir OS ${item.id}`}
                aria-current={selectedId === item.entryId ? 'true' : undefined}
                onClick={() => onOpen(item)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  if (event.target !== event.currentTarget) return;
                  event.preventDefault();
                  onOpen(item);
                }}
              >
                <td className="px-5 py-3 font-medium text-slate-100">{item.id}</td>
                <td className="px-5 py-3 text-slate-300">
                  <RainbowBadge colorKey={item.client} className="dashboard-client-badge">
                    {item.client}
                  </RainbowBadge>
                </td>
                <td className="px-5 py-3 text-slate-300 dashboard-equipment-cell" title={item.equipment}>
                  {item.equipment}
                </td>
                <td className="px-2 py-2 text-center dashboard-photo-cell">
                  <ServicePhotoCell photo={item.arrivalPhoto} />
                </td>
                <td className="px-5 py-3 text-slate-300 dashboard-seller-cell" title={item.seller}>
                  {item.seller}
                </td>
                <td className="px-5 py-3 text-slate-400">{item.date}</td>
                <td className="px-5 py-3 text-slate-400">{item.age}</td>
                <td className="px-5 py-3">
                  <div className="dashboard-mini-stepper" role="img" aria-label={`Etapa ${item.step} de ${item.stepTotal}: ${item.stageLabel}`}>
                    {Array.from({ length: item.stepTotal }, (_, index) => (
                      <span
                        key={index}
                        className={`dashboard-mini-stepper-dot${index + 1 < item.step ? ' is-complete' : ''}${index + 1 === item.step ? ` is-current is-current-step-${item.step}` : ''}`}
                        title={item.stageLabels[index] || `Etapa ${index + 1}`}
                      />
                    ))}
                  </div>
                </td>
                <td className="px-5 py-3 text-center">
                  <StatusTag status={item.status} className="table-tag table-status" />
                </td>
                {renderActions && (
                  <td className="px-5 py-3" onClick={(event) => event.stopPropagation()}>
                    {renderActions(item)}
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
                <td colSpan={renderActions ? 10 : 9}>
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
      <div className="dashboard-orders-mobile">
        {sortedItems.map((item) => (
          <article key={item.id} className={`dashboard-order-card${selectedId === item.entryId ? ' is-selected' : ''}`}>
            <div className="dashboard-order-card-header">
              <button
                type="button"
                className="dashboard-order-card-open"
                aria-label={`Abrir OS ${item.id}`}
                aria-current={selectedId === item.entryId ? 'true' : undefined}
                onClick={() => onOpen(item)}
              >
                <span className="dashboard-order-card-id">{item.id}</span>
                <StatusTag status={item.status} className="table-tag table-status" />
              </button>
              <ServicePhotoCell photo={item.arrivalPhoto} />
            </div>
            <button type="button" className="dashboard-order-card-main" aria-label={`Abrir detalhes da OS ${item.id}`} onClick={() => onOpen(item)}>
              <div className="dashboard-order-card-client">
                <RainbowBadge colorKey={item.client} className="dashboard-client-badge">
                  {item.client}
                </RainbowBadge>
              </div>
              <div className="dashboard-order-card-equipment" title={item.equipment}>
                {item.equipment}
              </div>
              <div className="dashboard-order-card-meta">
                <div>
                  <span>Vendedor</span>
                  <strong>{item.seller}</strong>
                </div>
                <div>
                  <span>Data</span>
                  <strong>{item.date}</strong>
                </div>
                <div>
                  <span>Idade</span>
                  <strong>{item.age}</strong>
                </div>
              </div>
              <div className="dashboard-order-card-stage">
                <div className="dashboard-mini-stepper" role="img" aria-label={`Etapa ${item.step} de ${item.stepTotal}: ${item.stageLabel}`}>
                  {Array.from({ length: item.stepTotal }, (_, index) => (
                    <span
                      key={index}
                      className={`dashboard-mini-stepper-dot${index + 1 < item.step ? ' is-complete' : ''}${index + 1 === item.step ? ` is-current is-current-step-${item.step}` : ''}`}
                    />
                  ))}
                </div>
                <span>{item.stageLabel}</span>
              </div>
            </button>
            {renderActions && <div className="dashboard-order-card-actions">{renderActions(item)}</div>}
          </article>
        ))}
        {items.length === 0 && <div className="px-5 py-10 text-center text-sm text-slate-500">{emptyMessage || 'Nenhuma OS cadastrada ainda.'}</div>}
        {onCreate && (
          <button type="button" className="dashboard-order-card-create" onClick={onCreate}>
            <Plus size={16} aria-hidden="true" />
            Adicionar nova OS
          </button>
        )}
      </div>
    </>
  );
};
