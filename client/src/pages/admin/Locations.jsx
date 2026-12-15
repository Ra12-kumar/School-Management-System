import { ResourcePage, Tabs } from '../../components/ResourcePage.jsx';
import { Badge, PageHeader } from '../../components/ui.jsx';
import { useOptions } from '../../hooks/useOptions.js';

export function Locations() {
  const campuses = useOptions('/locations/campuses', (c) => c.name);
  const common = { permission: 'locations.manage', header: false };
  return (
    <>
      <PageHeader title="Campuses and rooms" description="Rooms, benches and seats used for timetables and examination seating" />
      <Tabs tabs={[
        { label: 'Campuses', content: <ResourcePage {...common} title="Campuses" noun="Campus" endpoint="/locations/campuses"
          fields={[
            { name: 'name', label: 'Campus name', required: true },
            { name: 'address', label: 'Address', type: 'textarea' },
            { name: 'contactPhone', label: 'Contact phone', type: 'tel' },
            { name: 'contactEmail', label: 'Contact email', type: 'email' },
          ]}
          columns={[{ header: 'Campus', cell: (c) => c.name }, { header: 'Address', cell: (c) => c.address }, { header: 'Contact', cell: (c) => c.contactPhone ?? c.contactEmail }]} /> },
        { label: 'Classrooms', content: <ResourcePage {...common} title="Classrooms" noun="Classroom" endpoint="/locations/classrooms" searchable
          filters={[{ name: 'locationId', label: 'Campus', options: campuses.options }]}
          // A room is known by its number, which also serves as its name unless it already has another.
          toBody={(v, row) => ({ ...v, isAvailable: Boolean(v.isAvailable), ...((!row || row.name === row.roomNumber) && { name: v.roomNumber }) })}
          fields={[
            { name: 'locationId', label: 'Campus', type: 'select', options: campuses.options, required: true },
            { name: 'roomNumber', label: 'Room number', required: true },
            { name: 'building', label: 'Building' },
            { name: 'floor', label: 'Floor' },
            { name: 'benchCount', label: 'Number of benches', type: 'number', required: true },
            { name: 'studentsPerBench', label: 'Students per bench', type: 'number', required: true, defaultValue: 2 },
            { name: 'benchesPerRow', label: 'Benches per row', type: 'number', required: true, defaultValue: 4 },
            { name: 'isAvailable', label: 'Available for use', type: 'checkbox', defaultValue: true },
          ]}
          columns={[
            { header: 'Room', cell: (r) => (r.name === r.roomNumber ? r.roomNumber : `${r.roomNumber}, ${r.name}`) },
            { header: 'Campus', cell: (r) => r.location.name },
            { header: 'Benches', cell: (r) => r.benchCount },
            { header: 'Seats', cell: (r) => r.capacity },
            { header: 'State', cell: (r) => <Badge tone={r.isAvailable ? 'success' : 'neutral'}>{r.isAvailable ? 'Available' : 'Closed'}</Badge> },
          ]} /> },
      ]} />
    </>
  );
}
