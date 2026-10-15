import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, money } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, control, statusTone } from '../components/ui';

const blank = {
  fullName: '', phone: '', email: '', jobTitle: '', nationalId: '', nationality: '',
  dateOfBirth: '', departmentId: '', departmentName: '', roleId: '',
  baseSalary: '', allowance: '', deduction: '', employmentStatus: 'active'
};

function netPay(person) {
  return Number(person.baseSalary || person.base_salary || 0) + Number(person.allowance || 0) - Number(person.deduction || 0);
}

export default function EmployeesPage() {
  const { clinicId } = useOutletContext();
  const { can, organizationId } = useAuth();
  const writable = can('hr.write') || can('users.manage');
  const [rows, setRows] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);

  function load() {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    api(`/api/employees?${params}`).then((data) => {
      setRows(data.employees || []);
      setDepartments(data.departments || []);
      setRoles(data.roles || []);
    }).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [query, clinicId, organizationId]);

  function patch(next) {
    setForm((current) => ({ ...current, ...next }));
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    const body = {
      ...form,
      clinicId,
      departmentId: form.departmentName.trim() ? '' : form.departmentId
    };
    try {
      if (form.id) await api(`/api/employees/${form.id}`, { method: 'PATCH', body });
      else await api('/api/employees', { method: 'POST', body });
      setForm(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove() {
    setError('');
    try {
      await api(`/api/employees/${removing.id}`, { method: 'DELETE' });
      setRemoving(null);
      load();
    } catch (err) {
      setError(err.message);
      setRemoving(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Employees</h1>
          <p className="text-mute">Staff records, departments, and salaries for this clinic.</p>
        </div>
        {writable && <Button onClick={() => setForm({ ...blank })}>Add employee</Button>}
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <input className={control} placeholder="Search name, contact, ID, position, or department" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((person) => (
          <article key={person.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium">{person.full_name}</div>
                <div className="text-sm text-mute">
                  {person.job_title || person.role_name}
                  {person.department_name ? ` · ${person.department_name}` : ''}
                  {person.clinic_name ? ` · ${person.clinic_name}` : ''}
                </div>
              </div>
              <Badge tone={statusTone(person.employment_status)}>{person.employment_status}</Badge>
            </div>
            <div className="mt-3 text-sm">
              <div>{person.phone}{person.email ? ` · ${person.email}` : ''}</div>
              <div className="text-mute">
                {[person.national_id, person.nationality, person.date_of_birth].filter(Boolean).join(' · ') || 'No ID on file'}
              </div>
              <div className="mt-1">Net {money(netPay(person))}</div>
              <div className="text-mute">Base {money(person.base_salary)} · allowance {money(person.allowance)} · deduction {money(person.deduction)}</div>
            </div>
            {writable && (
              <div className="mt-3 flex gap-2">
                <Button tone="ghost" onClick={() => setForm({
                  id: person.id,
                  fullName: person.full_name,
                  phone: person.phone || '',
                  email: person.email || '',
                  jobTitle: person.job_title || person.role_name,
                  nationalId: person.national_id || '',
                  nationality: person.nationality || '',
                  dateOfBirth: person.date_of_birth || '',
                  departmentId: person.department_id || '',
                  departmentName: '',
                  roleId: person.role_id,
                  baseSalary: person.base_salary,
                  allowance: person.allowance,
                  deduction: person.deduction,
                  employmentStatus: person.employment_status
                })}>Edit</Button>
                <Button tone="ghost" onClick={() => setRemoving(person)}>Delete</Button>
              </div>
            )}
          </article>
        ))}
      </div>
      {!rows.length && <p className="text-mute">No employees match.</p>}
      {form && (
        <Modal title={form.id ? 'Edit employee' : 'New employee'} onClose={() => setForm(null)}>
          <form className="grid gap-3" onSubmit={save}>
            {error && <p className="text-sm text-red-800">{error}</p>}
            <Field label="Name"><input className={control} required value={form.fullName} onChange={(event) => patch({ fullName: event.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Contact"><input className={control} required value={form.phone} onChange={(event) => patch({ phone: event.target.value })} /></Field>
              <Field label="Email"><input className={control} type="email" value={form.email} onChange={(event) => patch({ email: event.target.value })} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Position"><input className={control} required value={form.jobTitle} onChange={(event) => patch({ jobTitle: event.target.value })} /></Field>
              <Field label="Role">
                <select className={control} required value={form.roleId} onChange={(event) => patch({ roleId: event.target.value })}>
                  <option value="">Choose</option>
                  {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="ID card"><input className={control} value={form.nationalId} onChange={(event) => patch({ nationalId: event.target.value })} /></Field>
              <Field label="Nationality"><input className={control} value={form.nationality} onChange={(event) => patch({ nationality: event.target.value })} /></Field>
              <Field label="Date of birth"><input className={control} type="date" value={form.dateOfBirth || ''} onChange={(event) => patch({ dateOfBirth: event.target.value })} /></Field>
            </div>
            <Field label="Department">
              <select className={control} value={form.departmentId} onChange={(event) => patch({ departmentId: event.target.value, departmentName: '' })}>
                <option value="">None</option>
                {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Or a new department"><input className={control} value={form.departmentName} onChange={(event) => patch({ departmentName: event.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Base salary"><input className={control} type="number" min="0" step="0.001" value={form.baseSalary} onChange={(event) => patch({ baseSalary: event.target.value })} /></Field>
              <Field label="Allowance"><input className={control} type="number" min="0" step="0.001" value={form.allowance} onChange={(event) => patch({ allowance: event.target.value })} /></Field>
              <Field label="Deduction"><input className={control} type="number" min="0" step="0.001" value={form.deduction} onChange={(event) => patch({ deduction: event.target.value })} /></Field>
            </div>
            <p className="text-sm">Net {money(netPay(form))}</p>
            <Field label="Employment status">
              <select className={control} value={form.employmentStatus} onChange={(event) => patch({ employmentStatus: event.target.value })}>
                <option value="active">active</option>
                <option value="inactive">inactive</option>
              </select>
            </Field>
            <Button type="submit">Save employee</Button>
          </form>
        </Modal>
      )}
      {removing && (
        <Modal title={`Delete ${removing.full_name}`} onClose={() => setRemoving(null)}>
          <p className="text-sm">This removes the employee record. Someone with payroll or clinical history has to be marked inactive instead.</p>
          {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
          <div className="mt-4 flex gap-2">
            <Button onClick={remove}>Delete</Button>
            <Button tone="ghost" onClick={() => setRemoving(null)}>Keep</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
