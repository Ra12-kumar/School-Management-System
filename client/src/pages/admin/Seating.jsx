import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, Button, controlClass, EmptyState, ErrorState, Field, FormError, PageHeader, Panel, SkeletonLines, Table, TextField } from '../../components/ui.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useToast } from '../../context/toast.jsx';
import { api } from '../../services/api.js';
import { formatDate, labelOf } from '../../utils/format.js';

const STRATEGIES = [
  ['MIXED', 'Mixed sections on each bench'],
  ['CLASS_WISE', 'Class by class'],
  ['SECTION_WISE', 'Each section on its own benches'],
  ['ALTERNATE_ROLL', 'Alternate roll numbers'],
  ['CUSTOM', 'Sections in an order I choose'],
];

function Choices({ legend, options, selected, onChange }) {
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset className="border-line rounded-panel m-0 max-h-56 overflow-y-auto border p-3">
      <legend className="text-navy px-1 text-sm font-semibold">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="flex items-center gap-2 py-1 text-sm">
          <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
          {o.label}
          {selected.includes(o.value) && <span className="text-slate-500">({selected.indexOf(o.value) + 1})</span>}
        </label>
      ))}
      {!options.length && <p className="m-0 text-sm text-slate-500">Nothing to choose yet</p>}
    </fieldset>
  );
}

function Generator() {
  const navigate = useNavigate();
  const [state, setState] = useState({ examId: '', date: '', strategy: 'MIXED', perBench: '2', classroomIds: [], sectionOrder: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setState((s) => ({ ...s, ...patch }));
  const exams = useQuery({ queryKey: ['exams'], queryFn: () => api.get('/exams') });
  const exam = useQuery({ queryKey: ['exams', state.examId], queryFn: () => api.get(`/exams/${state.examId}`), enabled: Boolean(state.examId) });
  const rooms = useQuery({ queryKey: ['seating', 'rooms'], queryFn: () => api.get('/seating/rooms') });
  const sections = useQuery({ queryKey: ['options', 'seating-sections'], queryFn: () => api.get('/academics/sections', { pageSize: 200 }), retry: false });
  const dates = [...new Set(exam.data?.subjects.map((p) => p.date.slice(0, 10)) ?? [])];
  const classIds = new Set(exam.data?.subjects.filter((p) => p.date.startsWith(state.date)).map((p) => p.classId));
  const seats = rooms.data?.items
    .filter((r) => state.classroomIds.includes(r.id))
    .reduce((n, r) => n + r.benches * Math.min(r.studentsPerBench, Number(state.perBench)), 0) ?? 0;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { sectionOrder, ...body } = state;
      const plan = await api.post('/seating/plans', { ...body, ...(state.strategy === 'CUSTOM' && { sectionOrder }) });
      navigate(`/seating/${plan.id}`);
    } catch (err) {
      setError(Object.values(err.details ?? {})[0] ?? err.message);
    }
    setBusy(false);
  };

  const select = (label, value, onChange, options) => (
    <Field label={label}>
      {(a11y) => (
        <select {...a11y} value={value} onChange={(e) => onChange(e.target.value)} className={controlClass}>
          <option value="">Choose</option>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <Panel title="Make a seating plan" description="Making a plan again for the same paper date replaces the unpublished one">
      <form onSubmit={submit} className="grid gap-4 p-4 md:grid-cols-2">
        <div className="md:col-span-2"><FormError message={error} /></div>
        {select('Examination', state.examId, (examId) => set({ examId, date: '' }), exams.data?.items.map((x) => [x.id, x.name]) ?? [])}
        {select('Paper date', state.date, (date) => set({ date }), dates.map((d) => [d, formatDate(d)]))}
        {select('Arrangement', state.strategy, (strategy) => set({ strategy }), STRATEGIES)}
        <TextField label="Students per bench" type="number" min="1" max="6" value={state.perBench} onChange={(e) => set({ perBench: e.target.value })} />
        <Choices legend={`Rooms (${seats} seats chosen)`} selected={state.classroomIds} onChange={(classroomIds) => set({ classroomIds })}
          options={rooms.data?.items.map((r) => ({ value: r.id, label: `${r.name}, ${r.benches} benches of ${r.studentsPerBench}` })) ?? []} />
        {state.strategy === 'CUSTOM' && (
          <Choices legend="Section order (tick in the order to seat)" selected={state.sectionOrder} onChange={(sectionOrder) => set({ sectionOrder })}
            options={(sections.data?.items ?? []).filter((s) => classIds.has(s.classId)).map((s) => ({ value: s.id, label: `${s.schoolClass.name} ${s.name}` }))} />
        )}
        <div className="md:col-span-2">
          <Button type="submit" busy={busy} disabled={!state.examId || !state.date || !state.classroomIds.length}>Make plan</Button>
        </div>
      </form>
    </Panel>
  );
}

export function Seating() {
  const query = useQuery({ queryKey: ['seating', 'plans'], queryFn: () => api.get('/seating/plans') });
  return (
    <>
      <PageHeader title="Exam seating" description="Room, bench and seat for every student sitting a paper" />
      <div className="flex flex-col gap-4">
        <Panel title="Plans">
          {query.isError ? <ErrorState error={query.error} onRetry={query.refetch} /> : (
            <Table loading={query.isLoading} rows={query.data?.items} empty={<EmptyState title="No seating plans yet" />}
              columns={[
                { header: 'Paper date', cell: (p) => <Link to={`/seating/${p.id}`} className="text-accent underline">{formatDate(p.date)}</Link> },
                { header: 'Examination', cell: (p) => p.exam.name },
                { header: 'Arrangement', cell: (p) => labelOf(p.strategy) },
                { header: 'Students', cell: (p) => p._count.seats },
                { header: 'Rooms', cell: (p) => p._count.rooms },
                { header: 'State', cell: (p) => <Badge tone={p.publishedAt ? 'success' : 'warning'}>{p.publishedAt ? 'Published' : 'Draft'}</Badge> },
              ]} />
          )}
        </Panel>
        <Generator />
      </div>
    </>
  );
}

// Drag a student onto a seat, or select the student and then the seat. The server checks every move.
function Room({ room, locked, picked, onPick, onMove }) {
  const benches = Array.from({ length: room.benchCount }, (_, i) => i + 1);
  return (
    <Panel title={`Room ${room.name}`} description={`${room.seats.length} students`}>
      <div className="overflow-x-auto p-3">
        <ol className="m-0 grid list-none gap-3 p-0" style={{ gridTemplateColumns: `repeat(${room.benchesPerRow}, minmax(10rem, 1fr))` }}>
          {benches.map((benchNo) => (
            <li key={benchNo} className="border-line-strong rounded-tag border">
              <p className="border-line bg-muted m-0 border-b px-2 py-1 text-xs font-semibold">Bench {benchNo}</p>
              {Array.from({ length: room.perBench }, (_, i) => i + 1).map((seatNo) => {
                const s = room.seats.find((x) => x.benchNo === benchNo && x.seatNo === seatNo);
                const target = { classroomId: room.classroomId, benchNo, seatNo };
                return (
                  <button key={seatNo} type="button" disabled={locked} draggable={!locked && Boolean(s)}
                    aria-label={`Room ${room.name}, bench ${benchNo}, seat ${seatNo}: ${s ? s.name : 'empty'}`}
                    aria-pressed={Boolean(s) && picked === s.studentId}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', s.studentId)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); onMove(e.dataTransfer.getData('text/plain'), target); }}
                    onClick={() => (picked && picked !== s?.studentId ? onMove(picked, target) : onPick(picked ? null : s?.studentId))}
                    className={`border-line block w-full border-b px-2 py-1.5 text-left text-xs last:border-0 ${locked ? '' : 'cursor-pointer'} ${s && picked === s.studentId ? 'bg-muted outline-accent outline-2' : ''}`}>
                    {s ? <><span className="text-navy block font-medium">{s.name}</span>{s.section}, roll {s.rollNo}</> : <span className="text-slate-500">Empty</span>}
                  </button>
                );
              })}
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}

export function SeatingPlan() {
  const { id } = useParams();
  const toast = useToast();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [picked, setPicked] = useState(null);
  const query = useQuery({ queryKey: ['seating', id], queryFn: () => api.get(`/seating/plans/${id}`) });
  if (query.isLoading) return <SkeletonLines lines={10} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const plan = query.data;
  const locked = Boolean(plan.publishedAt);
  const act = async (promise, message) => {
    try {
      await promise;
      if (message) toast(message);
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const move = (studentId, target) => {
    setPicked(null);
    if (studentId) act(api.post(`/seating/plans/${id}/move`, { studentId, ...target }), 'Seat changed');
  };

  return (
    <>
      <PageHeader title={`${plan.examName}, ${formatDate(plan.date)}`}
        description={`${plan.students} students, ${plan.requiredBenches} benches needed at ${plan.perBench} per bench. ${locked ? 'Published: students can see their seats.' : 'Drag a student, or select one and then a seat, to move or swap.'}`}
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => api.download(`/seating/plans/${id}/pdf`, null, 'seating.pdf').catch((e) => toast(e.message, 'error'))}>PDF</Button>
          {locked
            ? <Button variant="secondary" onClick={() => act(api.post(`/seating/plans/${id}/withdraw`), 'Plan withdrawn')}>Withdraw</Button>
            : <>
                <Button variant="danger" onClick={() => api.delete(`/seating/plans/${id}`).then(() => { refresh(); navigate('/seating'); }, (e) => toast(e.message, 'error'))}>Delete</Button>
                <Button onClick={() => act(api.post(`/seating/plans/${id}/publish`), 'Seating published')}>Publish</Button>
              </>}
        </div>} />
      <div className="flex flex-col gap-4">
        {plan.rooms.map((room) => <Room key={room.classroomId} room={room} locked={locked} picked={picked} onPick={setPicked} onMove={move} />)}
      </div>
    </>
  );
}
