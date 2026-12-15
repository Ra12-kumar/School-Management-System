import { useRef, useState } from 'react';
import { Badge, Button, controlClass, EmptyState, Panel, Table } from './ui.jsx';
import { useRefresh } from './ResourcePage.jsx';
import { useToast } from '../context/toast.jsx';
import { api } from '../services/api.js';

const KINDS = ['Photograph', 'Birth certificate', 'Transfer certificate', 'Previous marksheet', 'Address proof', 'Other'];

export function Documents({ documents, uploadPath, manage = false, review = false }) {
  const toast = useToast();
  const refresh = useRefresh();
  const input = useRef(null);
  const [kind, setKind] = useState(KINDS[0]);
  const run = (promise, message) => promise.then(() => { refresh(); if (message) toast(message); }, (e) => toast(e.message, 'error'));
  const upload = (e) => {
    const [file] = e.target.files;
    if (file) run(api.upload(`${uploadPath}?kind=${encodeURIComponent(kind)}`, file), 'Document uploaded');
    e.target.value = '';
  };

  return (
    <Panel title="Documents" description="PDF, JPEG, PNG or WebP up to 5 MB"
      actions={manage && uploadPath && (
        <div className="flex gap-2">
          <select aria-label="Document type" value={kind} onChange={(e) => setKind(e.target.value)} className={controlClass}>
            {KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
          <input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={upload} className="hidden" data-testid="document-input" />
          <Button variant="secondary" onClick={() => input.current.click()}>Upload</Button>
        </div>
      )}>
      <Table rows={documents} empty={<EmptyState title="No documents uploaded" />}
        columns={[
          { header: 'Type', cell: (d) => d.kind },
          { header: 'File', cell: (d) => <span className="break-all">{d.fileName}</span> },
          ...(review ? [{ header: 'Check', cell: (d) => <Badge tone={d.verifiedAt ? 'success' : 'warning'}>{d.verifiedAt ? 'Verified' : 'Not verified'}</Badge> }] : []),
          { header: 'Actions', cell: (d) => (
            <div className="flex flex-wrap gap-x-3">
              <Button variant="quiet" className="px-0" onClick={() => run(api.download(`/documents/${d.id}`, {}, d.fileName))}>Download</Button>
              {review && !d.verifiedAt && <Button variant="quiet" className="px-0" onClick={() => run(api.post(`/documents/${d.id}/verify`), 'Document verified')}>Verify</Button>}
              {manage && <Button variant="quiet" className="text-danger px-0" onClick={() => window.confirm('Delete this document?') && run(api.delete(`/documents/${d.id}`), 'Document deleted')}>Delete</Button>}
            </div>
          ) },
        ]} />
    </Panel>
  );
}
