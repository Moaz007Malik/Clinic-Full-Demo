import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, dayStamp, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, control, statusTone } from '../components/ui';

const TABS = [
  ['overview', 'Overview'],
  ['vitals', 'Vital Signs'],
  ['soap', 'SOAP Notes'],
  ['prescriptions', 'Prescriptions'],
  ['labs', 'Lab Results'],
  ['plans', 'Treatment Plans'],
  ['procedures', 'Procedures'],
  ['referrals', 'Referrals'],
  ['followups', 'Follow-ups'],
  ['files', 'Medical Files']
];

const CLINICAL_TABS = new Set(['vitals', 'prescriptions', 'soap', 'labs', 'plans', 'procedures', 'referrals', 'followups']);

function years(dob) {
  if (!dob) return '—';
  const born = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(born.getTime())) return '—';
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const month = today.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  return age >= 0 ? `${age} Years` : '—';
}

function titleCase(value) {
  return String(value || '—').replaceAll('_', ' ');
}

export default function PatientPage() {
  const { id } = useParams();
  const { can, session } = useAuth();
  const [chart, setChart] = useState(null);
  const [tab, setTab] = useState('overview');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tests, setTests] = useState([]);

  function load() {
    api(`/api/patients/${id}/chart`).then(setChart).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [id]);
  useEffect(() => {
    if (can('lab.read')) api('/api/lab/tests').then((data) => setTests(data.tests || [])).catch(() => {});
  }, [can]);

  async function run(action) {
    setMessage('');
    setError('');
    try {
      await action();
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  if (error) return <p className="text-red-800">{error}</p>;
  if (!chart) return <p className="text-mute">Opening the chart…</p>;

  const patient = chart.patient;
  const clinical = chart.access.clinical;
  const today = chart.appointments.filter((visit) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(visit.starts_at)) === dayStamp());
  const openStatuses = ['scheduled', 'confirmed', 'checked_in', 'in_consult'];
  const todayOpen = today.filter((visit) => openStatuses.includes(visit.status));
  const openVisits = todayOpen.length ? todayOpen : chart.appointments.filter((visit) => openStatuses.includes(visit.status)).slice(0, 3);
  const visitTitle = todayOpen.length ? 'Today’s queue' : 'Open visits';
  const latestVitals = chart.vitals[0];
  const latestNote = chart.encounters[0];
  const activeMeds = chart.prescriptions.flatMap((script) => script.items || []).slice(0, 3);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl">{patient.first_name} {patient.last_name}</h1>
        <p className="text-sm text-mute">Patient record · {when(new Date())} · {patient.mrn}{patient.clinic_name ? ` · ${patient.clinic_name}` : ''}</p>
      </div>
      {clinical && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Allergies', chart.allergies.map((item) => item.substance).join(', ') || 'None recorded'],
            ['Vital signs', latestVitals ? `${latestVitals.systolic || '—'}/${latestVitals.diastolic || '—'} · pulse ${latestVitals.pulse || '—'}` : 'None recorded'],
            ['Latest note', latestNote?.diagnosis || latestNote?.assessment || 'None recorded'],
            ['Prescriptions', activeMeds.map((item) => item.medicineName).join(', ') || 'None recorded']
          ].map(([label, value]) => (
            <div key={label} className="rounded-3xl border border-line bg-white p-4">
              <div className="text-sm text-mute">{label}</div>
              <div className="mt-1">{value}</div>
            </div>
          ))}
        </div>
      )}
      <div className="no-print -mx-1 flex gap-1 overflow-x-auto border-b border-line pb-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${tab === key ? 'bg-moss text-white' : 'text-mute hover:bg-sand'}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {message && <p className="text-sm text-red-800">{message}</p>}
      {tab === 'overview' && (
        <Overview
          chart={chart}
          patient={patient}
          visits={openVisits}
          visitTitle={visitTitle}
          canWrite={can('patients.write')}
          canVisit={can('appointments.write')}
          onSave={(body) => run(() => api(`/api/patients/${id}`, { method: 'PATCH', body }))}
          onPolicy={(body) => run(() => api(`/api/patients/${id}/policies`, { method: 'POST', body }))}
          onVisit={(visitId, status) => run(() => api(`/api/appointments/${visitId}`, { method: 'PATCH', body: { status } }))}
        />
      )}
      {CLINICAL_TABS.has(tab) && !clinical && tab !== 'prescriptions' && tab !== 'labs' && (
        <p className="rounded-3xl border border-line bg-white p-5 text-sm text-mute">Clinical records are limited to roles with chart access. Administrative details stay on Overview.</p>
      )}
      {tab === 'vitals' && clinical && <Vitals chart={chart} canWrite={can('emr.write')} onSave={(body) => run(() => api('/api/vitals', { method: 'POST', body: { ...body, patientId: id } }))} />}
      {tab === 'prescriptions' && (chart.access.prescriptions ? <Prescriptions chart={chart} organization={session.organization} canWrite={can('prescriptions.write')} onSave={(body) => run(() => api('/api/prescriptions', { method: 'POST', body: { ...body, patientId: id } }))} /> : <p className="text-sm text-mute">Prescriptions need the pharmacy or clinical permission.</p>)}
      {tab === 'soap' && clinical && (
        <Soap
          chart={chart}
          canWrite={can('emr.write')}
          onDraft={(body) => run(() => api('/api/encounters', { method: 'POST', body: { ...body, patientId: id, sign: false } }))}
          onSignNew={(body) => run(() => api('/api/encounters', { method: 'POST', body: { ...body, patientId: id, sign: true } }))}
          onSign={(noteId) => run(() => api(`/api/encounters/${noteId}/sign`, { method: 'POST', body: {} }))}
          onAmend={(noteId, body) => run(() => api(`/api/encounters/${noteId}/amend`, { method: 'POST', body }))}
        />
      )}
      {tab === 'labs' && (chart.access.lab ? <Labs chart={chart} tests={tests} canOrder={can('lab.write')} canClinical={can('emr.write')} onOrder={(body) => run(() => api('/api/lab/orders', { method: 'POST', body: { ...body, patientId: id } }))} onSpecimen={(orderId, body) => run(() => api(`/api/lab/orders/${orderId}/specimen`, { method: 'POST', body }))} onAck={(itemId) => run(() => api(`/api/lab/items/${itemId}/acknowledge`, { method: 'POST', body: {} }))} onCancel={(orderId, reason) => run(() => api(`/api/lab/orders/${orderId}/cancel`, { method: 'POST', body: { reason } }))} onAuthorize={(orderId) => run(() => api(`/api/lab/orders/${orderId}/authorize`, { method: 'POST', body: {} }))} /> : <p className="text-sm text-mute">Laboratory results need lab access.</p>)}
      {tab === 'plans' && clinical && <Plans chart={chart} canWrite={can('emr.write')} onSave={(body) => run(() => api('/api/treatment-plans', { method: 'POST', body: { ...body, patientId: id } }))} />}
      {tab === 'procedures' && clinical && <Procedures chart={chart} canWrite={can('emr.write')} onSave={(body) => run(() => api(`/api/patients/${id}/surgeries`, { method: 'POST', body }))} />}
      {tab === 'referrals' && clinical && <Referrals chart={chart} canWrite={can('emr.write')} onSave={(body) => run(() => api('/api/referrals', { method: 'POST', body: { ...body, patientId: id } }))} />}
      {tab === 'followups' && clinical && <FollowUps chart={chart} canWrite={can('emr.write')} onSave={(body) => run(() => api('/api/follow-ups', { method: 'POST', body: { ...body, patientId: id } }))} />}
      {tab === 'files' && (
        <Files
          chart={chart}
          canAdmin={can('patients.write')}
          canClinical={can('emr.write')}
          onSave={(body) => run(() => api(`/api/patients/${id}/patient_documents`, { method: 'POST', body }))}
          onVerify={(studyId) => run(() => api(`/api/imaging/${studyId}/verify`, { method: 'POST', body: {} }))}
          onReview={(studyId) => run(() => api(`/api/imaging/${studyId}/review`, { method: 'POST', body: {} }))}
        />
      )}
      {tab === 'overview' && clinical && <Timeline chart={chart} />}
    </div>
  );
}

function Card({ title, children }) {
  return (
    <section className="rounded-3xl border border-line bg-white">
      <h2 className="border-b border-line px-5 py-4 font-display text-xl">{title}</h2>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Facts({ rows }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-mute">{label}</dt>
          <dd className="mt-1">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function Overview({ chart, patient, visits, visitTitle, canWrite, canVisit, onSave, onPolicy, onVisit }) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({
    phone: patient.phone || '', email: patient.email || '', address: patient.address || '', city: patient.city || '',
    nationalId: patient.national_id || '', nationality: patient.nationality || '', bloodGroup: patient.blood_group || ''
  });
  const [policy, setPolicy] = useState({ insurerName: '', policyNumber: '', policyExpires: '' });
  const contact = chart.contacts[0];
  const cover = chart.policies[0];
  const meds = chart.prescriptions.flatMap((script) => script.items || []).slice(0, 4);

  return (
    <div className="space-y-4">
      {!!visits.length && (
        <Card title={visitTitle || 'Open visits'}>
          {visits.map((visit) => (
            <div key={visit.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
              <span>{when(visit.starts_at)} · {visit.doctor_name || 'Unassigned'} · {titleCase(visit.visit_type)}{visit.token_number ? ` · token ${visit.token_number}` : ''}</span>
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={statusTone(visit.status)}>{titleCase(visit.status)}</Badge>
                {canVisit && ['scheduled', 'confirmed'].includes(visit.status) && <Button onClick={() => onVisit(visit.id, 'checked_in')}>Check in</Button>}
                {canVisit && visit.status === 'checked_in' && <Button onClick={() => onVisit(visit.id, 'in_consult')}>Start</Button>}
                {canVisit && visit.status === 'in_consult' && <Button onClick={() => onVisit(visit.id, 'completed')}>Complete</Button>}
                {canVisit && ['checked_in', 'in_consult', 'scheduled'].includes(visit.status) && <Button tone="ghost" onClick={() => onVisit(visit.id, 'left')}>Left</Button>}
                {canVisit && ['checked_in', 'in_consult', 'scheduled'].includes(visit.status) && <Button tone="ghost" onClick={() => onVisit(visit.id, 'redirected')}>Redirected</Button>}
              </span>
            </div>
          ))}
        </Card>
      )}
      <Card title="Basic Information">
        <Facts rows={[
          ['Gender', titleCase(patient.sex)],
          ['Age', years(patient.dob)],
          ['Blood Type', patient.blood_group],
          ['Phone', patient.phone],
          ['Email', patient.email],
          ['Civic ID', patient.national_id],
          ['Nationality', patient.nationality],
          ['Emergency Contact', contact ? `${contact.name} · ${contact.phone}` : '—'],
          ['Address', [patient.address, patient.city].filter(Boolean).join(', ')]
        ]} />
        {canWrite && <button className="mt-4 text-sm text-moss" type="button" onClick={() => setEdit((value) => !value)}>{edit ? 'Close' : 'Edit administrative details'}</button>}
        {edit && (
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); onSave(form); setEdit(false); }}>
            {[['phone', 'Phone'], ['email', 'Email'], ['nationalId', 'Civic ID'], ['nationality', 'Nationality'], ['bloodGroup', 'Blood type'], ['city', 'City']].map(([key, label]) => (
              <Field key={key} label={label}><input className={control} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></Field>
            ))}
            <Field label="Address"><input className={control} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field>
            <div className="flex items-end"><Button type="submit">Save</Button></div>
          </form>
        )}
      </Card>
      <Card title="Medical Information">
        {chart.access.clinical ? (
          <div className="space-y-4 text-sm">
            <div>
              <div className="text-mute">Medical history</div>
              <div className="mt-1">{chart.conditions.map((item) => item.name).join(', ') || 'None recorded'}</div>
            </div>
            <div>
              <div className="text-mute">Allergies</div>
              <div className="mt-1">{chart.allergies.map((item) => item.substance).join(', ') || 'None recorded'}</div>
            </div>
            <div>
              <div className="text-mute">Current medications</div>
              <div className="mt-1">{meds.map((item) => `${item.medicineName}${item.dosage ? ` ${item.dosage}` : ''}`).join(', ') || 'None recorded'}</div>
            </div>
          </div>
        ) : <p className="text-sm text-mute">Medical history is hidden from administrative roles.</p>}
      </Card>
      <Card title="Insurance Information">
        {cover ? (
          <Facts rows={[['Provider', cover.insurer_name], ['Policy Number', cover.member_number], ['Expires', cover.valid_until || '—']]} />
        ) : <p className="text-sm text-mute">No policy on file.</p>}
        {canWrite && (
          <form className="mt-4 grid gap-3 sm:grid-cols-4" onSubmit={(event) => { event.preventDefault(); onPolicy(policy); setPolicy({ insurerName: '', policyNumber: '', policyExpires: '' }); }}>
            <input className={control} placeholder="Provider" required value={policy.insurerName} onChange={(event) => setPolicy({ ...policy, insurerName: event.target.value })} />
            <input className={control} placeholder="Policy number" required value={policy.policyNumber} onChange={(event) => setPolicy({ ...policy, policyNumber: event.target.value })} />
            <input className={control} type="date" value={policy.policyExpires} onChange={(event) => setPolicy({ ...policy, policyExpires: event.target.value })} />
            <Button type="submit">Add policy</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

function Vitals({ chart, canWrite, onSave }) {
  const [form, setForm] = useState({ systolic: '', diastolic: '', pulse: '', temperature: '', weight: '', height: '' });
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-3 lg:grid-cols-7" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
          {[['systolic', 'Systolic'], ['diastolic', 'Diastolic'], ['pulse', 'Heart rate'], ['temperature', 'Temp °C'], ['weight', 'Weight kg'], ['height', 'Height cm']].map(([key, label]) => (
            <Field key={key} label={label}><input className={control} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></Field>
          ))}
          <div className="flex items-end"><Button type="submit">Record</Button></div>
        </form>
      )}
      {chart.vitals.map((row) => (
        <article key={row.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="text-mute">{when(row.recorded_at)}</div>
          <div className="mt-1">BP {row.systolic || '—'}/{row.diastolic || '—'} · Pulse {row.pulse || '—'} · Temp {row.temperature_c || '—'} · Weight {row.weight_kg || '—'} kg · Height {row.height_cm || '—'} cm</div>
        </article>
      ))}
      {!chart.vitals.length && <p className="text-sm text-mute">No vital signs yet.</p>}
    </div>
  );
}

function Prescriptions({ chart, organization, canWrite, onSave }) {
  const [item, setItem] = useState({ medicineName: '', dosage: '', route: 'oral', frequency: '', duration: '', refills: '0' });
  const settings = organization?.settings || {};
  const documents = settings.documents || {};
  const contact = [documents.prescriptionPhone || organization?.phone, documents.prescriptionEmail || organization?.email, documents.prescriptionAddress || organization?.address].filter(Boolean).join(' · ');
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); onSave({ items: [item] }); setItem({ medicineName: '', dosage: '', route: 'oral', frequency: '', duration: '', refills: '0' }); }}>
          <Field label="Medication"><input className={control} required value={item.medicineName} onChange={(event) => setItem({ ...item, medicineName: event.target.value })} /></Field>
          <Field label="Dosage"><input className={control} value={item.dosage} onChange={(event) => setItem({ ...item, dosage: event.target.value })} /></Field>
          <Field label="Route"><input className={control} value={item.route} onChange={(event) => setItem({ ...item, route: event.target.value })} /></Field>
          <Field label="Frequency"><input className={control} value={item.frequency} onChange={(event) => setItem({ ...item, frequency: event.target.value })} /></Field>
          <Field label="Duration"><input className={control} value={item.duration} onChange={(event) => setItem({ ...item, duration: event.target.value })} /></Field>
          <Field label="Refills"><input className={control} type="number" min="0" value={item.refills} onChange={(event) => setItem({ ...item, refills: event.target.value })} /></Field>
          <div className="md:col-span-3"><Button type="submit">Add prescription</Button></div>
        </form>
      )}
      {chart.prescriptions.map((script) => (
        <article key={script.id} className="rounded-3xl border border-line bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              {documents.header && <div className="text-sm">{documents.header}</div>}
              <div className="text-xs tracking-[0.18em] text-mute">{organization?.name || 'Linden'}</div>
              <div className="font-medium">{when(script.created_at)} · {script.doctor_name || 'Clinician'}</div>
              {contact && <div className="text-sm text-mute">{contact}</div>}
            </div>
            <Button tone="ghost" className="no-print" onClick={() => window.print()}>Print</Button>
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {(script.items || []).map((row) => (
              <li key={row.id}>{row.medicineName} · {row.dosage || '—'} · {row.route || '—'} · {row.frequency || '—'} · {row.duration || '—'} · refills {row.refills || 0}</li>
            ))}
          </ul>
          <p className="mt-4 border-t border-line pt-3 text-xs text-mute">{documents.footer || 'Dispensed under the clinic record. This copy is not a deletion of the original.'}</p>
        </article>
      ))}
      {!chart.prescriptions.length && <p className="text-sm text-mute">No prescriptions yet.</p>}
    </div>
  );
}

function Soap({ chart, canWrite, onDraft, onSignNew, onSign, onAmend }) {
  const blank = { subjective: '', objective: '', assessment: '', plan: '', diagnosis: '', treatmentPlan: '', procedureNote: '' };
  const [form, setForm] = useState(blank);
  const [amend, setAmend] = useState(null);
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4">
          {[['subjective', 'Subjective'], ['objective', 'Objective'], ['assessment', 'Assessment'], ['plan', 'Plan'], ['diagnosis', 'Diagnosis'], ['treatmentPlan', 'Treatment plan'], ['procedureNote', 'Procedure']].map(([key, label]) => (
            <Field key={key} label={label}><textarea className={control} rows={2} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></Field>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" tone="ghost" onClick={() => { onDraft(form); setForm(blank); }}>Save draft</Button>
            <Button type="button" onClick={() => { onSignNew(form); setForm(blank); }}>Sign note</Button>
          </div>
        </form>
      )}
      {chart.encounters.map((note) => (
        <article key={note.id} className="rounded-3xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-mute">{when(note.created_at)} · {note.doctor_name || 'Clinician'}</div>
            <Badge tone={statusTone(note.note_status)}>{note.note_status}</Badge>
          </div>
          <p className="mt-2 text-sm"><strong>S</strong> {note.subjective || '—'}</p>
          <p className="text-sm"><strong>O</strong> {note.objective || '—'}</p>
          <p className="text-sm"><strong>A</strong> {note.assessment || '—'}</p>
          <p className="text-sm"><strong>P</strong> {note.plan || '—'}</p>
          {note.diagnosis && <p className="mt-2 text-sm">Diagnosis · {note.diagnosis}</p>}
          {canWrite && note.note_status === 'draft' && <Button className="mt-3" onClick={() => onSign(note.id)}>Sign</Button>}
          {canWrite && note.note_status !== 'draft' && <button className="mt-3 text-sm text-moss" type="button" onClick={() => setAmend(amend === note.id ? null : note.id)}>Amend</button>}
          {amend === note.id && (
            <form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); onAmend(note.id, { reason: data.get('reason'), subjective: data.get('subjective') || note.subjective, objective: data.get('objective') || note.objective, assessment: data.get('assessment') || note.assessment, plan: data.get('plan') || note.plan, diagnosis: data.get('diagnosis') || note.diagnosis }); setAmend(null); }}>
              <input className={control} name="reason" required placeholder="Reason for the amendment" />
              <textarea className={control} name="assessment" rows={2} defaultValue={note.assessment || ''} />
              <textarea className={control} name="plan" rows={2} defaultValue={note.plan || ''} />
              <Button type="submit">Save amendment</Button>
            </form>
          )}
          {chart.amendments.filter((item) => item.encounter_id === note.id).map((item) => (
            <p key={item.id} className="mt-2 text-xs text-mute">Amended {when(item.created_at)} by {item.amended_by_name || 'a clinician'} · {item.reason}</p>
          ))}
        </article>
      ))}
      {!chart.encounters.length && <p className="text-sm text-mute">No consultation notes yet.</p>}
    </div>
  );
}

function Labs({ chart, tests, canOrder, canClinical, onOrder, onSpecimen, onAck, onCancel, onAuthorize }) {
  const [testId, setTestId] = useState('');
  return (
    <div className="space-y-4">
      {canOrder && (
        <form className="flex flex-wrap gap-2 rounded-3xl bg-white p-4" onSubmit={(event) => { event.preventDefault(); onOrder({ testIds: [testId] }); }}>
          <select className={`${control} max-w-sm`} required value={testId} onChange={(event) => setTestId(event.target.value)}>
            <option value="">Choose a test</option>
            {tests.map((test) => <option key={test.id} value={test.id}>{test.name}</option>)}
          </select>
          <Button type="submit">Order</Button>
        </form>
      )}
      {chart.labOrders.map((order) => (
        <article key={order.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>{when(order.ordered_at)} · {order.doctor_name || 'Clinician'} · {order.priority}</div>
            <Badge tone={statusTone(order.status)}>{titleCase(order.status)}</Badge>
          </div>
          {(order.items || []).map((item) => (
            <div key={item.id} className="mt-3 border-t border-line pt-3">
              <div className="font-medium">{item.name}</div>
              <div className="text-mute">Specimen {titleCase(item.specimenStatus)}{item.specimenLabel ? ` · ${item.specimenLabel}` : ''} · {item.resultValue || 'awaiting result'} {item.resultUnit || ''} {item.flag ? `· ${item.flag}` : ''}</div>
              {(item.refLow != null || item.refText) && <div className="text-mute">Range {item.refText || `${item.refLow} – ${item.refHigh}`}</div>}
              {item.critical && <div className="mt-1"><Badge tone="red">Critical</Badge> {item.acknowledgedAt ? <span className="ml-2 text-mute">Acknowledged {when(item.acknowledgedAt)}</span> : canClinical && <Button className="ml-2" onClick={() => onAck(item.id)}>Acknowledge</Button>}</div>}
              {canOrder && order.status !== 'cancelled' && <div className="mt-2 flex flex-wrap gap-2">
                <Button tone="ghost" onClick={() => onSpecimen(order.id, { itemId: item.id, status: 'labeled', label: `SP-${String(item.id).slice(0, 6)}` })}>Label</Button>
                <Button tone="ghost" onClick={() => onSpecimen(order.id, { itemId: item.id, status: 'collected' })}>Collect</Button>
                <Button tone="ghost" onClick={() => onSpecimen(order.id, { itemId: item.id, status: 'received' })}>Receive</Button>
                <Button tone="ghost" onClick={() => onSpecimen(order.id, { itemId: item.id, status: 'rejected', reason: 'Unsuitable specimen' })}>Reject</Button>
              </div>}
            </div>
          ))}
          {canClinical && order.status === 'ordered' && !order.authorized_at && <Button className="mt-3" tone="ghost" onClick={() => onAuthorize(order.id)}>Authorize</Button>}
          {canOrder && ['ordered', 'collected'].includes(order.status) && <Button className="mt-3 ml-2" tone="ghost" onClick={() => { const reason = window.prompt('Reason for cancellation'); if (reason) onCancel(order.id, reason); }}>Cancel order</Button>}
          {order.cancel_reason && <p className="mt-2 text-mute">Cancelled · {order.cancel_reason}</p>}
        </article>
      ))}
      {!chart.labOrders.length && <p className="text-sm text-mute">No laboratory orders yet.</p>}
    </div>
  );
}

function Plans({ chart, canWrite, onSave }) {
  const [form, setForm] = useState({ title: '', plan: '' });
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4" onSubmit={(event) => { event.preventDefault(); onSave(form); setForm({ title: '', plan: '' }); }}>
          <Field label="Title"><input className={control} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
          <Field label="Plan"><textarea className={control} rows={3} required value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} /></Field>
          <Button type="submit">Save plan</Button>
        </form>
      )}
      {chart.plans.map((plan) => (
        <article key={plan.id} className="rounded-3xl border border-line bg-white p-4">
          <div className="flex justify-between gap-2"><span className="font-medium">{plan.title}</span><Badge tone={statusTone(plan.status)}>{plan.status}</Badge></div>
          <p className="mt-2 text-sm">{plan.plan}</p>
          <p className="mt-1 text-xs text-mute">{when(plan.created_at)}</p>
        </article>
      ))}
      {!chart.plans.length && <p className="text-sm text-mute">No treatment plans yet.</p>}
    </div>
  );
}

function Procedures({ chart, canWrite, onSave }) {
  const [form, setForm] = useState({ procedure_name: '', performed_on: '', facility: '', notes: '' });
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
          <Field label="Procedure"><input className={control} required value={form.procedure_name} onChange={(event) => setForm({ ...form, procedure_name: event.target.value })} /></Field>
          <Field label="Date"><input className={control} type="date" value={form.performed_on} onChange={(event) => setForm({ ...form, performed_on: event.target.value })} /></Field>
          <Field label="Where"><input className={control} value={form.facility} onChange={(event) => setForm({ ...form, facility: event.target.value })} /></Field>
          <Field label="Notes"><input className={control} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          <Button type="submit">Record procedure</Button>
        </form>
      )}
      {chart.surgeries.map((row) => (
        <article key={row.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="font-medium">{row.procedure_name}</div>
          <div className="text-mute">{row.performed_on || 'Date not set'}{row.facility ? ` · ${row.facility}` : ''}</div>
          {row.notes && <p className="mt-1">{row.notes}</p>}
        </article>
      ))}
      {chart.encounters.filter((note) => note.procedure_note).map((note) => (
        <article key={`note-${note.id}`} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="text-mute">{when(note.created_at)} · from the consultation</div>
          <p className="mt-1">{note.procedure_note}</p>
        </article>
      ))}
      {!chart.surgeries.length && !chart.encounters.some((note) => note.procedure_note) && <p className="text-sm text-mute">No procedures yet.</p>}
    </div>
  );
}

function Referrals({ chart, canWrite, onSave }) {
  const [form, setForm] = useState({ referredTo: '', specialty: '', urgency: 'routine', reason: '' });
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
          <Field label="Provider"><input className={control} required value={form.referredTo} onChange={(event) => setForm({ ...form, referredTo: event.target.value })} /></Field>
          <Field label="Specialty"><input className={control} value={form.specialty} onChange={(event) => setForm({ ...form, specialty: event.target.value })} /></Field>
          <Field label="Urgency">
            <select className={control} value={form.urgency} onChange={(event) => setForm({ ...form, urgency: event.target.value })}>
              <option value="routine">Routine</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option>
            </select>
          </Field>
          <Field label="Reason"><input className={control} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} /></Field>
          <Button type="submit">Create referral</Button>
        </form>
      )}
      {chart.referrals.map((row) => (
        <article key={row.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="flex justify-between gap-2"><span className="font-medium">{row.referred_to}{row.specialty ? ` · ${row.specialty}` : ''}</span><Badge tone={statusTone(row.urgency)}>{row.urgency}</Badge></div>
          <p className="mt-1 text-mute">{row.reason || 'No reason recorded'} · {when(row.created_at)}</p>
        </article>
      ))}
      {!chart.referrals.length && <p className="text-sm text-mute">No referrals yet.</p>}
    </div>
  );
}

function FollowUps({ chart, canWrite, onSave }) {
  const [form, setForm] = useState({ scheduledOn: '', followType: 'review', notes: '' });
  return (
    <div className="space-y-4">
      {canWrite && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-3" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
          <Field label="Date"><input className={control} type="date" required value={form.scheduledOn} onChange={(event) => setForm({ ...form, scheduledOn: event.target.value })} /></Field>
          <Field label="Type"><input className={control} value={form.followType} onChange={(event) => setForm({ ...form, followType: event.target.value })} /></Field>
          <Field label="Notes"><input className={control} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          <Button type="submit">Schedule</Button>
        </form>
      )}
      {chart.followUps.map((row) => (
        <article key={row.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="flex justify-between gap-2"><span>{row.scheduled_on} · {row.follow_type}</span><Badge tone={statusTone(row.status)}>{row.status}</Badge></div>
          {row.notes && <p className="mt-1 text-mute">{row.notes}</p>}
        </article>
      ))}
      {!chart.followUps.length && <p className="text-sm text-mute">No follow-ups scheduled.</p>}
    </div>
  );
}

function Files({ chart, canAdmin, canClinical, onSave, onVerify, onReview }) {
  const [form, setForm] = useState({ title: '', category: 'document', file_url: '' });
  const clinicalFile = ['xray', 'report', 'imaging', 'lab', 'clinical'].includes(form.category);
  const allowed = clinicalFile ? canClinical : canAdmin;
  return (
    <div className="space-y-4">
      {allowed && (
        <form className="grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-3" onSubmit={(event) => { event.preventDefault(); onSave(form); setForm({ title: '', category: 'document', file_url: '' }); }}>
          <Field label="Title"><input className={control} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
          <Field label="Type">
            <select className={control} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              <option value="document">Document</option><option value="report">Report</option><option value="xray">X-ray</option><option value="imaging">Imaging</option><option value="lab">Lab</option>
            </select>
          </Field>
          <Field label="File link"><input className={control} value={form.file_url} onChange={(event) => setForm({ ...form, file_url: event.target.value })} /></Field>
          <Button type="submit">Attach</Button>
        </form>
      )}
      {chart.documents.map((file) => (
        <article key={file.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="font-medium">{file.title}</div>
          <div className="text-mute">{file.category} · {when(file.created_at)}</div>
          {file.file_url && <a className="text-moss" href={file.file_url}>Open file</a>}
        </article>
      ))}
      {chart.access.imaging && chart.imaging.map((study) => (
        <article key={study.id} className="rounded-3xl border border-line bg-white p-4 text-sm">
          <div className="flex justify-between gap-2"><span className="font-medium">{study.study_name} · {study.modality}</span><Badge tone={statusTone(study.status)}>{titleCase(study.status)}</Badge></div>
          <p className="mt-1 text-mute">{when(study.ordered_at)} · {study.doctor_name || 'Clinician'}</p>
          {study.report && <p className="mt-2">{study.report}</p>}
          <p className="mt-1 text-xs text-mute">{study.verified_at ? `Verified ${when(study.verified_at)}` : 'Not verified'}{study.reviewed_at ? ` · reviewed ${when(study.reviewed_at)}` : ''}</p>
          {canClinical && study.report && !study.verified_at && <Button className="mt-2" tone="ghost" onClick={() => onVerify(study.id)}>Verify report</Button>}
          {canClinical && study.report && !study.reviewed_at && <Button className="mt-2 ml-2" tone="ghost" onClick={() => onReview(study.id)}>Clinician review</Button>}
        </article>
      ))}
      {!chart.documents.length && !(chart.imaging || []).length && <p className="text-sm text-mute">No files attached.</p>}
    </div>
  );
}

function Timeline({ chart }) {
  const events = [
    ...chart.appointments.map((row) => ({ id: row.id, at: row.starts_at, label: `Visit · ${titleCase(row.status)} · ${row.doctor_name || 'Unassigned'}` })),
    ...chart.encounters.map((row) => ({ id: row.id, at: row.created_at, label: `Note · ${row.diagnosis || row.note_status}` })),
    ...chart.labOrders.map((row) => ({ id: row.id, at: row.ordered_at, label: `Lab · ${row.status}` })),
    ...(chart.imaging || []).map((row) => ({ id: row.id, at: row.ordered_at, label: `Imaging · ${row.study_name}` }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  return (
    <Card title="Visit timeline">
      {events.map((event) => (
        <div key={`${event.label}-${event.id}`} className="flex justify-between gap-3 border-b border-line py-2 text-sm">
          <span>{event.label}</span>
          <span className="text-mute">{when(event.at)}</span>
        </div>
      ))}
      {!events.length && <p className="text-sm text-mute">No visits yet.</p>}
    </Card>
  );
}
