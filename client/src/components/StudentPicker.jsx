import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from '@phosphor-icons/react';
import { controlClass, Field } from './ui.jsx';
import { api } from '../services/api.js';

export function StudentPicker({ selected, onChange }) {
  const [term, setTerm] = useState('');
  const query = useQuery({ queryKey: ['students', 'pick', term], queryFn: () => api.get('/students', { search: term, pageSize: 6 }), enabled: term.length >= 2 });
  const matches = (query.data?.items ?? []).filter((s) => !selected.some((x) => x.id === s.id));
  return (
    <div className="flex flex-col gap-2">
      <Field label="Find a student to link">
        {(a11y) => <input {...a11y} type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Type a name or ID" className={controlClass} />}
      </Field>
      {term.length >= 2 && matches.map((s) => (
        <button key={s.id} type="button" onClick={() => { onChange([...selected, s]); setTerm(''); }} className="rounded-control border-line cursor-pointer border px-2 py-1.5 text-left text-sm">
          {s.fullName} <span className="text-slate-500">{s.studentCode}</span>
        </button>
      ))}
      <ul className="m-0 list-none p-0">
        {selected.map((s) => (
          <li key={s.id} className="border-line flex items-center justify-between border-b py-1.5 text-sm">
            <span>{s.fullName} <span className="text-slate-500">{s.studentCode}</span></span>
            <button type="button" aria-label={`Remove ${s.fullName}`} onClick={() => onChange(selected.filter((x) => x.id !== s.id))} className="cursor-pointer"><X size={16} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
