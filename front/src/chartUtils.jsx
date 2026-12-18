import React from 'react';

const ringgit = new Intl.NumberFormat('en-MY', {
  style: 'currency', currency: 'MYR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

export const money = value => ringgit.format(value);

export function SavingsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { label, target, actual } = payload[0].payload;
  const reported = actual != null;
  return (
    <div className="chart-tooltip">
      <b>{label}</b>
      <dl>
        <dt>Target</dt><dd>{money(target)}</dd>
        <dt>Actual</dt><dd>{reported ? money(actual) : 'Not reported'}</dd>
        {reported && <><dt>Gap</dt><dd>{money(actual - target)}</dd></>}
        {reported && target > 0 && <><dt>Achievement</dt><dd>{(actual / target * 100).toFixed(1)}%</dd></>}
      </dl>
    </div>
  );
}
