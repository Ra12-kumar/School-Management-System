// Contact and identity details, for those the server allows. Aadhaar arrives already masked.
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Panel } from './ui.jsx';
import { useToast } from '../context/toast.jsx';
import { api } from '../services/api.js';
import { Details } from '../pages/admin/AdmissionDetail.jsx';

export function PrivateDetails({ studentId, name, documents = [] }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const input = useRef(null);
  const [url, setUrl] = useState(null);
  const base = `/class-enrolment/students/${studentId}`;
  const { data } = useQuery({ queryKey: ['student-private', studentId], queryFn: () => api.get(`${base}/details`) });
  // Those who receive the documents already see the photograph above the name.
  const show = Boolean(data?.hasPhoto) && !documents.some((d) => d.kind === 'Photograph');

  useEffect(() => {
    if (!show) return undefined;
    let made;
    let gone = false;
    api.blob(`${base}/photo`).then((blob) => {
      if (gone) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    }).catch(() => {});
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [base, show]);

  if (!data?.allowed) return null;
  const upload = (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) api.upload(`${base}/photo`, file, 'PUT').then(() => { queryClient.invalidateQueries(); toast('Photograph saved'); }, (err) => toast(err.message, 'error'));
  };

  return (
    <Panel title="Contact and identity"
      actions={data.canAddPhoto && !data.hasPhoto && (
        <>
          <input ref={input} type="file" accept=".jpg,.jpeg,.png,.webp" onChange={upload} className="hidden" data-testid="photo-input" />
          <Button variant="secondary" onClick={() => input.current.click()}>Add photograph</Button>
        </>
      )}>
      {url && <img src={url} alt={`Photograph of ${name}`} className="border-line rounded-panel m-4 mb-0 size-24 border object-cover" />}
      <Details items={[['Student mobile', data.mobile], ['Student email', data.email], ['Aadhaar', data.aadhaar], ['Class teacher', data.classTeacher]]} />
    </Panel>
  );
}
