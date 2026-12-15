// Chart parts for the dashboard. One measure per chart and one axis. The two series colours
// were checked for colour vision separation and contrast against the panel surface.
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, Panel } from './ui.jsx';

export const SERIES = ['#2563eb', '#c2410c'];
const axis = { tick: { fill: '#334155', fontSize: 12 }, tickLine: false };
const month = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const monthLabel = (v) => (/^\d{4}-\d{2}$/.test(v) ? month.format(new Date(`${v}-01T00:00:00Z`)) : v);
export const dayLabel = (v) => day.format(new Date(`${v}T00:00:00Z`));
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

// series: [{ key, name }]. Names appear in the legend and tooltip when there is more than one.
export function ChartPanel({ title, description, data, series = [{ key: 'value', name: title }], type = 'bar', labelFormat = (v) => v, valueFormat = (v) => v, horizontal = false, domain, empty = 'Nothing to show yet' }) {
  const hasData = data?.some((row) => series.some((s) => row[s.key]));
  const height = horizontal ? Math.max(180, data.length * 30 + 40) : 230;
  const Chart = type === 'line' ? LineChart : BarChart;
  return (
    <Panel title={title} description={description}>
      {!hasData ? <EmptyState title={empty} /> : (
        <>
          <div className="px-2 pt-3" aria-hidden>
            <ResponsiveContainer width="100%" height={height}>
              <Chart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid stroke="#d8dee5" vertical={horizontal} horizontal={!horizontal} />
                {horizontal ? (
                  <>
                    <XAxis type="number" {...axis} axisLine={false} tickFormatter={(v) => compact.format(v)} allowDecimals={false} />
                    <YAxis type="category" dataKey="label" width={110} {...axis} axisLine={{ stroke: '#b9c2ce' }} />
                  </>
                ) : (
                  <>
                    <XAxis dataKey="label" {...axis} axisLine={{ stroke: '#b9c2ce' }} tickFormatter={labelFormat} minTickGap={8} />
                    <YAxis width={48} {...axis} axisLine={false} tickFormatter={(v) => compact.format(v)} domain={domain} allowDecimals={false} />
                  </>
                )}
                <Tooltip
                  cursor={type === 'line' ? { stroke: '#b9c2ce' } : { fill: '#f1f3f5' }}
                  labelFormatter={labelFormat}
                  formatter={(v, name) => [valueFormat(v), name]}
                  contentStyle={{ background: '#f8f9fa', border: '1px solid #b9c2ce', borderRadius: 3, fontSize: 13 }}
                  itemStyle={{ color: '#334155' }}
                />
                {series.length > 1 && <Legend iconType="square" wrapperStyle={{ fontSize: 13 }} formatter={(v) => <span style={{ color: '#334155' }}>{v}</span>} />}
                {series.map((s, i) =>
                  type === 'line' ? (
                    <Line key={s.key} dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2} dot={data.length < 16 && { r: 4, fill: SERIES[i], stroke: '#f8f9fa', strokeWidth: 2 }} isAnimationActive={false} />
                  ) : (
                    <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} maxBarSize={28} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false} />
                  ),
                )}
              </Chart>
            </ResponsiveContainer>
          </div>
          {/* The same numbers as a table, for screen readers and anyone who wants them exactly. */}
          <details className="border-line border-t px-4 py-2 text-sm">
            <summary className="cursor-pointer">Show figures</summary>
            <table className="mt-2 w-full border-collapse text-left">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-line border-b">
                  <th scope="col" className="py-1">Label</th>
                  {series.map((s) => <th key={s.key} scope="col" className="py-1 text-right">{s.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.label} className="border-line border-b last:border-0">
                    <th scope="row" className="py-1 font-normal">{labelFormat(row.label)}</th>
                    {series.map((s) => <td key={s.key} className="py-1 text-right tabular-nums">{valueFormat(row[s.key])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </Panel>
  );
}
