import React, { useEffect, useRef, useState } from 'react';
import { SavingsTooltip, money } from './chartUtils';

// Variance chart: percentage pins on top, actual columns with the gap to plan below.
const GUTTER = 108;         // room for the row labels on the left
const MIN_SLOT = 82;        // narrower than this and the chart scrolls sideways
const HEIGHT = 440;
const PIN_ZERO = 78;        // baseline of the percentage pins
const PIN_REACH = 48;       // longest pin
const BAR_TOP = 188;        // top of the tallest column
const BAR_BASE = 392;

const short = new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 });
const signed = (value, text) => (value > 0 ? '+' : value < 0 ? '−' : '') + text;
const tone = value => value > 0 ? 'good' : value < 0 ? 'bad' : 'even';

// Splits a department name over two lines that fit under its column.
function nameLines(name, limit) {
  const lines = [''];
  for (const word of name.split(' ')) {
    const last = lines[lines.length - 1];
    if (!last) lines[lines.length - 1] = word;
    else if ((last + ' ' + word).length <= limit) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  const cut = text => text.length > limit ? text.slice(0, limit - 1) + '…' : text;
  return lines.length > 2 ? [cut(lines[0]), cut(lines.slice(1).join(' '))] : lines.map(cut);
}

export function VarianceChart({ data }) {
  const frame = useRef(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const slot = Math.max(MIN_SLOT, Math.min(130, (frameWidth - GUTTER) / data.length));
  const width = GUTTER + slot * data.length;
  const barWidth = Math.min(56, slot * 0.68);

  const items = data.map(entry => {
    const gap = Math.round((entry.actual - entry.target) * 100) / 100;
    return { ...entry, gap, percent: entry.target ? gap / entry.target * 100 : null };
  });
  const tallest = Math.max(1, ...items.map(d => Math.max(d.actual, d.target)));
  const widest = Math.max(10, ...items.map(d => Math.abs(d.percent || 0)));
  const barHeight = value => value / tallest * (BAR_BASE - BAR_TOP);
  const hovered = active != null ? items[active] : null;

  return (
    <div className="variance" onMouseLeave={() => setActive(null)}>
      <div className="variance-scroll" ref={frame} onScroll={() => setActive(null)}>
        <svg width={width} height={HEIGHT} role="group" aria-label="Actual savings and variance to plan by department">
          <text className="variance-row" x="0" y={PIN_ZERO + 4}>ΔPerformance%</text>
          <text className="variance-row" x="0" y={BAR_TOP + 26}>ΔPerformance</text>
          <text className="variance-row" x="0" y={BAR_BASE - 24}>Actual</text>
          <line className="variance-axis" x1={GUTTER} x2={width} y1={PIN_ZERO - 2} y2={PIN_ZERO - 2} />
          <line className="variance-axis" x1={GUTTER} x2={width} y1={PIN_ZERO + 2} y2={PIN_ZERO + 2} />
          <line className="variance-axis" x1={GUTTER} x2={width} y1={BAR_BASE} y2={BAR_BASE} />

          {items.map((d, index) => {
            const left = GUTTER + slot * index;
            const centre = left + slot / 2;
            const x = centre - barWidth / 2;
            // The dark column stops at whichever is smaller; the coloured block is the gap.
            const solid = barHeight(Math.min(d.actual, d.target));
            const total = barHeight(Math.max(d.actual, d.target));
            const pin = d.percent == null ? 0 : d.percent / widest * PIN_REACH;
            const hasData = d.actual > 0 || d.target > 0;
            const labelInside = solid >= 24;
            const actualText = short.format(d.actual);
            // A combined bar can make individual bars too short for the amount.
            const chipY = labelInside ? BAR_BASE - solid / 2 : BAR_BASE - total - 12;
            return (
              <g key={d.name} className="variance-item" tabIndex="0" role="img"
                aria-label={`${d.label}: actual ${money(d.actual)}, plan ${money(d.target)}, variance ${money(d.gap)}`
                  + (d.percent == null ? '' : `, ${d.percent.toFixed(1)} percent`)}
                onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)}>
                <rect className="variance-hit" x={left} y="0" width={slot} height={HEIGHT} />

                {d.percent != null && (
                  <>
                    <line className={'variance-stem ' + tone(d.gap)} x1={centre} x2={centre}
                      y1={PIN_ZERO} y2={PIN_ZERO - pin} />
                    <circle className="variance-dot" cx={centre} cy={PIN_ZERO - pin} r="5" />
                    <text className="variance-percent" x={centre}
                      y={pin >= 0 ? PIN_ZERO - pin - 11 : PIN_ZERO - pin + 19}>
                      {signed(d.percent, Math.abs(d.percent).toFixed(1) + '%')}
                    </text>
                  </>
                )}

                <rect className="variance-actual" x={x} y={BAR_BASE - solid} width={barWidth} height={solid} />
                <rect className={'variance-gap ' + tone(d.gap)} x={d.gap > 0 ? centre - barWidth * 0.36 : x}
                  y={BAR_BASE - total} width={d.gap > 0 ? barWidth * 0.86 : barWidth} height={total - solid} />

                {hasData && (
                  <>
                    <text className="variance-value" x={centre} y={labelInside ? BAR_BASE - total - 7 : chipY - 15}>
                      {signed(d.gap, short.format(Math.abs(d.gap)))}
                    </text>
                    <rect className="variance-chip" x={centre - (actualText.length * 7 + 8) / 2}
                      y={chipY - 10} width={actualText.length * 7 + 8} height="20" rx="4" />
                    <text className="variance-chip-text" x={centre} y={chipY + 4}>{actualText}</text>
                  </>
                )}

                <text className="variance-name" x={centre} y={BAR_BASE + 17}>
                  {nameLines(d.label, Math.max(8, Math.floor(slot / 6.5))).map((line, i) => (
                    <tspan key={i} x={centre} dy={i ? 14 : 0}>{line}</tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hovered && (
        <div className="variance-tooltip" style={{
          left: Math.max(0, Math.min(frameWidth - 190,
            GUTTER + slot * (active + 0.5) - (frame.current?.scrollLeft || 0) - 95)),
        }}>
          <SavingsTooltip active payload={[{ payload: hovered }]} />
        </div>
      )}
    </div>
  );
}
