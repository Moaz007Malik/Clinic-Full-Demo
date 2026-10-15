import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Empty, Field, Modal, control } from '../components/ui';

export default function PatientsPage() {
  const { clinicId } = useOutletContext();
  const { can, session, organizationId } = useAuth();
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [dob, setDob] = useState('');
  const [address, setAddress] = useState('');
  const [duplicates, setDuplicates] = useState([]);
  const [form, setForm] = useState({
    firstName: '', lastName: '', sex: 'female', phone: '', email: '', dob: '', bloodGroup: '',
    nationalId: '', nationality: '', address: '', city: '', emergencyName: '', emergencyPhone: '',
    emergencyRelationship: '', allergies: '', insurerName: '', policyNumber: '', policyExpires: ''
  });

  function load() {
    const params = new URLSearchParams();
    if (session.user.isSuper) params.set('organizationId', session.organization?.id || '');
    if (query) params.set('q', query);
    if (dob) params.set('dob', dob);
    if (address) params.set('address', address);
    api(`/api/patients?${params}`).then((data) => setPatients(data.patients)).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [clinicId, query, dob, address, organizationId]);

  async function create(event, confirmDuplicate = false) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/patients', { method: 'POST', body: { ...form, clinicId, confirmDuplicate } });
      setDuplicates([]);
      setOpen(false);
      load();
    } catch (err) {
      setDuplicates(err.details?.duplicates || []);
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Patients</h1>
          <p className="text-mute">Search by name, patient ID, phone, email, civic ID, or address. Charts are never deleted.</p>
        </div>
        {can('patients.write') && <Button onClick={() => setOpen(true)}>Register patient</Button>}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <input className={control} placeholder="Name, ID, phone, or email" value={query} onChange={(event) => setQuery(event.target.value)} />
        <input className={control} type="date" value={dob} onChange={(event) => setDob(event.target.value)} />
        <input className={control} placeholder="Address" value={address} onChange={(event) => setAddress(event.target.value)} />
      </div>
      {error && <p className="mb-3 text-sm text-red-800">{error}</p>}
      {!patients.length ? <Empty>No patients match.</Empty> : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-sand text-mute">
              <tr><th className="px-4 py-3">Patient</th><th>MRN</th><th>Phone</th><th>City</th><th></th></tr>
            </thead>
            <tbody>
              {patients.map((patient) => (
                <tr key={patient.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <div className="font-medium">{patient.first_name} {patient.last_name}</div>
                    <div className="text-mute">{patient.sex} · {patient.blood_group || 'blood group unknown'}</div>
                  </td>
                  <td>{patient.mrn}</td>
                  <td>{patient.phone || '—'}</td>
                  <td>{patient.city || '—'}</td>
                  <td className="px-4 py-3 text-right"><Link className="text-moss" to={`/app/patients/${patient.id}`}>Open chart</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <Modal title="New patient" onClose={() => setOpen(false)}>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => create(event, false)}>
            <Field label="First name"><input className={control} required value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} /></Field>
            <Field label="Last name"><input className={control} required value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} /></Field>
            <Field label="Date of birth"><input className={control} type="date" value={form.dob} onChange={(event) => setForm({ ...form, dob: event.target.value })} /></Field>
            <Field label="Sex">
              <select className={control} value={form.sex} onChange={(event) => setForm({ ...form, sex: event.target.value })}>
                <option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
              </select>
            </Field>
            <Field label="Phone"><input className={control} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
            <Field label="Email"><input className={control} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
            <Field label="Civic ID"><input className={control} value={form.nationalId} onChange={(event) => setForm({ ...form, nationalId: event.target.value })} /></Field>
            <Field label="Nationality"><input className={control} value={form.nationality} onChange={(event) => setForm({ ...form, nationality: event.target.value })} /></Field>
            <Field label="Blood group"><input className={control} value={form.bloodGroup} onChange={(event) => setForm({ ...form, bloodGroup: event.target.value })} /></Field>
            <Field label="Allergies"><input className={control} placeholder="Comma separated" value={form.allergies} onChange={(event) => setForm({ ...form, allergies: event.target.value })} /></Field>
            <Field label="Address"><input className={control} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field>
            <Field label="City"><input className={control} value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></Field>
            <Field label="Emergency contact"><input className={control} value={form.emergencyName} onChange={(event) => setForm({ ...form, emergencyName: event.target.value })} /></Field>
            <Field label="Emergency phone"><input className={control} value={form.emergencyPhone} onChange={(event) => setForm({ ...form, emergencyPhone: event.target.value })} /></Field>
            <Field label="Insurer"><input className={control} value={form.insurerName} onChange={(event) => setForm({ ...form, insurerName: event.target.value })} /></Field>
            <Field label="Policy number"><input className={control} value={form.policyNumber} onChange={(event) => setForm({ ...form, policyNumber: event.target.value })} /></Field>
            <Field label="Policy expires"><input className={control} type="date" value={form.policyExpires} onChange={(event) => setForm({ ...form, policyExpires: event.target.value })} /></Field>
            {!!duplicates.length && (
              <div className="sm:col-span-2 rounded-2xl bg-sand p-3 text-sm">
                <p>Possible match already on file:</p>
                {duplicates.map((person) => <p key={person.id}>{person.first_name} {person.last_name} · {person.mrn} · {person.phone || person.email || person.dob}</p>)}
              </div>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit">Save chart</Button>
              {!!duplicates.length && <Button type="button" tone="ghost" onClick={(event) => create(event, true)}>Save anyway</Button>}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
