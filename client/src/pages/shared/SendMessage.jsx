// Write once, then send from your own WhatsApp, SMS or email app. The server sends nothing.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, controlClass, EmptyState, ErrorState, Field, PageHeader, Panel, Table } from '../../components/ui.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useSections } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';

const TEMPLATES = {
  Holiday: 'Dear parent, the school will remain closed on [date] for [reason]. Classes resume on [date].',
  'Parent meeting': 'Dear parent of {name}, a parent teacher meeting will be held on [date] at [time]. Please attend.',
  'Fee reminder': 'Dear parent of {name}, please pay the pending school fee by [date]. Ignore this if already paid.',
  Other: '',
};
const action = 'text-accent text-sm font-medium underline';

export function SendMessage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const admin = can('students.manage');
  const all = useSections(undefined, admin);
  const own = useQuery({ queryKey: ['class-enrolment', 'classes'], queryFn: () => api.get('/class-enrolment/classes'), enabled: !admin });
  const classes = admin ? all.options : (own.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }));

  const [sectionId, setSectionId] = useState('');
  const [to, setTo] = useState('parent');
  const [type, setType] = useState('Holiday');
  const [subject, setSubject] = useState('Holiday notice');
  const [text, setText] = useState(TEMPLATES.Holiday);
  const [sent, setSent] = useState(() => new Set());

  const ready = admin || classes.length > 0;
  const query = useQuery({
    queryKey: ['broadcast', sectionId],
    queryFn: () => api.get('/broadcast/recipients', { sectionId: sectionId || undefined }),
    enabled: ready,
  });
  const rows = query.data?.items ?? [];
  const signature = `\n\n${user.school.name}`;
  const messageFor = (row) => `${text.replaceAll('{name}', row.fullName)}${signature}`;
  const forAll = `${text.replaceAll('{name}', 'your child')}${signature}`;

  const phones = [...new Set(rows.map((r) => r[to].phone).filter(Boolean))];
  const emails = [...new Set(rows.map((r) => r[to].email).filter(Boolean))];
  const copy = (list, what) =>
    navigator.clipboard.writeText(list.join(', ')).then(() => toast(`${list.length} ${what} copied`), () => toast('Copy failed', 'error'));
  const mail = (address, body) => `mailto:${address}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const mark = (key) => () => setSent((s) => new Set([...s, key]));

  const choose = (value) => {
    setType(value);
    setText(TEMPLATES[value]);
    setSubject(value === 'Other' ? '' : `${value} notice`);
    setSent(new Set());
  };

  if (!admin && own.data && !classes.length) {
    return (
      <>
        <PageHeader title="Send message" />
        <Panel><EmptyState title="You are not the class teacher of any class">Ask your school Admin to assign one.</EmptyState></Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Send message" description="Holiday and other notices by WhatsApp, SMS or email" />
      <div className="flex flex-col gap-4">
        <Panel title="Message">
          <div className="flex flex-col gap-3 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Class">
                {(a11y) => (
                  <select {...a11y} className={controlClass} value={sectionId} onChange={(e) => { setSectionId(e.target.value); setSent(new Set()); }}>
                    <option value="">{admin ? 'All classes' : 'All my classes'}</option>
                    {classes.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Send to">
                {(a11y) => (
                  <select {...a11y} className={controlClass} value={to} onChange={(e) => { setTo(e.target.value); setSent(new Set()); }}>
                    <option value="parent">Parents</option>
                    <option value="student">Students</option>
                  </select>
                )}
              </Field>
              <Field label="Type">
                {(a11y) => (
                  <select {...a11y} className={controlClass} value={type} onChange={(e) => choose(e.target.value)}>
                    {Object.keys(TEMPLATES).map((t) => <option key={t}>{t}</option>)}
                  </select>
                )}
              </Field>
            </div>
            <Field label="Email subject">
              {(a11y) => <input {...a11y} className={controlClass} value={subject} onChange={(e) => setSubject(e.target.value)} />}
            </Field>
            <Field label="Message" hint="Replace the words in [brackets]. {name} becomes the student’s name. The school name is added at the end.">
              {(a11y) => <textarea {...a11y} rows={4} maxLength={1000} className={controlClass} value={text} onChange={(e) => { setText(e.target.value); setSent(new Set()); }} />}
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              {emails.length > 0 && text.trim() && <a className={action} href={mail(`?bcc=${emails.join(',')}&`, forAll)}>Email everyone ({emails.length})</a>}
              <Button variant="secondary" disabled={!emails.length} onClick={() => copy(emails, 'email addresses')}>Copy emails</Button>
              <Button variant="secondary" disabled={!phones.length} onClick={() => copy(phones.map((p) => `+${p}`), 'numbers')}>Copy numbers</Button>
            </div>
          </div>
        </Panel>

        <Panel title="Recipients" description="WhatsApp and SMS open one at a time. Press send in the app that opens.">
          {query.isError ? (
            <ErrorState error={query.error} onRetry={query.refetch} />
          ) : (
            <Table
              loading={query.isLoading}
              rows={rows}
              empty={<EmptyState title="No students in this class" />}
              columns={[
                { header: 'Student', cell: (r) => r.fullName },
                { header: 'Class', cell: (r) => r.className },
                { header: 'Contact', cell: (r) => <><span className="block">{r[to].name}</span><span className="block text-xs text-slate-500">{[r[to].phone && `+${r[to].phone}`, r[to].email].filter(Boolean).join(', ') || 'No number or email saved'}</span></> },
                {
                  header: 'Send',
                  cell: (r) => {
                    const { phone, email } = r[to];
                    const done = sent.has(r.id);
                    return text.trim() && (
                      <div className="flex flex-wrap items-center gap-3">
                        {phone && <a className={action} target="_blank" rel="noopener noreferrer" onClick={mark(r.id)} href={`https://wa.me/${phone}?text=${encodeURIComponent(messageFor(r))}`}>WhatsApp</a>}
                        {phone && <a className={action} onClick={mark(r.id)} href={`sms:+${phone}?body=${encodeURIComponent(messageFor(r))}`}>SMS</a>}
                        {email && <a className={action} onClick={mark(r.id)} href={mail(`${email}?`, messageFor(r))}>Email</a>}
                        {done && <span className="text-xs text-slate-500">Opened</span>}
                      </div>
                    );
                  },
                },
              ]} />
          )}
        </Panel>
      </div>
    </>
  );
}
