import React, { useState } from 'react';
import { CalendarDays, Check } from 'lucide-react';
import { useCatalog } from './CatalogContext';
import { monthFields, months, plannedSavingForMonth, savingMonthActive } from './domain.js';
import { VarianceChart } from './VarianceChart';
import './DepartmentSavingsChart.css';

const allMonths = months.map((_, index) => index);
const monthAndYear = new Intl.DateTimeFormat('en-MY', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
function collectSavings(rows, departments, selectedMonths) {
  const byDepartment = new Map(departments.map(({ name, label }) => [
    name, { name, label, target: 0, actual: 0 },
  ]));

  for (const row of rows) {
    const totals = byDepartment.get(row.department);
    if (!totals || !row.savingYear) continue;

    for (const month of selectedMonths) {
      totals.target += plannedSavingForMonth(row, month);
      if (savingMonthActive(row, month)) {
        totals.actual += Number(row[monthFields[month]]) || 0;
      }
    }
  }

  const entries = [...byDepartment.values()];
  if (!entries.length || !selectedMonths.length) return [];

  // Add the combined bar only after filtering, without changing the department catalog.
  const combined = entries.reduce((total, entry) => {
    total.target += entry.target;
    total.actual += entry.actual;
    return total;
  }, { name: '', label: 'All Departments', target: 0, actual: 0 });

  return [combined, ...entries].map(entry => ({
    ...entry,
    target: Math.round(entry.target * 100) / 100,
    actual: Math.round(entry.actual * 100) / 100,
  }));
}

function periodLabel(reportingDate, yearly, selectedMonths) {
  if (!yearly) return monthAndYear.format(new Date(reportingDate + 'T00:00:00Z'));

  const year = reportingDate.slice(0, 4);
  if (selectedMonths.length === months.length) return 'January–December ' + year;
  if (selectedMonths.length === 0) return year;
  if (selectedMonths.length <= 3) {
    return selectedMonths.map(index => months[index]).join(', ') + ' · ' + year;
  }
  return selectedMonths.length + ' months · ' + year;
}

export function DepartmentSavingsChart({ rows, reportingDate }) {
  const { departments } = useCatalog();
  const [yearly, setYearly] = useState(false);
  const [selectedMonths, setSelectedMonths] = useState(allMonths);
  const currentMonth = Number(reportingDate.slice(5, 7)) - 1;
  const includedMonths = yearly ? selectedMonths : [currentMonth];
  const data = collectSavings(rows, departments, includedMonths);
  const hasChart = includedMonths.length > 0 && data.length > 0;
  const hasAnnualOnlySavings = rows.some(row => !row.savingYear && (row.plan || row.reported));

  function toggleMonth(month) {
    setSelectedMonths(previous => previous.includes(month)
      ? previous.filter(index => index !== month)
      : allMonths.filter(index => index === month || previous.includes(index)));
  }

  return (
    <section className="panel chart-panel department-savings" aria-labelledby="department-savings-title">
      <div className="panel-header chart-header">
        <div>
          <h2 id="department-savings-title">Savings by Department</h2>
          <p aria-live="polite">Actual vs plan (RM), {periodLabel(reportingDate, yearly, selectedMonths)}</p>
        </div>
        <div className="savings-view-toggle" role="group" aria-label="Savings period">
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly</button>
        </div>
      </div>

      {yearly && (
        <fieldset className="savings-month-filter">
          <legend>Months to include</legend>
          <div className="month-toolbar">
            <div className="month-label">
              <CalendarDays size={16} aria-hidden="true" />
              Months
              <span aria-live="polite" aria-atomic="true">{selectedMonths.length} of {months.length}</span>
            </div>
            <div className="month-actions">
              <button type="button" onClick={() => setSelectedMonths(allMonths)}
                disabled={selectedMonths.length === months.length}>Select all</button>
              <button type="button" onClick={() => setSelectedMonths([])}
                disabled={!selectedMonths.length}>Clear</button>
            </div>
          </div>
          <div className="month-grid">
            {months.map((month, index) => (
              <button key={month} type="button" className="savings-month" aria-pressed={selectedMonths.includes(index)}
                onClick={() => toggleMonth(index)}>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                {month}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {includedMonths.length === 0 ? (
        <p className="empty muted">Select at least one month to show savings.</p>
      ) : data.length === 0 ? (
        <p className="empty muted">No departments to display.</p>
      ) : (
        <div className="chart-body">
          <VarianceChart data={data} />
        </div>
      )}

      {hasChart && (
        <p className="savings-legend">Actual = actual savings · Planned = planned savings ·
          ΔPerformance = actual minus plan. Red is short of plan, green is above plan.</p>
      )}

      {hasChart && hasAnnualOnlySavings && (
        <p className="savings-note muted">This chart uses activities with a reporting year and monthly breakdown.</p>
      )}
    </section>
  );
}
