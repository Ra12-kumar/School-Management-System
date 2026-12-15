// The class teacher's admission form, shown on their dashboard for their own class only.
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button, controlClass, Dialog, Field, Panel } from './ui.jsx';
import { SchemaForm } from './SchemaForm.jsx';
import { ActivationLinks } from './ActivationLinks.jsx';
import { useToast } from '../context/toast.jsx';
import { api } from '../services/api.js';
import { GENDERS } from '../pages/admin/Admissions.jsx';

const fieldsFor = (classes) => [
  { name: 'fullName', label: 'Student full name', required: true },
  { name: 'fatherName', label: 'Father’s name' },
  { name: 'motherName', label: 'Mother’s name' },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date', required: true },
  { name: 'gender', label: 'Gender', type: 'select', options: GENDERS, required: true },
  { name: 'mobile', label: 'Student mobile number', type: 'tel' },
  { name: 'email', label: 'Student email address', type: 'email', hint: 'Fill this in to create the student’s own sign in' },
  { name: 'parentPhone', label: 'Parent mobile', type: 'tel', required: true },
  { name: 'parentEmail', label: 'Parent email', type: 'email' },
  { name: 'address', label: 'Complete address', type: 'textarea', required: true },
  { name: 'aadhaar', label: 'Aadhaar card number', hint: 'Optional. Stored encrypted and shown masked.' },
  { name: 'aadhaarConsent', label: 'The parent or guardian has consented to the school recording this Aadhaar number', type: 'checkbox' },
  classes.length === 1
    ? { name: 'sectionId', label: 'Class', type: 'select', options: [{ value: classes[0].id, label: classes[0].name }], required: true, defaultValue: classes[0].id }
    : { name: 'sectionId', label: 'Class', type: 'select', options: classes.map((c) => ({ value: c.id, label: c.name })), required: true },
  { name: 'admissionDate', label: 'Admission date', type: 'date', required: true, defaultValue: new Date().toISOString().slice(0, 10) },
  { name: 'previousSchool', label: 'Previous school name' },
  { name: 'previousClass', label: 'Previous class' },
];

// explain: say what is missing instead of showing nothing to a teacher who cannot enrol yet.
export function ClassEnrolment({ explain = false, listLink = true }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(null);
  const [links, setLinks] = useState([]);
  const photo = useRef(null);
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['class-enrolment', 'classes'], queryFn: () => api.get('/class-enrolment/classes') });
  const classes = query.data?.items ?? [];
  if (!classes.length) {
    if (!explain || !query.data) return null;
    return (
      <div className="mb-4">
        <Panel title="Student enrollment is not set up for your account">
          <p className="m-0 px-4 py-3 text-sm">
            Ask your school Admin to give you the Class Teacher role, mark the academic year as current, and assign you as class teacher of a section.
          </p>
        </Panel>
      </div>
    );
  }

  const save = async (values) => {
    const file = photo.current?.files[0];
    const student = await api.post('/class-enrolment/students', values);
    let photoError = null;
    // The student is saved first. A photograph that fails can be added from the profile.
    if (file) await api.upload(`/class-enrolment/students/${student.id}/photo`, file, 'PUT').catch((e) => (photoError = e.message));
    queryClient.invalidateQueries();
    setOpen(false);
    setDone({ ...student, photoError });
    if (student.activation) setLinks([{ ...student.activation, for: 'student' }]);
    toast('Student enrolled');
  };

  return (
    <div className="mb-4">
      <Panel title="My class" description={classes.map((c) => `${c.name}, ${c.yearName}`).join('; ')}
        actions={<Button onClick={() => setOpen(true)}>+ Enroll Student</Button>}>
        {listLink && (
          <p className="m-0 px-4 py-3 text-sm">
            <Link to="/students" className="text-accent underline">View the student list</Link>
          </p>
        )}
      </Panel>
      <Dialog drawer open={open} onClose={() => setOpen(false)} title="Enroll student">
        {open && (
          <SchemaForm fields={fieldsFor(classes)} onSubmit={save} submitLabel="Enroll">
            <Field label="Student photograph (optional)" hint="JPEG, PNG or WebP up to 5 MB">
              {(a11y) => <input {...a11y} ref={photo} type="file" accept=".jpg,.jpeg,.png,.webp" className={controlClass} />}
            </Field>
          </SchemaForm>
        )}
      </Dialog>
      <ActivationLinks links={links} onClose={() => setLinks([])} />
      <Dialog open={Boolean(done) && !links.length} onClose={() => setDone(null)} title="Student enrolled">
        {done && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="m-0"><strong>{done.fullName}</strong>, {done.className}</p>
            <p className="m-0">Student ID {done.studentCode}, admission number {done.admissionNo}</p>
            {done.loginNote && <p className="text-danger m-0">{done.loginNote}</p>}
            {done.photoError && <p className="text-danger m-0">The photograph was not saved: {done.photoError}</p>}
            <div className="flex justify-end gap-2">
              <Link to={`/students/${done.id}`} className="text-accent self-center underline">Open student profile</Link>
              <Button variant="secondary" onClick={() => setDone(null)}>Close</Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
