import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, PageHeader, Pagination, Panel, SkeletonLines } from '../../components/ui.jsx';
import { FormDialog, filled } from '../../components/FormDialog.jsx';
import { Tabs, useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useOptions } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDateTime, labelOf } from '../../utils/format.js';

function Feed({ query, items, empty, unreadOf }) {
  if (query.isLoading) return <SkeletonLines />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!items.length) return <EmptyState title={empty} />;
  return (
    <div>
      {items.map((item) => (
        <article key={item.id} className="border-line border-b px-4 py-3 last:border-0">
          <h3 className={`m-0 text-sm ${unreadOf?.(item) ? 'font-semibold' : 'font-medium'}`}>
            {item.subject ?? item.title}
            {unreadOf?.(item) && <span className="text-accent ml-2 text-xs">Unread</span>}
          </h3>
          <p className="my-1 max-w-prose text-sm">{item.body}</p>
          <p className="m-0 text-xs text-slate-500">
            {formatDateTime(item.createdAt)}
            {item.authorName && `, ${item.authorName}, to ${labelOf(item.audience).toLowerCase()}`}
          </p>
        </article>
      ))}
    </div>
  );
}

function Inbox() {
  const [page, setPage] = useState(1);
  const refresh = useRefresh();
  const toast = useToast();
  const query = useQuery({ queryKey: ['inbox', page], queryFn: () => api.get('/notifications', { page }) });
  const readAll = async () => {
    try {
      await api.post('/notifications/read', {});
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <Panel title="Your notifications" actions={query.data?.unread > 0 && <Button variant="secondary" onClick={readAll}>Mark all as read</Button>}>
      <Feed query={query} items={query.data?.items} empty="Nothing has been sent to you yet" unreadOf={(n) => !n.readAt} />
      {query.data && <Pagination {...query.data} onPage={setPage} />}
    </Panel>
  );
}

function Announcements() {
  const { user, can } = useAuth();
  const toast = useToast();
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const office = can('notifications.manage');
  const teacher = user.roles.includes('teacher');
  const writes = office || (teacher && (can('marks.enter') || can('attendance.mark')));
  const query = useQuery({ queryKey: ['announcements'], queryFn: () => api.get('/notifications/announcements') });
  const sections = useOptions('/academics/sections', (s) => `${s.schoolClass.name} ${s.name}`, { enabled: office });
  const portal = useQuery({ queryKey: ['portal'], queryFn: () => api.get('/portal'), enabled: writes && !office });
  const own = [...new Map((portal.data?.assignments ?? []).map((a) => [a.sectionId, { value: a.sectionId, label: `${a.section.schoolClass.name} ${a.section.name}` }])).values()];
  const audiences = office
    ? [['ALL', 'Everyone'], ['STAFF', 'Staff'], ['PARENTS', 'Parents'], ['STUDENTS', 'Students'], ['SECTION', 'One section']]
    : [['SECTION', 'One of my sections']];

  return (
    <Panel title="Announcements" actions={writes && <Button onClick={() => setAdding(true)}>New announcement</Button>}>
      <Feed query={query} items={query.data?.items} empty="No announcements yet" />
      <FormDialog open={adding} onClose={() => setAdding(false)} title="New announcement" submitLabel="Publish"
        fields={[
          { name: 'title', label: 'Title', required: true },
          { name: 'body', label: 'Message', type: 'textarea', required: true },
          { name: 'audience', label: 'Send to', type: 'select', required: true, options: audiences.map(([value, label]) => ({ value, label })) },
          { name: 'sectionId', label: 'Section', type: 'select', options: office ? sections.options : own, hint: 'Needed only when sending to a section' },
        ]}
        onSubmit={async (values) => {
          const result = await api.post('/notifications/announcements', filled(values));
          setAdding(false);
          toast(`Published. Messages created: ${result.queued}`);
          refresh();
        }} />
    </Panel>
  );
}

export function Messages() {
  return (
    <>
      <PageHeader title="Messages" description="Notifications addressed to you and school announcements" />
      <Tabs tabs={[{ label: 'Notifications', content: <Inbox /> }, { label: 'Announcements', content: <Announcements /> }]} />
    </>
  );
}
