import { ServiceEntrySection } from './common';

export const ServiceOrderDispatchStep = ({ deliveryTransition }) => (
  <ServiceEntrySection title="Entrega" description="Consulte quando e por quem a ordem entrou nesta etapa.">
    {deliveryTransition && (
      <div className="md:col-span-3 service-entry-dispatch-audit-card">
        <div className="service-entry-dispatch-audit-heading">
          <strong>Entrada na etapa Entrega</strong>
        </div>
        <div className="service-entry-dispatch-audit-details">
          <div>
            <span>Quando</span>
            <strong>{new Date(deliveryTransition.changedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong>
          </div>
          <div>
            <span>Quem realizou</span>
            <strong>{deliveryTransition.changedBy?.name || 'Usuário'}</strong>
          </div>
        </div>
      </div>
    )}
  </ServiceEntrySection>
);
