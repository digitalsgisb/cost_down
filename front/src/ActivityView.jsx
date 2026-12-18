import React, { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { ActivityImage } from './ActivityImage';
import { useCatalog } from './CatalogContext';
import { money } from './chartUtils';
import { months, monthlySavings } from './domain.js';
import { MonthlyPair } from './MonthlySavings';
import './ActivityView.css';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const date = value => value ? dateFormat.format(new Date(value + 'T00:00:00Z')) : 'Not set';

export function ActivityView({ row, status, close }) {
  const dialog = useRef(null);
  const { label } = useCatalog();
  const { plan, reported } = monthlySavings(row);

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="activity-view" aria-label="Activity details"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <header>
        <div>
          <span className="view-code">View activity · {row.id}</span>
          {status}
        </div>
        <button type="button" aria-label="Close activity details" onClick={close}><X size={20}/></button>
      </header>
      <div className="view-body" tabIndex={0}>
        <h2>{row.item}</h2>
        <dl className="view-details">
          <div><dt>Department</dt><dd>{label('departments', row.department)}</dd></div>
          <div><dt>PIC / Owner</dt><dd>{row.pic || 'Unassigned'}</dd></div>
          <div><dt>Area</dt><dd>{row.area || '—'}</dd></div>
          <div><dt>Category</dt><dd>{label('categories', row.category)}</dd></div>
          <div><dt>Start date</dt><dd>{date(row.start)}</dd></div>
          <div><dt>Target date</dt><dd>{date(row.target)}</dd></div>
        </dl>
        <h3>Savings{row.savingYear && ' · ' + row.savingYear}</h3>
        <dl className="view-totals">
          <div><dt>Planned amount</dt><dd>{money(plan)}</dd></div>
          <div><dt>Actual total</dt><dd>{money(reported)}</dd></div>
        </dl>
        {row.savingYear && <>
          <h3>Monthly savings (RM) · Planned | Actual</h3>
          <dl className="view-months">
            {months.map((month, index) => (
              <div key={month}><dt>{month}</dt><dd><MonthlyPair row={row} index={index}/></dd></div>
            ))}
          </dl>
        </>}
        {row.image && <ActivityImage value={row.image}/>}
        <h3>Issue / Next Action</h3>
        <p>{row.next || 'No follow-up recorded'}</p>
      </div>
    </dialog>
  );
}
