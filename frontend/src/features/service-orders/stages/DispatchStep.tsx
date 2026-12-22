import { useState } from 'react';
import { CalendarDays, ShieldCheck, UserRound } from 'lucide-react';

import { ServiceEntrySection } from './common';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const ptBrMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const ptBrMonthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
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
        segmentStart,
        segmentEnd,
        duration: segmentEnd - segmentStart,
        start: clampPercent(((segmentStart - start.getTime()) / (end.getTime() - start.getTime())) * 100),
        end: clampPercent(((segmentEnd - start.getTime()) / (end.getTime() - start.getTime())) * 100),
      });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return months;
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const getWarrantyCalendarMonths = (start, end, now) => {
  const months = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const lastMonth = new Date(end.getFullYear(), end.getMonth(), 1);
  const coverageStart = startOfDay(start);
  const coverageEnd = startOfDay(end);
  const today = startOfDay(now);

  while (cursor <= lastMonth) {
    const first = new Date(cursor);
    const offset = first.getDay();
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - offset);
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((offset + daysInMonth) / 7);
    const days = Array.from({ length: weeks * 7 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      const covered = date >= coverageStart && date <= coverageEnd;
      const elapsed = covered && date < today;
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      return {
        key,
        day: date.getDate(),
        inMonth: date.getMonth() === first.getMonth(),
        covered,
        elapsed,
        isStart: date.getTime() === coverageStart.getTime(),
        isEnd: date.getTime() === coverageEnd.getTime(),
        isToday: date.getTime() === today.getTime(),
        weekday: date.getDay(),
      };
    });
    months.push({
      key: `${first.getFullYear()}-${first.getMonth()}`,
      title: ptBrMonthYear.format(first).replace(/^./, (letter) => letter.toLocaleUpperCase('pt-BR')),
      weeks: Array.from({ length: weeks }, (_, index) => days.slice(index * 7, index * 7 + 7)),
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

export const ServiceOrderDispatchStep = ({
  deliveredAt,
  deliveredByName,
  warrantyDays,
  warrantyOptions = [],
  serviceOrderId,
  canConfirmDelivery,
  saving,
  onConfirmDelivery,
  onCreateWarranty,
}) => {
  const [customerReport, setCustomerReport] = useState('');
  const [creatingWarranty, setCreatingWarranty] = useState(false);
  const [chosenWarrantyDays, setChosenWarrantyDays] = useState(null);
  const deliveryDate = deliveredAt ? new Date(deliveredAt) : null;
  const validDeliveryDate = deliveryDate && Number.isFinite(deliveryDate.getTime()) && warrantyDays > 0;
  const warrantyEnd = validDeliveryDate ? new Date(deliveryDate.getTime() + warrantyDays * DAY_IN_MS) : null;
  const now = new Date();
  const warrantyActive = validDeliveryDate && now < warrantyEnd;
  const daysRemaining = warrantyActive ? Math.ceil((warrantyEnd - now) / DAY_IN_MS) : 0;
  const elapsedDays = warrantyDays - daysRemaining;
  const status = getWarrantyStatus(daysRemaining);
  const progress = validDeliveryDate
    ? clampPercent(((now.getTime() - deliveryDate.getTime()) / (warrantyEnd.getTime() - deliveryDate.getTime())) * 100)
    : 0;
  const months = validDeliveryDate ? getWarrantyMonths(deliveryDate, warrantyEnd) : [];
  const calendarMonths = validDeliveryDate ? getWarrantyCalendarMonths(deliveryDate, warrantyEnd, now) : [];
  // Daily marks only fit the 90-day bar; longer periods keep the weekly ones.
  const ticks = Array.from({ length: warrantyDays + 1 }, (_, day) => ({
    day,
    major: day % 7 === 0 || day === warrantyDays,
    position: (day / warrantyDays) * 100,
  })).filter((tick) => tick.major || warrantyDays <= 90);
  const todayPosition = clampPercent(progress);
  const warrantyActionDisabled = !customerReport.trim() || !warrantyActive || !serviceOrderId || !onCreateWarranty || creatingWarranty;

  const handleWarrantyAction = async () => {
    if (warrantyActionDisabled || !onCreateWarranty) return;
    setCreatingWarranty(true);
    try {
      if (await onCreateWarranty(customerReport.trim())) setCustomerReport('');
    } finally {
      setCreatingWarranty(false);
    }
  };

  if (!deliveredAt)
    return (
      <ServiceEntrySection title="Entrega" description="Escolha o prazo de garantia. Ele começa a contar quando a OS for marcada como entregue.">
        {canConfirmDelivery ? (
          <div className="md:col-span-3 service-entry-warranty-card is-active">
            <div className="service-entry-warranty-options" role="group" aria-label="Prazo de garantia">
              {warrantyOptions.map(({ days, label }) => (
                <button
                  key={days}
                  type="button"
                  className="service-entry-warranty-action"
                  aria-pressed={chosenWarrantyDays === days}
                  disabled={saving}
                  onClick={() => setChosenWarrantyDays(days)}
                >
                  <ShieldCheck size={22} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="service-entry-warranty-action"
              disabled={saving || !serviceOrderId || !chosenWarrantyDays}
              onClick={() => onConfirmDelivery(chosenWarrantyDays)}
            >
              <span className="service-entry-warranty-action-image" aria-hidden="true">
                <img src="/assets/entrega-finalizada.png" alt="" />
              </span>
              <span>{saving ? 'Registrando entrega…' : 'Marcar como entregue'}</span>
            </button>
          </div>
        ) : (
          <div className="md:col-span-3 service-entry-warranty-empty">
            <CalendarDays size={20} />
            <span>Esta OS ainda não foi marcada como entregue.</span>
          </div>
        )}
      </ServiceEntrySection>
    );

  return (
    <ServiceEntrySection title="Garantia" description={`Acompanhe os ${warrantyDays} dias de garantia a partir da entrega ao cliente.`}>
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
              <small>De {warrantyDays} dias de garantia</small>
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
            <div className="service-entry-warranty-track">
              <div className="service-entry-warranty-month-segments" aria-hidden="true">
                {months.map((month) => {
                  const elapsedWithinMonth = clampPercent(
                    ((Math.min(now.getTime(), month.segmentEnd) - month.segmentStart) / (month.duration || 1)) * 100,
                  );
                  return (
                    <span className="service-entry-warranty-month-segment" key={month.key} style={{ flexGrow: month.duration }}>
                      <i style={{ width: `${warrantyActive ? elapsedWithinMonth : 100}%` }} />
                      <b>{month.label}</b>
                    </span>
                  );
                })}
              </div>
              <div className="service-entry-warranty-ticks" aria-hidden="true">
                {ticks.map((tick) => (
                  <i key={tick.day} className={tick.major ? 'is-major' : ''} style={{ left: `${tick.position}%` }} />
                ))}
              </div>
              <div className="service-entry-warranty-today" style={{ left: `${todayPosition}%` }} />
              <span className="service-entry-warranty-today-label" style={{ left: `clamp(18px, ${todayPosition}%, calc(100% - 18px))` }}>
                Hoje
              </span>
            </div>
            <div className="service-entry-warranty-endpoints">
              <span title={ptBrDateTime.format(deliveryDate)}>{formatWarrantyDate(deliveryDate)}</span>
              <span title={ptBrDateTime.format(warrantyEnd)}>{formatWarrantyDate(warrantyEnd)}</span>
            </div>
          </div>

          <div className="service-entry-warranty-calendars" aria-label="Calendários do período de garantia">
            {calendarMonths.map((month) => (
              <section className="service-entry-warranty-calendar" key={month.key}>
                <h3>{month.title}</h3>
                <div className="service-entry-warranty-calendar-grid">
                  {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => (
                    <span className="is-weekday" key={`${day}-${index}`}>
                      {day}
                    </span>
                  ))}
                  {month.weeks.flat().map((day) => (
                    <span
                      key={day.key}
                      className={[
                        'service-entry-warranty-calendar-day',
                        !day.inMonth && 'is-outside',
                        day.covered && (day.elapsed ? 'is-elapsed' : 'is-remaining'),
                        day.isStart && 'is-start',
                        day.isEnd && 'is-end',
                        day.isToday && 'is-today',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {day.day}
                    </span>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="service-entry-warranty-legend">
            <span>
              <i className="is-elapsed" />
              Período decorrido
            </span>
            <span>
              <i className="is-remaining" />
              Dias restantes
            </span>
            <span>
              <i className="is-today" />
              Hoje
            </span>
            <span>
              <i className="is-endpoint" />
              Início e vencimento
            </span>
          </div>

          <div className="service-entry-warranty-action-wrap">
            <div className="service-entry-warranty-report-card">
              <label className="service-entry-warranty-report-title" htmlFor="warranty-customer-report">
                Relato do cliente <span aria-hidden="true">*</span>
              </label>
              <p className="service-entry-warranty-report-description">Informe o motivo do acionamento da garantia.</p>
              <textarea
                id="warranty-customer-report"
                className="rkm-input zenit-field service-entry-checklist-notes-input service-entry-warranty-report-input"
                value={customerReport}
                onChange={(event) => setCustomerReport(event.target.value)}
                disabled={creatingWarranty}
                placeholder="Descreva o problema apresentado pelo equipamento conforme relatado pelo cliente..."
                aria-required="true"
              />
            </div>
            <button className="service-entry-warranty-action" type="button" disabled={warrantyActionDisabled} onClick={handleWarrantyAction}>
              <span className="service-entry-warranty-action-image" aria-hidden="true">
                <img src="/assets/garantia.png" alt="" />
              </span>
              <span>{creatingWarranty ? 'Criando OS de garantia…' : 'Acionar garantia'}</span>
            </button>
          </div>

          <footer className="service-entry-warranty-footer">
            <span>
              <UserRound size={15} />
              Registrada por {deliveredByName || 'Usuário'}
            </span>
            <span>
              {elapsedDays} de {warrantyDays} dias decorridos
            </span>
          </footer>
        </div>
      ) : (
        <div className="md:col-span-3 service-entry-warranty-empty">
          <CalendarDays size={20} />
          <span>Não foi possível exibir a garantia porque a data de entrega ou o prazo é inválido.</span>
        </div>
      )}
    </ServiceEntrySection>
  );
};
