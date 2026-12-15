import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api.js';

// Lookup lists for select boxes.
export function useOptions(endpoint, label, { params, enabled = true } = {}) {
  const query = useQuery({
    queryKey: ['options', endpoint, params],
    queryFn: () => api.get(endpoint, { pageSize: 200, ...params }),
    enabled,
  });
  const rows = query.data?.items ?? [];
  return { rows, options: rows.map((r) => ({ value: r.id, label: label(r) })), loading: query.isLoading };
}

export const useYears = () => useOptions('/academics/years', (y) => `${y.name}${y.isCurrent ? ' (current)' : ''}`);
export const useClasses = () => useOptions('/academics/classes', (c) => c.name);
export const useSections = (params, enabled) => useOptions('/academics/sections', (s) => `${s.schoolClass.name} ${s.name}`, { params, enabled });
export const useSubjects = () => useOptions('/academics/subjects', (s) => `${s.name} (${s.code})`);
export const useTeachers = () => useOptions('/teachers', (t) => `${t.fullName} (${t.employeeId})`);
