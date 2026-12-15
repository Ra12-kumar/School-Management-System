import { Button, controlClass, Dialog } from './ui.jsx';
import { useToast } from '../context/toast.jsx';
import { formatDateTime } from '../utils/format.js';

// One time set password links. Nothing is emailed until a provider is connected.
export function ActivationLinks({ links, onClose }) {
  const toast = useToast();
  const list = (links ?? []).filter(Boolean);
  const copy = (url) =>
    navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => toast('Copy failed. Select the link and copy it.', 'error'));
  return (
    <Dialog open={list.length > 0} onClose={onClose} title="One time password link">
      <p className="mt-0 text-sm">Give each link to the person it belongs to. It is shown only now.</p>
      {list.map((link) => (
        <div key={link.url} className="mb-3 flex flex-col gap-2 text-sm">
          {link.for && <span className="text-navy font-semibold capitalize">{link.for} account</span>}
          <input readOnly value={link.url} aria-label="One time password link" onFocus={(e) => e.target.select()} className={controlClass} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">Expires {formatDateTime(link.expiresAt)}</span>
            <Button variant="secondary" onClick={() => copy(link.url)}>Copy link</Button>
          </div>
        </div>
      ))}
    </Dialog>
  );
}
