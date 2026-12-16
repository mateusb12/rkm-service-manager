import { CalendarDays, ShieldCheck, UserRound } from 'lucide-react';

import { ServiceEntrySection } from './common';

const WARRANTY_DAYS = 90;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const ptBrMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const ptBrDateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeStyle: 'short' });

const clampPercent = (value) => Math.min(100, Math.max(0, value));
const formatWarrantyDate = (date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.day} ${parts.month.replace('.', '')} ${parts.year}`;
};

const getWarrantyMonths = (start, end) => {
  const months = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const lastMonth = new Date(end.getFullYear(), end.getMonth(), 1);

  while (cursor <= lastMonth) {
    const monthStart = new Date(cursor);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const segmentStart = Math.max(start.getTime(), monthStart.getTime());
    const segmentEnd = Math.min(end.getTime(), monthEnd.getTime());
    if (segmentEnd > segmentStart)
      months.push({
        key: `${cursor.getFullYear()}-${cursor.getMonth()}`,
        label: ptBrMonth.format(cursor).replace('.', '').toLocaleUpperCase('pt-BR'),
        start: clampPercent(((segmentStart - start.getTime()) / (end.getTime() - start.getTime())) * 100),
        end: clampPercent(((segmentEnd - start.getTime()) / (end.getTime() - start.getTime())) * 100),
      });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return months;
};

const getWarrantyStatus = (daysRemaining) => {
  if (daysRemaining === 0) return { label: 'Garantia encerrada', tone: 'ended' };
  if (daysRemaining <= 7) return { label: 'Vencimento iminente', tone: 'urgent' };
  if (daysRemaining <= 30) return { label: 'Próxima do vencimento', tone: 'soon' };
  return { label: 'Garantia vigente', tone: 'active' };
};

export const ServiceOrderDispatchStep = ({ deliveryTransition }) => {
  const deliveryDate = deliveryTransition ? new Date(deliveryTransition.changedAt) : null;
  const validDeliveryDate = deliveryDate && Number.isFinite(deliveryDate.getTime());
  const warrantyEnd = validDeliveryDate ? new Date(deliveryDate.getTime() + WARRANTY_DAYS * DAY_IN_MS) : null;
  const now = new Date();
  const warrantyActive = validDeliveryDate && now < warrantyEnd;
  const daysRemaining = warrantyActive ? Math.ceil((warrantyEnd - now) / DAY_IN_MS) : 0;
  const elapsedDays = WARRANTY_DAYS - daysRemaining;
  const status = getWarrantyStatus(daysRemaining);
  const progress = validDeliveryDate
    ? clampPercent(((now.getTime() - deliveryDate.getTime()) / (warrantyEnd.getTime() - deliveryDate.getTime())) * 100)
    : 0;
  const months = validDeliveryDate ? getWarrantyMonths(deliveryDate, warrantyEnd) : [];
  const todayPosition = clampPercent(progress);
  const monthStyle = (month) => ({ left: `${(month.start + month.end) / 2}%` });

  return (
    <ServiceEntrySection title="Garantia" description="Acompanhe os 90 dias de garantia a partir da entrada da OS em Entrega.">
      {validDeliveryDate ? (
        <div className={`md:col-span-3 service-entry-warranty-card is-${status.tone}`}>
          <header className="service-entry-warranty-header">
            <div className="service-entry-warranty-title">
              <ShieldCheck size={19} />
              <strong>Garantia do serviço</strong>
            </div>
            <span className="service-entry-warranty-status">
              <i />
              {status.label}
            </span>
          </header>

          <div className="service-entry-warranty-main">
            <div className="service-entry-warranty-remaining">
              <div>
                <strong>{daysRemaining}</strong>
                <span>{daysRemaining === 1 ? 'dia restante' : 'dias restantes'}</span>
              </div>
              <small>De {WARRANTY_DAYS} dias de garantia</small>
            </div>
            <div className="service-entry-warranty-expiry">
              <span>Válida até</span>
              <strong title={ptBrDateTime.format(warrantyEnd)}>{formatWarrantyDate(warrantyEnd)}</strong>
            </div>
          </div>

          <div
            className="service-entry-warranty-timeline"
            aria-label={`Período da garantia: ${formatWarrantyDate(deliveryDate)} a ${formatWarrantyDate(warrantyEnd)}`}
          >
            <div className="service-entry-warranty-months" aria-hidden="true">
              {months.map((month) => (
                <span key={month.key} style={monthStyle(month)}>
                  {month.label}
                </span>
              ))}
            </div>
            <div className="service-entry-warranty-track">
              <div className="service-entry-warranty-elapsed" style={{ width: `${warrantyActive ? progress : 100}%` }} />
              {warrantyActive && (
                <div className="service-entry-warranty-remaining-bar" style={{ left: `${progress}%`, width: `${100 - progress}%` }} />
              )}
              {months.slice(1).map((month) => (
                <i className="service-entry-warranty-divider" key={month.key} style={{ left: `${month.start}%` }} />
              ))}
              {warrantyActive && <div className="service-entry-warranty-today" style={{ left: `${todayPosition}%` }} />}
              {warrantyActive && (
                <span className="service-entry-warranty-today-label" style={{ left: `clamp(18px, ${todayPosition}%, calc(100% - 18px))` }}>
                  Hoje
                </span>
              )}
            </div>
            <div className="service-entry-warranty-endpoints">
              <span title={ptBrDateTime.format(deliveryDate)}>{formatWarrantyDate(deliveryDate)}</span>
              <span title={ptBrDateTime.format(warrantyEnd)}>{formatWarrantyDate(warrantyEnd)}</span>
            </div>
          </div>

          <footer className="service-entry-warranty-footer">
            <span>
              <UserRound size={15} />
              Registrada por {deliveryTransition.changedBy?.name || 'Usuário'}
            </span>
            <span>
              {elapsedDays} de {WARRANTY_DAYS} dias decorridos
            </span>
          </footer>
        </div>
      ) : (
        <div className="md:col-span-3 service-entry-warranty-empty">
          <CalendarDays size={20} />
          <span>
            {deliveryTransition
              ? 'Não foi possível exibir a garantia porque a data de entrega é inválida.'
              : 'O período de garantia será exibido quando a OS entrar na etapa Entrega.'}
          </span>
        </div>
      )}
    </ServiceEntrySection>
  );
};
