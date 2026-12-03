// @ts-nocheck
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Trash2 } from 'lucide-react';

import { can } from '../auth';
import { deleteServiceEntry, getServiceEntry } from './service';
import { deleteServiceEntryPhoto } from './photo-storage';
import { deleteFile, getFileThumbUrl } from '../files/service';

const FIELD_LABELS = {
  orderNumber: 'Nº da OS',
  orderType: 'Tipo',
  stage: 'Etapa',
  status: 'Status',
  previousOrderNumber: 'OS anterior',
  expectedDeliveryDate: 'Previsão de entrega',
  urgent: 'Urgente',
  client: 'Cliente',
  clientReference: 'Referência do cliente',
  requester: 'Solicitante',
  openingDate: 'Data de abertura',
  invoiceNumber: 'Nota fiscal',
  equipment: 'Equipamento',
  claimedDefect: 'Defeito relatado',
  cylinderInternalDiameter: 'Diâmetro interno (mm)',
  cylinderExternalDiameter: 'Diâmetro externo (mm)',
  cylinderLength: 'Comprimento (mm)',
  cylinderStroke: 'Curso (mm)',
  cylinderRodDiameter: 'Diâmetro da haste (mm)',
  cylinderOptionalItems: 'Componentes',
  cylinderOptionalItemsOther: 'Outros componentes',
  receivedBy: 'Recebido por',
  seller: 'Vendedor',
  deliveredBy: 'Entregue por',
  receivedAccessories: 'Acessórios recebidos',
  disassemblyOperator: 'Responsável pela desmontagem',
  disassemblyStartedAt: 'Início da desmontagem',
  disassemblyEndedAt: 'Fim da desmontagem',
  disassemblyNotes: 'Observações da desmontagem',
  repairMechanic: 'Mecânico da execução',
  repairStartedAt: 'Início da execução',
  repairCompletedAt: 'Fim da execução',
  approvalStatus: 'Decisão do cliente',
  approvalDecisionAt: 'Decisão registrada em',
  approvalReference: 'Referência da aprovação',
  dispatchMethod: 'Forma de envio',
  dispatchReference: 'Referência de envio',
  dispatchNotes: 'Observações de envio',
  createdAt: 'Criada em',
};

// ponytail: campos internos/estruturados ficam fora da lista genérica (checklist e fotos têm seção própria)
const HIDDEN_FIELDS = new Set([
  'id',
  'photos',
  'disassemblyChecklist',
  'invoiceFile',
  'invoiceFileId',
  'clientId',
  'updatedAt',
  'availableThroughStage',
  'hydraulic',
  'pneumatic',
]);

const formatValue = (value) => {
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
};

const isFilled = (value) => {
  if (value === null || value === undefined || value === false || value === 0) return false;
  if (Array.isArray(value)) return value.length > 0 && value.every((item) => typeof item !== 'object');
  if (typeof value === 'object') return false;
  return String(value).trim() !== '';
};

const PhotoThumb = ({ photo }) => {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let active = true;
    if (photo.key)
      getFileThumbUrl(photo.key).then(
        (loaded) => active && setUrl(loaded),
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, [photo.key]);
  return (
    <figure className="m-0 overflow-hidden rounded-lg border border-rkmborder bg-slate-900/40">
      {url ? (
        <img src={url} alt={photo.name || 'Foto'} className="h-32 w-full object-cover" />
      ) : (
        <div className="flex h-32 items-center justify-center text-xs text-slate-500">Sem prévia</div>
      )}
      <figcaption className="truncate px-2 py-1 text-xs text-slate-400" title={photo.name}>
        {photo.name || photo.key || photo.id}
      </figcaption>
    </figure>
  );
};

export const ServiceOrderDeleteView = ({ id, user }) => {
  const navigate = useNavigate();
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const allowed = can(user, 'service.edit_assigned');

  useEffect(() => {
    if (!allowed) return;
    getServiceEntry(id).then(setEntry, () => setError(`Não foi possível carregar a OS ${id}.`));
  }, [id, allowed]);

  if (!allowed) return <main className="p-6 text-slate-300">Você não tem permissão para excluir ordens de serviço.</main>;

  const photos = entry ? Object.values(entry.photos || {}).flat() : [];
  const fields = entry ? Object.entries(entry).filter(([key, value]) => !HIDDEN_FIELDS.has(key) && isFilled(value)) : [];
  const checklist = (entry?.disassemblyChecklist || []).filter(
    (item) => item.status || item.diagnosis || item.solution || item.notes || item.budgetItem,
  );

  const confirmDelete = async () => {
    setDeleting(true);
    setError('');
    try {
      await deleteServiceEntry(entry);
      let failedPhotoCleanup = false;
      const deleted = new Set();
      for (const photo of photos) {
        const reference = photo.key || photo.id;
        if (!reference || deleted.has(reference)) continue;
        deleted.add(reference);
        try {
          if (photo.key) await deleteFile(photo.key);
          else await deleteServiceEntryPhoto(photo.id);
        } catch {
          failedPhotoCleanup = true;
        }
      }
      window.dispatchEvent(new Event('service-orders-changed'));
      if (failedPhotoCleanup) window.alert(`A OS ${entry.orderNumber} foi excluída, mas alguns arquivos não puderam ser removidos.`);
      navigate('/receiving');
    } catch {
      setError(`Não foi possível excluir a OS ${entry.orderNumber}. Tente novamente.`);
      setDeleting(false);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-5 service-entry-page">
      <button type="button" className="btn btn-ghost" onClick={() => navigate('/receiving')}>
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        Voltar para as OS
      </button>

      <section className="rkm-card p-5 space-y-2 border border-red-500/40">
        <span className="text-xs font-bold uppercase tracking-widest text-red-400">Exclusão definitiva</span>
        <h1 className="text-xl font-semibold text-slate-100">Excluir {entry?.orderNumber || id}?</h1>
        <p className="text-sm text-slate-400">
          Tudo abaixo será apagado permanentemente, incluindo {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}. Esta ação não pode ser
          desfeita.
        </p>
      </section>

      {error && (
        <div role="alert" className="service-entry-toast rounded-lg p-4 text-sm">
          {error}
        </div>
      )}
      {!entry && !error && <div className="rkm-card p-5 text-sm text-slate-400">Carregando OS…</div>}

      {entry && (
        <>
          <section className="rkm-card p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Campos preenchidos ({fields.length})</h2>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(([key, value]) => (
                <div key={key}>
                  <dt className="text-xs uppercase text-slate-500">{FIELD_LABELS[key] || key}</dt>
                  <dd className="m-0 whitespace-pre-line text-sm text-slate-200">{formatValue(value)}</dd>
                </div>
              ))}
              {entry.invoiceFile && (
                <div>
                  <dt className="text-xs uppercase text-slate-500">Arquivo da nota fiscal</dt>
                  <dd className="m-0 text-sm text-slate-200">{entry.invoiceFile.name || entry.invoiceFile.key}</dd>
                </div>
              )}
            </dl>
          </section>

          {checklist.length > 0 && (
            <section className="rkm-card p-5 space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Checklist de desmontagem / orçamento</h2>
              <table className="service-entry-table w-full text-sm">
                <thead>
                  <tr>
                    <th>Componente</th>
                    <th>Situação</th>
                    <th>Diagnóstico</th>
                    <th>Solução</th>
                    <th>Item do orçamento</th>
                  </tr>
                </thead>
                <tbody>
                  {checklist.map((item) => (
                    <tr key={item.component}>
                      <td>{item.component}</td>
                      <td>{item.status || '—'}</td>
                      <td>{item.diagnosis || item.notes || '—'}</td>
                      <td>{item.solution || '—'}</td>
                      <td>
                        {(item.budgetItems?.length ? item.budgetItems.map((line) => line.budgetItem) : [item.budgetItem])
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="rkm-card p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Fotos que serão apagadas ({photos.length})</h2>
            {photos.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {photos.map((photo) => (
                  <PhotoThumb key={photo.key || photo.id} photo={photo} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Nenhuma foto vinculada.</p>
            )}
          </section>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" disabled={deleting} onClick={() => navigate('/receiving')}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn service-entry-delete-confirm inline-flex items-center gap-2 bg-red-600 text-white hover:bg-red-500"
              disabled={deleting}
              onClick={confirmDelete}
            >
              <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              {deleting ? 'Excluindo…' : 'Excluir definitivamente'}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
