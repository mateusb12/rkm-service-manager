import { Field, TextInput } from '../../../shared/ui/form-controls';
import { LockableField } from '../../../shared/ui/LockableField';
import { ClientSelector } from '../../pcp/clients';
import { ServiceEntryPhotoField, ServiceEntrySection, ServiceOrderInvoiceFileField } from './common';
import { useServiceOrderAdminUnlock } from './useServiceOrderAdminUnlock';
import { SearchableSelector } from '../../../shared/ui/SearchableSelector';
import { listActiveUsers } from '../../auth/security/service';

const listActiveCommercialUsers = async () => (await listActiveUsers()).filter((user) => user.role === 'commercial');

export const ServiceOrderReceptionStep = ({
  form,
  set,
  onInvoiceFileUpload,
  onInvoiceFileRemove,
  onInvoiceFileSelectExisting,
  invoiceFileIsExisting = false,
  addPhotos,
  removePhoto,
  fieldsLocked = false,
  canUnlock = false,
  readOnly = false,
}) => {
  const { locked: baseLocked, onUnlock } = useServiceOrderAdminUnlock(form.id, fieldsLocked, canUnlock);
  const locked = baseLocked || readOnly;
  const { locked: baseClientLocked, onUnlock: onClientUnlock } = useServiceOrderAdminUnlock(form.id, Boolean(form.id) || fieldsLocked, canUnlock);
  const clientLocked = baseClientLocked || readOnly;
  const { locked: baseOrderNumberLocked, onUnlock: onOrderNumberUnlock } = useServiceOrderAdminUnlock(
    form.id,
    Boolean(form.id) || fieldsLocked,
    canUnlock,
  );
  const orderNumberLocked = baseOrderNumberLocked || readOnly;
  const { locked: baseSellerLocked, onUnlock: onSellerUnlock } = useServiceOrderAdminUnlock(form.id, Boolean(form.id) || fieldsLocked, canUnlock);
  const sellerLocked = baseSellerLocked || readOnly;
  return (
    <>
      <ServiceEntrySection
        className="service-entry-reception-section"
        title="Recebimento PCP"
        description="Registre somente o necessário para abrir a OS. A identificação técnica fica para a oficina."
      >
        <Field label="Cliente" required>
          <LockableField locked={clientLocked} onUnlock={onClientUnlock} className="lockable-field-client-selector">
            <ClientSelector
              value={form.client}
              disabled={clientLocked}
              onSelect={(client) => {
                set('client', client.nomeFantasia);
                set('clientId', client.id);
              }}
              onClear={() => {
                set('client', '');
                set('clientId', null);
              }}
            />
          </LockableField>
        </Field>
        <Field label="Nº da OS" required hint={form.id ? 'Identificador fixo após a abertura da OS.' : undefined}>
          <LockableField locked={orderNumberLocked} onUnlock={onOrderNumberUnlock}>
            <TextInput
              value={form.orderNumber}
              onChange={(value) => set('orderNumber', value)}
              placeholder="Ex.: 254186"
              disabled={orderNumberLocked}
            />
          </LockableField>
        </Field>
        <Field label="Vendedor">
          <LockableField locked={sellerLocked} onUnlock={onSellerUnlock} className="lockable-field-icon-right-searchable">
            <SearchableSelector
              value={form.seller}
              loadOptions={listActiveCommercialUsers}
              getOptionKey={(user) => user.id}
              getOptionLabel={(user) => user.name}
              getOptionDescription={(user) => `${user.roleLabel} · ${user.email}`}
              placeholder="Selecione um vendedor"
              listLabel="Usuários do comercial"
              onSelect={(user) => set('seller', user.name)}
              onClear={() => set('seller', '')}
            />
          </LockableField>
        </Field>
      </ServiceEntrySection>
      <div className="service-entry-receiving-media-grid">
        <ServiceEntrySection title="Nota fiscal / documento" description="Registre o número e anexe uma única nota fiscal ou documento de entrada.">
          <Field label="Número da NF / documento" className="md:col-span-3" hint="Opcional — use N/A para registrar ausência de documento.">
            <LockableField locked={locked} onUnlock={onUnlock}>
              <TextInput
                value={form.invoiceNumber}
                onChange={(value) => set('invoiceNumber', value)}
                placeholder="Número da NF, N/A ou deixe em branco"
                disabled={locked}
              />
            </LockableField>
          </Field>
          <div className="md:col-span-3">
            <ServiceOrderInvoiceFileField
              file={form.invoiceFile}
              locked={locked}
              showLibrary
              allowDeleteSelected={!invoiceFileIsExisting}
              onUpload={onInvoiceFileUpload}
              onDeselect={() => {
                set('invoiceFileId', null);
                set('invoiceFile', null);
              }}
              onDelete={onInvoiceFileRemove}
              onSelectExisting={onInvoiceFileSelectExisting}
            />
          </div>
        </ServiceEntrySection>
        <ServiceEntrySection title="Fotos do equipamento" description="Adicione uma ou várias fotos para registrar como o equipamento chegou.">
          <div className="md:col-span-3">
            <ServiceEntryPhotoField
              label="Fotos da peça"
              hint="Opcional no recebimento — você pode adicionar várias fotos."
              photos={form.photos.arrival}
              onFiles={(files) => addPhotos('arrival', files)}
              onRemove={(photo) => removePhoto('arrival', photo)}
              onSelectExisting={(photo) => set('photos', { ...form.photos, arrival: [...form.photos.arrival, photo] })}
              locked={locked}
            />
          </div>
        </ServiceEntrySection>
      </div>
    </>
  );
};
