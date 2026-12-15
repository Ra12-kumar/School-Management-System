import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Button, controlClass, Dialog, EmptyState, ErrorState, Field, FormError, PageHeader, Pagination, Panel, SkeletonLines } from '../../components/ui.jsx';
import { useRefresh } from '../../components/ResourcePage.jsx';
import { useAuth } from '../../context/auth.jsx';
import { useToast } from '../../context/toast.jsx';
import { useOptions } from '../../hooks/useOptions.js';
import { api } from '../../services/api.js';
import { formatDate } from '../../utils/format.js';

const KINDS = [['PHOTO', 'Photograph'], ['POSTER', 'Poster'], ['VIDEO', 'Video (MP4)'], ['CAMPUS', 'Campus photograph']];

// Files need the access token, so they are fetched and then shown from memory.
function Media({ item }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const video = item.mimeType.startsWith('video/');
  const [wanted, setWanted] = useState(!video);

  useEffect(() => {
    if (!wanted) return undefined;
    let made;
    let gone = false;
    api.blob(`/gallery/${item.id}/file`)
      .then((blob) => {
        if (gone) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [item.id, wanted]);

  const frame = 'border-line flex aspect-4/3 w-full items-center justify-center border';
  if (failed) return <div className={`${frame} text-sm`}>Could not load</div>;
  if (!wanted) return <div className={frame}><Button variant="secondary" onClick={() => setWanted(true)}>Load video</Button></div>;
  if (!url) return <div className="skeleton aspect-4/3 w-full" />;
  return video
    ? <video src={url} controls className={`${frame} bg-muted object-contain`} />
    : <img src={url} alt={item.title} className={`${frame} bg-muted object-contain`} />;
}

function UploadForm({ onDone }) {
  const toast = useToast();
  const events = useOptions('/events', (e) => `${e.title}, ${formatDate(e.startsOn)}`);
  const campuses = useOptions('/locations/campuses', (c) => c.name);
  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: { kind: 'PHOTO', audience: 'ALL' } });
  const kind = watch('kind');

  const submit = handleSubmit(async ({ file, ...values }) => {
    if (!values.title.trim()) return setError('title', { message: 'Required' });
    if (!file?.[0]) return setError('file', { message: 'Choose a file' });
    const query = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
    if (kind !== 'CAMPUS') query.delete('locationId');
    try {
      await api.upload(`/gallery?${query}`, file[0]);
      toast('Uploaded');
      onDone();
    } catch (error) {
      setError('root', { message: error.message });
    }
  });

  const select = (name, label, options, blank) => (
    <Field label={label} error={errors[name]?.message}>
      {(a11y) => (
        <select {...a11y} {...register(name)} className={controlClass}>
          {blank && <option value="">{blank}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={errors.root?.message} />
      {select('kind', 'Kind', KINDS.map(([value, label]) => ({ value, label })))}
      <Field label="Title" error={errors.title?.message}>{(a11y) => <input {...a11y} {...register('title')} className={controlClass} />}</Field>
      <Field label="File" error={errors.file?.message} hint="JPEG, PNG, WebP or MP4, up to 25 MB">
        {(a11y) => <input {...a11y} {...register('file')} type="file" accept="image/jpeg,image/png,image/webp,video/mp4" className={controlClass} />}
      </Field>
      {kind === 'CAMPUS'
        ? select('locationId', 'Campus', campuses.options, 'Choose')
        : select('eventId', 'Event (optional)', events.options, 'None')}
      {select('audience', 'Who can see it', [{ value: 'ALL', label: 'Everyone' }, { value: 'STAFF', label: 'Staff' }, { value: 'PARENTS', label: 'Parents' }, { value: 'STUDENTS', label: 'Students' }])}
      <p className="m-0 text-xs text-slate-500">Upload pictures of children only where the school has permission to show them.</p>
      <Button type="submit" busy={isSubmitting} className="self-start">Upload</Button>
    </form>
  );
}

export function Gallery() {
  const { can } = useAuth();
  const manage = can('events.manage');
  const toast = useToast();
  const refresh = useRefresh();
  const [filter, setFilter] = useState({ page: 1, pageSize: 12, kind: '' });
  const [adding, setAdding] = useState(false);
  const query = useQuery({ queryKey: ['gallery', filter], queryFn: () => api.get('/gallery', filter), placeholderData: keepPreviousData });
  const act = async (run) => {
    try {
      await run();
      refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <>
      <PageHeader title="Gallery" description="Photographs, posters and videos from the school" actions={manage && <Button onClick={() => setAdding(true)}>Upload</Button>} />
      <Panel>
        <div className="border-line border-b p-3">
          <select aria-label="Kind" value={filter.kind} onChange={(e) => setFilter((f) => ({ ...f, kind: e.target.value, page: 1 }))} className={`${controlClass} sm:w-56`}>
            <option value="">Kind: all</option>
            {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {query.isLoading && <SkeletonLines />}
        {query.isError && <ErrorState error={query.error} onRetry={query.refetch} />}
        {query.data && !query.data.items.length && <EmptyState title="Nothing has been added yet" />}
        {query.data?.items.length > 0 && (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4 p-4">
            {query.data.items.map((item) => (
              <li key={item.id}>
                <figure className="m-0">
                  <Media item={item} />
                  <figcaption className="mt-1 text-sm">
                    <strong className="block">{item.title}</strong>
                    <span className="text-xs text-slate-500">{formatDate(item.createdAt)}{manage && !item.published ? ', hidden' : ''}</span>
                    {manage && (
                      <span className="flex gap-3">
                        <Button variant="quiet" className="px-0" onClick={() => act(() => api.patch(`/gallery/${item.id}`, { published: !item.published }))}>{item.published ? 'Hide' : 'Show'}</Button>
                        <Button variant="quiet" className="text-danger px-0" onClick={() => act(() => api.delete(`/gallery/${item.id}`))}>Delete</Button>
                      </span>
                    )}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        )}
        {query.data && <Pagination {...query.data} onPage={(page) => setFilter((f) => ({ ...f, page }))} />}
      </Panel>
      <Dialog drawer open={adding} onClose={() => setAdding(false)} title="Upload">
        {adding && <UploadForm onDone={() => { setAdding(false); refresh(); }} />}
      </Dialog>
    </>
  );
}
