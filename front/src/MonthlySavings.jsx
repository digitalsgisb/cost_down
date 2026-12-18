import React from 'react';
import { hasAmount, months, monthFields, plannedFields, monthlySavings, savingMonthActive } from './domain.js';
import { money } from './chartUtils';
import './MonthlySavings.css';

const amount = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 });

export function MonthlyPair({ row, index }) {
  if (!savingMonthActive(row, index)) return <span className="month-empty">—</span>;
  return <SavingsPair plan={row[plannedFields[index]]} actual={row[monthFields[index]]}/>;
}

export function SavingsPair({ plan, actual, format = amount.format }) {
  if (!hasAmount(plan) && !hasAmount(actual)) return <span className="month-empty">—</span>;
  const comparable = hasAmount(plan) && hasAmount(actual);
  const result = comparable ? (actual >= plan ? 'met' : 'short') : '';
  const plannedText = hasAmount(plan) ? format(plan) : '—';
  const actualText = hasAmount(actual) ? format(actual) : '—';
  const label = 'Planned ' + plannedText + ' | Actual ' + actualText;
  return (
    <span className="month-pair" title={label} role="group" aria-label={label}>
      <span>{plannedText}</span>
      <span className="month-divider" aria-hidden="true"> | </span>
      <span className={result}>{actualText}</span>
    </span>
  );
}

export function SavingsInputs({ form, disabled, set }) {
  const totals = monthlySavings(form);
  return (
    <section className="savings-entry" aria-label="Monthly savings in RM">
      <div className="savings-head">
        <div className="savings-totals" aria-live="polite">
          <div>Planned amount<output>{money(totals.plan)}</output></div>
          <div>Actual total<output>{money(totals.reported)}</output></div>
        </div>
        <div className="savings-line savings-labels">
          <span>Month</span><span>Planned savings (RM)</span><span>Actual savings (RM)</span>
        </div>
      </div>
      {months.map((month, index) => {
        const active = savingMonthActive(form, index);
        return (
          <div className="savings-line" key={month} data-active={active}>
            <span>{month}</span>
            {[plannedFields[index], monthFields[index]].map((key, side) => (
              <input key={key} type="number" min="0" step="0.01" inputMode="decimal"
                aria-label={month + (side ? ' Actual Savings (RM)' : ' Planned Savings (RM)')}
                disabled={!active || disabled} value={active ? form[key] ?? '' : ''}
                onChange={event => set(key, event.target.value === '' ? '' : event.target.valueAsNumber)} />
            ))}
          </div>
        );
      })}
    </section>
  );
}
