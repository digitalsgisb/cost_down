import React from 'react';
import { monthlySavings, statuses } from './domain.js';
import { money } from './chartUtils';
import './DepartmentSummary.css';

const statusColors = {
  Completed: '#128669',
  'In Progress': '#3565cb',
  'Not Yet Started': '#929daf',
};

function Ring({ segments, value, caption, description }) {
  const total = segments.reduce((sum, part) => sum + part.amount, 0);
  let offset = 0;
  return (
    <div className="summary-ring" role="img" aria-label={description}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="49" stroke="#eef1f6" />
        {segments.filter(part => part.amount > 0).map(part => {
          const start = offset;
          const share = 100 * part.amount / total;
          offset += share;
          return (
            <circle key={part.label} cx="60" cy="60" r="49" pathLength="100"
              stroke={part.color} strokeDasharray={share + ' 100'} strokeDashoffset={-start}
              transform="rotate(-90 60 60)">
              <title>{part.label} · {part.display}</title>
            </circle>
          );
        })}
      </svg>
      <div aria-hidden="true">
        <strong className={value.length > 6 ? 'compact-value' : undefined}>{value}</strong>
        <span>{caption}</span>
      </div>
    </div>
  );
}

function Breakdown({ entries }) {
  return (
    <dl className="summary-breakdown">
      {entries.map(({ label, display, color }) => (
        <div key={label}>
          <dt><i aria-hidden="true" style={{ backgroundColor: color || 'transparent' }} />{label}</dt>
          <dd>{display}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DepartmentSummary({ rows, name, year }) {
  // Work in cents so equal monetary totals cannot produce a rounding sliver.
  let actual = 0, plan = 0;
  const counts = Object.fromEntries(statuses.map(status => [status, 0]));
  for (const row of rows) {
    const savings = monthlySavings(row);
    actual += Math.round(savings.reported * 100);
    plan += Math.round(savings.plan * 100);
    counts[row.status]++;
  }

  const gap = actual - plan;
  const achievement = plan ? (100 * actual / plan).toFixed(1) + '%' : '—';
  const savings = [
    { label: 'Actual savings', display: money(actual / 100), amount: actual, color: gap <= 0 || !plan ? '#3565cb' : null },
    { label: 'Planned savings', display: money(plan / 100), amount: plan, color: gap > 0 && plan ? '#3565cb' : null },
    { label: !plan ? 'No target set' : gap > 0 ? 'Above plan' : gap < 0 ? 'Remaining' : 'On plan',
      display: plan ? money(Math.abs(gap) / 100) : '—', amount: Math.abs(gap),
      color: !plan || !gap ? null : gap > 0 ? '#128669' : '#e9a12f' },
  ];
  // Actual and plan overlap. Show the smaller amount plus the difference.
  const slices = !plan ? [savings[0]] : [savings[gap > 0 ? 1 : 0], savings[2]];
  const initiatives = statuses.map(label => ({
    label, amount: counts[label], display: counts[label], color: statusColors[label],
  }));
  const scope = name + ' · ' + year;

  return (
    <div id="department-summary" className="department-summary">
      <section className="panel" aria-labelledby="savings-summary-title">
        <header><h2 id="savings-summary-title">Actual vs Planned Savings</h2><span>{scope}</span></header>
        <div className="summary-content">
          <Ring segments={slices} value={achievement} caption={plan ? 'of plan' : 'No plan'}
            description={scope + '. ' + (plan ? achievement + ' of plan' : 'No savings plan') +
              '. Actual ' + savings[0].display + ', planned ' + savings[1].display} />
          <Breakdown entries={savings} />
        </div>
      </section>
      <section className="panel" aria-labelledby="initiative-summary-title">
        <header><h2 id="initiative-summary-title">Initiatives by Status</h2><span>{scope}</span></header>
        <div className="summary-content">
          <Ring segments={initiatives} value={String(rows.length)} caption={rows.length === 1 ? 'initiative' : 'initiatives'}
            description={scope + '. ' + rows.length + ' initiatives. ' +
              initiatives.map(part => part.label + ' ' + part.amount).join(', ')} />
          <Breakdown entries={initiatives} />
        </div>
      </section>
    </div>
  );
}
