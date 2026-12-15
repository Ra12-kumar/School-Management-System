// A week as a table: periods down, days across. cell(day, row) draws one slot.
export const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function WeekGrid({ days, rows, cell }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="text-navy px-3 py-2 font-semibold">Period</th>
            {days.map((d) => <th key={d} scope="col" className="text-navy border-line border-l px-3 py-2 font-semibold">{DAY_NAMES[d]}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-line border-b last:border-0">
              <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                {row.name}
                <span className="block text-xs font-normal text-slate-500">{row.startTime} to {row.endTime}</span>
              </th>
              {row.isBreak
                ? <td colSpan={days.length} className="border-line bg-muted border-l px-3 py-2 text-slate-500">Break</td>
                : days.map((d) => <td key={d} className="border-line min-w-32 border-l px-2 py-1.5 align-top">{cell(d, row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
