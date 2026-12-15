import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, PageHeader, Panel, SkeletonLines } from '../../components/ui.jsx';
import { WeekGrid } from '../../components/WeekGrid.jsx';
import { api } from '../../services/api.js';

function Week({ entries }) {
  const days = [...new Set(entries.map((e) => e.day))].sort();
  const rows = [...new Map(entries.map((e) => [e.periodId, { key: e.periodId, name: e.periodName, startTime: e.startTime, endTime: e.endTime }])).values()]
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  return (
    <WeekGrid days={days} rows={rows} cell={(day, row) => {
      const lesson = entries.find((e) => e.day === day && e.periodId === row.key);
      return lesson && (
        <>
          <strong className="text-navy">{lesson.subjectName}</strong>
          <span className="block text-xs">{[lesson.sectionName ?? lesson.teacherName, lesson.roomName].filter(Boolean).join(', ')}</span>
        </>
      );
    }} />
  );
}

export function MyTimetable() {
  const query = useQuery({ queryKey: ['timetable', 'mine'], queryFn: () => api.get('/timetables/mine') });
  return (
    <>
      <PageHeader title="Timetable" description="The published week" />
      {query.isLoading && <SkeletonLines lines={8} />}
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {query.data && !query.data.items.length && <Panel><EmptyState title="No timetable has been published yet" /></Panel>}
      <div className="flex flex-col gap-4">
        {query.data?.items.map((t) => <Panel key={t.title} title={t.title}><Week entries={t.entries} /></Panel>)}
      </div>
    </>
  );
}
