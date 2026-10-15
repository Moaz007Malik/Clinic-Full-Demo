import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { PlatformCharts } from '../components/Charts';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Empty, Field, Panel, control, statusTone } from '../components/ui';
import EncounterWizard from '../components/EncounterWizard';
import LabWorkflow from '../components/LabWorkflow';

function useLoader(path) {
  const { clinicId, organizationId } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    api(path).then((next) => { if (active) setData(next); }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [path, clinicId, organizationId, tick]);
  return { data, error, reload: () => setTick((value) => value + 1) };
}

export function ClinicalPage() {
  const { can } = useAuth();
  const encounters = useLoader('/api/encounters');
  const [open, setOpen] = useState(false);

  return (
    <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
      <div>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-4xl">Records</h1>
            <p className="text-mute">Receive the next patient, document the visit, and close the encounter.</p>
          </div>
          {can('emr.write') && <Button onClick={() => setOpen(true)}>Start encounter</Button>}
        </div>
        {open && (
          <EncounterWizard
            onClose={() => setOpen(false)}
            onSaved={encounters.reload}
          />
        )}
      </div>
      <div className="space-y-3">
        {encounters.data?.encounters?.map((note) => (
          <article key={note.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="font-medium">{note.first_name} {note.last_name}</div>
            <div className="text-sm text-mute">{when(note.created_at)} · {note.doctor_name}</div>
            <p className="mt-2 text-sm"><strong>S</strong> {note.subjective}</p>
            <p className="text-sm"><strong>A</strong> {note.assessment}</p>
            <p className="text-sm"><strong>P</strong> {note.plan}</p>
            <Badge tone="moss">{note.diagnosis || 'No diagnosis'}</Badge>
          </article>
        ))}
        {encounters.error && <p className="text-red-800">{encounters.error}</p>}
      </div>
    </div>
  );
}

export function DoctorsPage() {
  const { data, error } = useLoader('/api/staff');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (error) return <p className="text-red-800">{error}</p>;
  if (!data) return <p className="text-mute">Loading doctors…</p>;
  const doctors = data?.staff?.filter((person) => person.role_key === 'doctor') || [];
  return (
    <div>
      <h1 className="font-display mb-5 text-4xl">Doctors</h1>
      <div className="grid gap-4 md:grid-cols-2">
        {doctors.map((doctor) => (
          <article key={doctor.id} className="rounded-3xl border border-line bg-white p-5">
            <div className="font-display text-2xl">{doctor.full_name}</div>
            <div className="text-mute">{doctor.specialization} · {doctor.qualifications}</div>
            <div className="mt-2 text-sm">License {doctor.license_number} · fee {money(doctor.consultation_fee)} · commission {doctor.commission_percent}%</div>
            <p className="mt-2 text-sm">{doctor.bio}</p>
            <div className="mt-3 text-sm">{data.schedules.filter((slot) => slot.user_id === doctor.id).map((slot) => `${days[slot.weekday]} ${slot.start_time.slice(0, 5)}`).join(' · ')}</div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function LabPage() {
  const { can } = useAuth();
  const orders = useLoader('/api/lab/orders');
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Laboratory</h1>
          <p className="text-mute">Receive an order, record the result, and return it to the visit note.</p>
        </div>
        {(can('lab.write') || can('emr.write')) && <Button onClick={() => setOpen(true)}>Lab workflow</Button>}
      </div>
      {open && <LabWorkflow onClose={() => setOpen(false)} onSaved={orders.reload} />}
      <div className="space-y-3">
        {orders.data?.orders?.map((item) => (
          <article key={item.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="flex justify-between gap-3"><strong>{item.first_name} {item.last_name}</strong><Badge tone={statusTone(item.status)}>{item.status}</Badge></div>
            <div className="text-sm text-mute">{item.doctor_name} · {when(item.ordered_at)}</div>
            {item.items.map((test) => <div key={test.id} className="mt-1 text-sm">{test.name}: {test.resultValue || 'pending'} {test.resultUnit || ''} {test.flag ? `(${test.flag})` : ''} {test.refText ? `· ${test.refText}` : test.refLow != null ? `· ref ${test.refLow}–${test.refHigh}` : ''}</div>)}
          </article>
        ))}
      </div>
    </div>
  );
}

export function ImagingPage() {
  const { can } = useAuth();
  const orders = useLoader('/api/imaging');
  const patients = useLoader('/api/patients');
  const [form, setForm] = useState({ patientId: '', modality: 'ultrasound', studyName: '', clinicalInfo: '' });
  const [report, setReport] = useState({});

  async function create(event) {
    event.preventDefault();
    await api('/api/imaging', { method: 'POST', body: form });
    orders.reload();
  }

  async function save(id) {
    await api(`/api/imaging/${id}`, { method: 'PATCH', body: { report: report[id], status: 'approved' } });
    orders.reload();
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Imaging</h1>
      <p className="text-sm text-mute">X-ray, ultrasound, CT, and MRI orders. A PACS or DICOMweb address can be attached in Settings; reports live here until that connector is on.</p>
      {can('imaging.write') && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-4" onSubmit={create}>
          <select className={control} required value={form.patientId} onChange={(event) => setForm({ ...form, patientId: event.target.value })}>
            <option value="">Patient</option>
            {patients.data?.patients?.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name}</option>)}
          </select>
          <select className={control} value={form.modality} onChange={(event) => setForm({ ...form, modality: event.target.value })}>
            {['xray', 'ultrasound', 'ct', 'mri'].map((item) => <option key={item}>{item}</option>)}
          </select>
          <input className={control} placeholder="Study" required value={form.studyName} onChange={(event) => setForm({ ...form, studyName: event.target.value })} />
          <Button type="submit">Order</Button>
        </form>
      )}
      {orders.data?.orders?.map((item) => (
        <article key={item.id} className="rounded-3xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><span>{item.modality.toUpperCase()} · {item.study_name} · {item.first_name} {item.last_name}</span><Badge tone={statusTone(item.status)}>{item.status}</Badge></div>
          <p className="mt-2 text-sm">{item.report || item.clinical_info}</p>
          {can('imaging.write') && item.status !== 'approved' && (
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input className={control} placeholder="Radiologist report" value={report[item.id] || ''} onChange={(event) => setReport({ ...report, [item.id]: event.target.value })} />
              <Button className="shrink-0" onClick={() => save(item.id)}>Approve</Button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

export function InsurancePage() {
  const data = useLoader('/api/insurers');
  const [name, setName] = useState('');
  async function add(event) {
    event.preventDefault();
    await api('/api/insurers', { method: 'POST', body: { name } });
    setName('');
    data.reload();
  }
  async function setStatus(id, status) {
    await api(`/api/claims/${id}`, { method: 'PATCH', body: { status } });
    data.reload();
  }
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Insurance</h1>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={add}>
        <input className={control} placeholder="New insurer" value={name} onChange={(event) => setName(event.target.value)} />
        <Button type="submit">Add</Button>
      </form>
      <div className="grid gap-3 md:grid-cols-2">
        {data.data?.plans?.map((plan) => <div key={plan.id} className="rounded-3xl bg-white p-4">{plan.insurer_name} · {plan.name} · {plan.coverage_percent}%</div>)}
      </div>
      {data.data?.claims?.map((claim) => (
        <article key={claim.id} className="rounded-3xl border border-line bg-white p-4">
          <div className="flex justify-between"><span>{claim.first_name} {claim.last_name} · {money(claim.amount)}</span><Badge tone={statusTone(claim.status)}>{claim.status}</Badge></div>
          <p className="text-sm text-mute">{claim.notes}</p>
          <div className="mt-2 flex flex-wrap gap-2">{['submitted', 'approved', 'rejected', 'paid'].map((status) => <button key={status} className="rounded-full bg-sand px-3 py-1 text-xs" type="button" onClick={() => setStatus(claim.id, status)}>{status}</button>)}</div>
        </article>
      ))}
    </div>
  );
}

export function TeamPage() {
  const data = useLoader('/api/hr');
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Employees</h1>
      <div className="grid gap-3 md:grid-cols-2">
        {data.data?.staff?.map((person) => (
          <div key={person.id} className="rounded-3xl bg-white p-4">
            <div className="font-medium">{person.full_name}</div>
            <div className="text-sm text-mute">{person.role_name} · {person.clinic_name}</div>
            <button className="mt-2 text-sm text-moss" type="button" onClick={async () => { await api('/api/hr/attendance', { method: 'POST', body: { userId: person.id, status: 'present' } }); data.reload(); }}>Mark present</button>
          </div>
        ))}
      </div>
      <Panel title="Leave">
        {data.data?.leave?.map((item) => (
          <div key={item.id} className="flex justify-between py-2 text-sm">
            <span>{item.full_name} · {item.starts_on} to {item.ends_on}</span>
            <Badge tone={statusTone(item.status)}>{item.status}</Badge>
          </div>
        ))}
      </Panel>
    </div>
  );
}

export function TelemedPage() {
  const visits = useLoader('/api/appointments?date=');
  const tele = (visits.data?.appointments || []).filter((visit) => visit.visit_type === 'telemedicine');
  const [active, setActive] = useState(null);
  const [room, setRoom] = useState(null);
  const [text, setText] = useState('');

  async function open(id) {
    setActive(id);
    setRoom(await api(`/api/telemed/${id}`));
  }

  async function send(event) {
    event.preventDefault();
    await api(`/api/telemed/${active}/messages`, { method: 'POST', body: { body: text } });
    setText('');
    setRoom(await api(`/api/telemed/${active}`));
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Video visits</h1>
      <p className="max-w-2xl text-sm text-mute">The room opens on a public Jitsi meeting so a demo consult can actually start. That public room is not a covered clinical video service; swap the room URL for a provider with a business agreement before real patients use it.</p>
      {tele.map((visit) => (
        <button key={visit.id} className="block w-full rounded-3xl bg-white p-4 text-left" type="button" onClick={() => open(visit.id)}>
          {visit.first_name} {visit.last_name} · {when(visit.starts_at)}
        </button>
      ))}
      {!tele.length && <Empty>No telemedicine visits are booked.</Empty>}
      {room && (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <iframe title="Video room" className="min-h-[420px] w-full rounded-3xl bg-ink" src={room.appointment.room_url} allow="camera; microphone; fullscreen" />
          <div className="rounded-3xl border border-line bg-white p-4">
            {room.messages.map((message) => <p key={message.id} className="mb-2 text-sm"><strong>{message.sender_name}: </strong>{message.body}</p>)}
            <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={send}>
              <input className={control} value={text} onChange={(event) => setText(event.target.value)} placeholder="Message the room" />
              <Button type="submit">Send</Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const PREFERENCE_FIELDS = [
  ['low_stock', 'Low stock alerts'],
  ['appointments', 'Upcoming appointments'],
  ['invoices', 'Pending invoices'],
  ['vendor_payments', 'Vendor payment reminders'],
  ['payroll', 'Payroll processing reminders'],
  ['system_events', 'System events and errors']
];

export function InboxPage() {
  const { clinicId, organizationId } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  function load() {
    api('/api/notifications').then(setData).catch((err) => setError(err.message));
  }
  useEffect(() => { load(); }, [clinicId, organizationId]);

  async function readOne(item) {
    if (item.read_at) return;
    await api(`/api/notifications/${item.id}/read`, { method: 'POST' });
    window.dispatchEvent(new Event('linden-notifications'));
    load();
  }

  async function setPreference(key, value) {
    setError('');
    try {
      const result = await api('/api/notification-preferences', { method: 'PUT', body: { [key]: value } });
      setData((current) => current && ({ ...current, preferences: result.preferences }));
      window.dispatchEvent(new Event('linden-notifications'));
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const preferences = data?.preferences || {};
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Notifications</h1>
          <p className="text-sm text-mute">Alerts for stock, visits, invoices, vendors, payroll, and system events.</p>
        </div>
        <Button tone="ghost" onClick={async () => { await api('/api/notifications/read', { method: 'POST' }); window.dispatchEvent(new Event('linden-notifications')); load(); }}>Mark all read</Button>
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <div className="space-y-2">
        {(data?.notifications || []).map((item) => (
          <button key={item.id} type="button" className="block w-full rounded-3xl bg-white p-4 text-left" onClick={() => readOne(item)}>
            <div className="flex items-start justify-between gap-3">
              <strong>{item.title}</strong>
              <Badge tone={item.read_at ? 'sand' : 'copper'}>{item.read_at ? 'read' : 'unread'}</Badge>
            </div>
            <p className="mt-1 text-sm">{item.body}</p>
            <div className="mt-1 text-xs text-mute">{when(item.created_at)}</div>
          </button>
        ))}
        {data && !data.notifications.length && <p className="text-sm text-mute">No alerts for the preferences you have turned on.</p>}
      </div>
      <Panel title="Your notification preferences">
        <div className="grid gap-3 sm:grid-cols-2">
          {PREFERENCE_FIELDS.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-3 py-2 text-sm">
              {label}
              <input type="checkbox" checked={preferences[key] !== false} onChange={(event) => setPreference(key, event.target.checked)} />
            </label>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function PeoplePage() {
  const data = useLoader('/api/users');
  const [form, setForm] = useState({ fullName: '', email: '', password: 'Linden#2026', roleId: '' });
  const [roleName, setRoleName] = useState('');
  const [message, setMessage] = useState('');

  async function create(event) {
    event.preventDefault();
    try {
      await api('/api/users', { method: 'POST', body: form });
      setMessage('Account created.');
      data.reload();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function createRole(event) {
    event.preventDefault();
    await api('/api/roles', { method: 'POST', body: { name: roleName, permissions: ['patients.read', 'appointments.read'] } });
    setRoleName('');
    data.reload();
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl">People & roles</h1>
      <form className="grid gap-2 rounded-3xl bg-white p-4 md:grid-cols-4" onSubmit={create}>
        <input className={control} placeholder="Name" required value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
        <input className={control} placeholder="Email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <select className={control} required value={form.roleId} onChange={(event) => setForm({ ...form, roleId: event.target.value })}>
          <option value="">Role</option>
          {data.data?.roles?.filter((role) => role.key !== 'super_admin').map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select>
        <Button type="submit">Invite</Button>
      </form>
      {message && <p className="text-sm">{message}</p>}
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <tbody>
            {data.data?.users?.map((user) => (
              <tr key={user.id} className="border-t border-line">
                <td className="px-4 py-3">{user.full_name}<div className="text-mute">{user.email}</div></td>
                <td>{user.role_name}</td>
                <td>{user.mfa_enabled ? 'MFA on' : 'MFA off'}</td>
                <td>{user.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={createRole}>
        <input className={control} placeholder="Custom role name" value={roleName} onChange={(event) => setRoleName(event.target.value)} />
        <Button type="submit">Create role</Button>
      </form>
    </div>
  );
}

export function FacilitiesPage() {
  const data = useLoader('/api/facilities');
  const [form, setForm] = useState({ name: '', code: '' });
  async function add(event) {
    event.preventDefault();
    await api('/api/clinics', { method: 'POST', body: form });
    data.reload();
  }
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Facilities</h1>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={add}>
        <input className={control} placeholder="New branch" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        <input className={control} placeholder="Code" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
        <Button type="submit">Add branch</Button>
      </form>
      {data.data?.clinics?.map((clinic) => <div key={clinic.id} className="rounded-3xl bg-white p-4">{clinic.name} · {clinic.code} · {clinic.city}</div>)}
      <div className="grid gap-3 md:grid-cols-3">
        <Panel title="Departments">{data.data?.departments?.map((item) => <div key={item.id}>{item.name}</div>)}</Panel>
        <Panel title="Rooms">{data.data?.rooms?.map((item) => <div key={item.id}>{item.name} · {item.room_type}</div>)}</Panel>
        <Panel title="Beds">{data.data?.beds?.map((item) => <div key={item.id}>{item.ward_name} {item.label} · {item.status}</div>)}</Panel>
      </div>
    </div>
  );
}

export function AuditPage() {
  const data = useLoader('/api/audit');
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Audit</h1>
      <Panel title="Activity">
        {data.data?.activity?.map((item) => <div key={item.id} className="py-1 text-sm">{when(item.created_at)} · {item.full_name || 'System'} · {item.action}</div>)}
      </Panel>
      <Panel title="Sign-ins">
        {data.data?.logins?.map((item) => <div key={item.id} className="py-1 text-sm">{when(item.created_at)} · {item.email} · {item.success ? 'success' : item.failure_reason} · {item.ip}</div>)}
      </Panel>
      <Panel title="Sessions">
        {data.data?.sessions?.map((item) => (
          <div key={item.id} className="flex justify-between py-1 text-sm">
            <span>{item.full_name} · {item.ip || 'local'} · {item.revoked_at ? 'ended' : 'open'}</span>
            {!item.revoked_at && <button className="text-copper" type="button" onClick={async () => { await api(`/api/sessions/${item.id}`, { method: 'DELETE' }); data.reload(); }}>Revoke</button>}
          </div>
        ))}
      </Panel>
    </div>
  );
}

export function PlatformPage() {
  const data = useLoader('/api/platform/overview');
  if (data.error) return <p className="text-red-800">{data.error}</p>;
  if (!data.data) return <p className="text-mute">Loading the platform…</p>;
  const overview = data.data;
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl">Tenants</h1>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Tenants" value={overview.tenants.length} />
        <Stat label="Users" value={overview.totalUsers} />
        <Stat label="Patients" value={overview.totalPatients} />
        <Stat label="API events today" value={overview.apiCallsToday} />
      </div>
      <PlatformCharts overview={overview} />
      <p className="text-sm text-mute">Database {overview.health.version} · storage {(overview.storageBytes / 1024 / 1024).toFixed(1)} MB · subscription cash {money(overview.subscriptionRevenue)}</p>
      {overview.tenants.map((tenant) => (
        <article key={tenant.id} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4">
          <div>
            <div className="font-display text-2xl">{tenant.name}</div>
            <div className="text-sm text-mute">{tenant.slug} · {tenant.plan_name} · {tenant.clinics} branches · {tenant.patients} patients</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={statusTone(tenant.status)}>{tenant.status}</Badge>
            <Button tone="ghost" onClick={async () => { await api(`/api/platform/tenants/${tenant.id}`, { method: 'PATCH', body: { status: tenant.status === 'suspended' ? 'active' : 'suspended' } }); data.reload(); }}>{tenant.status === 'suspended' ? 'Activate' : 'Suspend'}</Button>
          </div>
        </article>
      ))}
    </div>
  );
}

function Stat({ label, value }) {
  return <div className="rounded-3xl bg-white p-4"><div className="text-sm text-mute">{label}</div><div className="font-display text-3xl">{value}</div></div>;
}

export function PortalPage() {
  const { session } = useAuth();
  const appointments = useLoader('/api/appointments');
  const prescriptions = useLoader('/api/prescriptions');
  const labs = useLoader('/api/lab/orders');
  const invoices = useLoader('/api/invoices');
  return (
    <div className="space-y-4">
      <h1 className="font-display text-4xl">Hello, {session.user.fullName.split(' ')[0]}.</h1>
      <Panel title="Visits">{appointments.data?.appointments?.map((visit) => <div key={visit.id} className="py-1">{when(visit.starts_at)} · {visit.doctor_name} · {visit.status}{visit.room_url ? ` · video ready` : ''}</div>)}</Panel>
      <Panel title="Prescriptions">{prescriptions.data?.prescriptions?.map((item) => <div key={item.id} className="py-1">{item.items.map((line) => line.medicineName).join(', ')}</div>)}</Panel>
      <Panel title="Lab reports">
        {labs.data?.orders?.map((order) => (
          <div key={order.id} className="py-2">
            {order.items.map((item) => <div key={item.id}>{item.name}: {item.resultValue || 'pending'} {item.flag || ''}</div>)}
          </div>
        ))}
        <button className="no-print mt-2 text-sm text-moss" type="button" onClick={() => window.print()}>Print report</button>
      </Panel>
      <Panel title="Invoices">
        {invoices.data?.invoices?.map((invoice) => <div key={invoice.id}>{invoice.number} · {money(invoice.balance)} due · {invoice.status}</div>)}
        <Link className="mt-2 inline-block text-sm text-moss" to="/app/billing">Payment details</Link>
      </Panel>
    </div>
  );
}
