import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from '@phosphor-icons/react';
import { Badge, Button, controlClass, EmptyState, ErrorState, PageHeader, Panel, SkeletonLines } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { ResourcePage, Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { WeekGrid, DAY_NAMES } from '../../components/WeekGrid.jsx';
import { useToast } from '../../context/toast.jsx';
import { useOptions, useSections, useYears } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { labelOf } from '../../utils/format.js';

const TONE = { PUBLISHED: 'success', DRAFT: 'warning', ARCHIVED: 'neutral' };

function Editor({ timetable, periods }) {
  const toast = useToast();
  const refresh = useRefresh();
  const [slot, setSlot] = useState(null);
  const draft = timetable.status === 'DRAFT';
  const subjects = useOptions('/academics/class-subjects', () => '', { params: { classId: timetable.classId }, enabled: draft });
  const teachers = useOptions('/teachers', (t) => t.fullName, { enabled: draft });
  const roomList = useQuery({ queryKey: ['rooms', 'timetable'], queryFn: () => api.get('/locations/classrooms', { pageSize: 200 }), enabled: draft, retry: false });
  const current = slot && timetable.entries.find((e) => e.day === slot.day && e.periodId === slot.period.key);

  const act = async (promise, message) => {
    try {
      await promise;
      toast(message);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  return (
    <Panel title={`Version ${timetable.version}`} description={draft ? 'Choose a slot to add or change a lesson. Publishing replaces the current version.' : undefined}
      actions={<div className="flex items-center gap-2">
        <Badge tone={TONE[timetable.status]}>{labelOf(timetable.status)}</Badge>
        {draft && <Button variant="secondary" onClick={() => act(api.delete(`/timetables/${timetable.id}`), 'Draft deleted')}>Delete draft</Button>}
        {draft && <Button onClick={() => act(api.post(`/timetables/${timetable.id}/publish`), 'Timetable published')}>Publish</Button>}
      </div>}>
      <WeekGrid days={[...timetable.workingDays].sort()} rows={periods.map((p) => ({ key: p.id, ...p }))}
        cell={(day, period) => {
          const lesson = timetable.entries.find((e) => e.day === day && e.periodId === period.key);
          const content = lesson ? (
            <>
              <strong className="text-navy block">{lesson.subjectName}</strong>
              <span className="block text-xs">{[lesson.teacherName, lesson.roomName].filter(Boolean).join(', ')}</span>
            </>
          ) : draft ? <Plus size={16} className="text-slate-500" /> : null;
          if (!draft) return content;
          return (
            <button type="button" aria-label={`${DAY_NAMES[day]} ${period.name}`} onClick={() => setSlot({ day, period })} className="min-h-10 w-full cursor-pointer text-left">
              {content}
            </button>
          );
        }} />
      <FormDialog open={Boolean(slot)} onClose={() => setSlot(null)} title={slot ? `${DAY_NAMES[slot.day]}, ${slot.period.name}` : ''} row={current}
        fields={[
          { name: 'subjectId', label: 'Subject', type: 'select', required: true, options: subjects.rows.map((r) => ({ value: r.subjectId, label: r.subject.name })) },
          { name: 'teacherId', label: 'Teacher', type: 'select', options: teachers.options },
          { name: 'classroomId', label: 'Room', type: 'select', options: roomList.data?.items.map((r) => ({ value: r.id, label: r.name })) ?? [] },
        ]}
        onSubmit={async (values) => {
          await api.put(`/timetables/${timetable.id}/entries`, { day: slot.day, periodId: slot.period.key, ...filled(values) });
          setSlot(null);
          toast('Lesson saved');
          refresh();
        }}>
        {current && (
          <Button variant="danger" className="mb-4" onClick={() => { setSlot(null); act(api.delete(`/timetables/${timetable.id}/entries/${current.id}`), 'Lesson removed'); }}>
            Remove this lesson
          </Button>
        )}
      </FormDialog>
    </Panel>
  );
}

function SectionTimetables() {
  const toast = useToast();
  const refresh = useRefresh();
  const sections = useSections();
  const years = useYears();
  const [sectionId, setSectionId] = useState('');
  const [chosenYear, setYear] = useState('');
  const [shown, setShown] = useState('');
  const yearId = chosenYear || years.rows.find((y) => y.isCurrent)?.id || '';
  const periods = useQuery({ queryKey: ['periods'], queryFn: () => api.get('/timetables/periods', { pageSize: 200 }) });
  const query = useQuery({
    queryKey: ['timetables', sectionId, yearId],
    queryFn: () => api.get('/timetables', { sectionId, academicYearId: yearId }),
    enabled: Boolean(sectionId && yearId),
  });
  const versions = query.data?.items ?? [];
  const active = versions.find((t) => t.id === shown) ?? versions[0];
  const hasDraft = versions.some((t) => t.status === 'DRAFT');

  const startDraft = async () => {
    try {
      const made = await api.post('/timetables', { sectionId, academicYearId: yearId });
      setShown(made.id);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Section" value={sectionId} onChange={(e) => { setSectionId(e.target.value); setShown(''); }} className={`${controlClass} sm:w-52`}>
          <option value="">Choose a section</option>
          {sections.options.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select aria-label="Academic year" value={yearId} onChange={(e) => { setYear(e.target.value); setShown(''); }} className={`${controlClass} sm:w-52`}>
          {years.options.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
        </select>
        {versions.length > 1 && (
          <select aria-label="Version" value={active.id} onChange={(e) => setShown(e.target.value)} className={`${controlClass} sm:w-52`}>
            {versions.map((t) => <option key={t.id} value={t.id}>Version {t.version}, {labelOf(t.status).toLowerCase()}</option>)}
          </select>
        )}
        {sectionId && query.data && !hasDraft && <Button onClick={startDraft}>{versions.length ? 'Start a new version' : 'Start a timetable'}</Button>}
      </div>
      {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
      {sectionId && query.isLoading && <SkeletonLines lines={6} />}
      {periods.data && !periods.data.items.length && <Panel><EmptyState title="Add the bell periods first">Use the Periods tab.</EmptyState></Panel>}
      {active && periods.data?.items.length > 0 && <Editor key={active.id} timetable={active} periods={periods.data.items} />}
    </div>
  );
}

export function Timetables() {
  return (
    <>
      <PageHeader title="Timetables" description="One published week per section. Teachers and rooms cannot be double booked." />
      <Tabs tabs={[
        { label: 'By section', content: <SectionTimetables /> },
        {
          label: 'Periods',
          content: (
            <ResourcePage header={false} title="Periods" noun="Period" endpoint="/timetables/periods" permission="timetable.manage"
              toBody={(v) => ({ ...v, isBreak: Boolean(v.isBreak) })}
              fields={[
                { name: 'name', label: 'Name', required: true },
                { name: 'startTime', label: 'Starts', type: 'time', required: true },
                { name: 'endTime', label: 'Ends', type: 'time', required: true },
                { name: 'isBreak', label: 'This is a break', type: 'checkbox' },
              ]}
              columns={[
                { header: 'Name', cell: (p) => p.name },
                { header: 'Time', cell: (p) => `${p.startTime} to ${p.endTime}` },
                { header: 'Kind', cell: (p) => (p.isBreak ? 'Break' : 'Lesson') },
              ]} />
          ),
        },
      ]} />
    </>
  );
}
