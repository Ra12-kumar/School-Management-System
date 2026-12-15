import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { Badge, Button, EmptyState, ErrorState, PageHeader, Panel, SkeletonLines, Table } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useOptions } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate, labelOf, todayIso } from '../../utils/format.js';

const TYPES = ['ANNUAL_FUNCTION', 'SPORTS', 'PTM', 'TRIP', 'HOLIDAY', 'EXAM', 'ADMISSION', 'FEE_DEADLINE', 'CULTURAL', 'OTHER'];
const AUDIENCES = [['ALL', 'Everyone'], ['STAFF', 'Staff'], ['PARENTS', 'Parents'], ['STUDENTS', 'Students'], ['SECTION', 'One section']];
const monthTitle = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const iso = (date) => date.toISOString().slice(0, 10);

function Month() {
  const [start, setStart] = useState(() => new Date(`${todayIso().slice(0, 7)}-01T00:00:00Z`));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  const shift = (by) => setStart(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + by, 1)));
  const query = useQuery({
    queryKey: ['calendar', iso(start)],
    queryFn: () => api.get('/events/calendar', { from: iso(start), to: iso(end) }),
    placeholderData: keepPreviousData,
  });
  // Weeks start on Monday.
  const lead = (start.getUTCDay() + 6) % 7;
  const days = Array.from({ length: end.getUTCDate() }, (_, i) => iso(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), i + 1))));
  const on = (day) => (query.data?.items ?? []).filter((e) => e.startsOn <= day && e.endsOn >= day);

  return (
    <Panel
      title={monthTitle.format(start)}
      actions={(
        <div className="flex gap-2">
          <Button variant="secondary" aria-label="Previous month" onClick={() => shift(-1)}><CaretLeft size={16} /></Button>
          <Button variant="secondary" aria-label="Next month" onClick={() => shift(1)}><CaretRight size={16} /></Button>
        </div>
      )}
    >
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <>
          <ol className="m-0 grid list-none grid-cols-1 p-0 md:grid-cols-7">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <li key={d} aria-hidden className="border-line text-navy hidden border-b px-2 py-1.5 text-xs font-semibold md:block">{d}</li>
            ))}
            {Array.from({ length: lead }, (_, i) => <li key={`blank-${i}`} aria-hidden className="border-line hidden border-b md:block" />)}
            {days.map((day) => {
              const entries = on(day);
              return (
                // On a phone the grid becomes a list of the days that have something.
                <li key={day} className={`border-line border-b px-2 py-1.5 md:block md:min-h-24 ${entries.length ? 'block' : 'hidden'}`}>
                  <span className={`text-xs ${day === todayIso() ? 'bg-navy text-surface rounded-tag px-1 font-semibold' : 'text-slate-500'}`}>
                    <span className="md:hidden">{formatDate(day)}</span>
                    <span className="hidden md:inline">{Number(day.slice(8))}</span>
                  </span>
                  {entries.map((e) => (
                    <p key={`${e.source}-${e.id}`} className={`border-line rounded-tag m-0 mt-1 border px-1 text-xs ${e.type === 'HOLIDAY' ? 'bg-muted font-semibold' : ''}`}>
                      {e.startTime ? `${e.startTime} ` : ''}{e.title}{e.published === false ? ' (draft)' : ''}
                    </p>
                  ))}
                </li>
              );
            })}
          </ol>
          {query.data && !query.data.items.length && <p className="m-0 px-4 py-3 text-sm text-slate-500">Nothing is scheduled this month.</p>}
        </>
      )}
    </Panel>
  );
}

// The whole year at a glance, month by month. Days with nothing on them are left out.
function Year() {
  const [year, setYear] = useState(() => Number(todayIso().slice(0, 4)));
  const query = useQuery({
    queryKey: ['calendar', 'year', year],
    queryFn: () => api.get('/events/calendar', { from: `${year}-01-01`, to: `${year}-12-31` }),
    placeholderData: keepPreviousData,
  });
  const months = Array.from({ length: 12 }, (_, i) => {
    const first = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    const items = (query.data?.items ?? []).filter((e) => e.startsOn.slice(0, 7) <= first.slice(0, 7) && e.endsOn.slice(0, 7) >= first.slice(0, 7));
    return { first, title: monthTitle.format(new Date(`${first}T00:00:00Z`)), items };
  });
  return (
    <Panel
      title={String(year)}
      actions={(
        <div className="flex gap-2">
          <Button variant="secondary" aria-label="Previous year" onClick={() => setYear(year - 1)}><CaretLeft size={16} /></Button>
          <Button variant="secondary" aria-label="Next year" onClick={() => setYear(year + 1)}><CaretRight size={16} /></Button>
        </div>
      )}
    >
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : query.isLoading ? <SkeletonLines lines={8} /> : (
        months.map((m) => (
          <section key={m.first} aria-label={m.title} className="border-line grid gap-2 border-b px-4 py-3 last:border-0 sm:grid-cols-[11rem_1fr]">
            <h3 className="m-0 text-sm font-semibold">{m.title}</h3>
            {m.items.length ? (
              <ul className="m-0 list-none p-0 text-sm">
                {m.items.map((e) => (
                  <li key={`${e.source}-${e.id}`} className="flex gap-3 py-0.5">
                    <span className="w-36 shrink-0 text-slate-500">{formatDate(e.startsOn)}{e.endsOn !== e.startsOn && ` to ${Number(e.endsOn.slice(8))}`}</span>
                    <span className={e.type === 'HOLIDAY' ? 'font-semibold' : ''}>{e.title}{e.published === false ? ' (draft)' : ''}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="m-0 text-sm text-slate-500">Nothing scheduled</p>}
          </section>
        ))
      )}
    </Panel>
  );
}

function EventList() {
  const { can } = useAuth();
  const manage = can('events.manage');
  const toast = useToast();
  const refresh = useRefresh();
  const [editing, setEditing] = useState(null);
  const query = useQuery({ queryKey: ['events'], queryFn: () => api.get('/events', { from: `${Number(todayIso().slice(0, 4)) - 1}-01-01` }) });
  const sections = useOptions('/academics/sections', (s) => `${s.schoolClass.name} ${s.name}`, { enabled: manage });
  const act = async (run, message) => {
    try {
      const result = await run();
      toast(message(result));
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const row = editing === 'new' ? null : editing;

  return (
    <Panel title="Events and holidays" actions={manage && <Button onClick={() => setEditing('new')}>Add event</Button>}>
      {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
        <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No events yet" />}
          columns={[
            { header: 'Date', cell: (e) => <>{formatDate(e.startsOn)}{e.endsOn !== e.startsOn && ` to ${formatDate(e.endsOn)}`}{e.startTime && `, ${e.startTime}`}</> },
            { header: 'Event', cell: (e) => <><strong>{e.title}</strong>{e.description && <div className="max-w-md">{e.description}</div>}</> },
            { header: 'Kind', cell: (e) => labelOf(e.type) },
            ...(manage ? [
              { header: 'For', cell: (e) => AUDIENCES.find(([v]) => v === e.audience)?.[1] },
              { header: 'State', cell: (e) => <Badge tone={e.published ? 'success' : 'neutral'}>{e.published ? 'Published' : 'Draft'}</Badge> },
              {
                header: 'Actions',
                cell: (e) => (
                  <div className="flex flex-wrap gap-3">
                    <Button variant="quiet" className="px-0" onClick={() => setEditing(e)}>Edit</Button>
                    {e.published && <Button variant="quiet" className="px-0" onClick={() => act(() => api.post(`/events/${e.id}/remind`), (r) => `Reminders created: ${r.queued}`)}>Remind</Button>}
                    <Button variant="quiet" className="text-danger px-0" onClick={() => act(() => api.delete(`/events/${e.id}`), () => 'Event deleted')}>Delete</Button>
                  </div>
                ),
              },
            ] : []),
          ]} />
      )}
      <FormDialog open={Boolean(editing)} onClose={() => setEditing(null)} title={row ? 'Edit event' : 'Add event'}
        row={row && { ...row, remindDays: row.remindDays ?? '' }}
        fields={[
          { name: 'title', label: 'Title', required: true },
          { name: 'type', label: 'Kind', type: 'select', required: true, options: TYPES.map((value) => ({ value, label: labelOf(value) })) },
          { name: 'startsOn', label: 'Starts', type: 'date', required: true },
          { name: 'endsOn', label: 'Ends', type: 'date' },
          { name: 'startTime', label: 'Time', type: 'time' },
          { name: 'description', label: 'Details', type: 'textarea' },
          { name: 'audience', label: 'Who is it for', type: 'select', required: true, defaultValue: 'ALL', options: AUDIENCES.map(([value, label]) => ({ value, label })) },
          { name: 'sectionId', label: 'Section', type: 'select', options: sections.options, hint: 'Needed only for one section' },
          { name: 'remindDays', label: 'Remind this many days before', type: 'number', hint: 'Sent automatically by the daily job' },
          { name: 'published', label: 'Publish so that people can see it', type: 'checkbox' },
        ]}
        onSubmit={async (values) => {
          const { endsOn, remindDays, published, ...rest } = values;
          const body = { ...filled(rest), published, ...(endsOn && { endsOn }), remindDays: remindDays === '' ? null : Number(remindDays) };
          if (row) await api.patch(`/events/${row.id}`, { ...body, description: rest.description || null, startTime: rest.startTime || null });
          else await api.post('/events', body);
          setEditing(null);
          toast('Event saved');
          refresh();
        }} />
    </Panel>
  );
}

export function Calendar() {
  return (
    <>
      <PageHeader title="Calendar" description="Events, holidays, examination papers and fee dates" />
      <Tabs tabs={[{ label: 'Month', content: <Month /> }, { label: 'Year', content: <Year /> }, { label: 'Events', content: <EventList /> }]} />
    </>
  );
}
