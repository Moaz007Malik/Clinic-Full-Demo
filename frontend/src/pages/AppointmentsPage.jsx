import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, dayStamp, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, control, statusTone } from '../components/ui';
import AppointmentBooking from '../components/AppointmentBooking';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TYPE_LABEL = { consultation: 'Consultation', follow_up: 'Follow-up', procedure: 'Procedure' };

function muscatDay(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function monthBounds(cursor) {
  const [year, month] = cursor.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (value) => String(value).padStart(2, '0');
  return { year, month, last, from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(last)}` };
}

function muscatInput(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(value));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

function minutesBetween(start, end) {
  return Math.max(10, Math.round((new Date(end) - new Date(start)) / 60000) || 20);
}

export default function AppointmentsPage() {
  const { clinicId } = useOutletContext();
  const { can, organizationId } = useAuth();
  const today = dayStamp();
  const [cursor, setCursor] = useState(today.slice(0, 7));
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [rows, setRows] = useState([]);
  const [queue, setQueue] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const bounds = monthBounds(cursor);

  function load() {
    const params = new URLSearchParams({ from: bounds.from, to: bounds.to });
    if (status) params.set('status', status);
    if (doctorId) params.set('doctorId', doctorId);
    api(`/api/appointments?${params}`).then((data) => setRows(data.appointments)).catch((err) => setError(err.message));
    api('/api/appointments/queue').then((data) => setQueue(data.queue)).catch(() => {});
  }

  useEffect(() => { load(); }, [cursor, status, doctorId, clinicId, organizationId]);
  useEffect(() => {
    if (!can('patients.read')) return;
    api('/api/patients').then((data) => setPatients(data.patients)).catch(() => {});
    api('/api/staff').then((data) => setDoctors((data.staff || []).filter((person) => person.role_key === 'doctor'))).catch(() => {});
  }, [clinicId, organizationId]);

  const counts = useMemo(() => {
    const map = {};
    rows.forEach((visit) => {
      const day = muscatDay(visit.starts_at);
      map[day] = (map[day] || 0) + 1;
    });
    return map;
  }, [rows]);

  const dayRows = rows.filter((visit) => muscatDay(visit.starts_at) === date);

  async function saveEdit(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/appointments/${editing.id}`, {
        method: 'PATCH',
        body: {
          startsAt: new Date(`${editing.startsAt}:00+04:00`).toISOString(),
          doctorId: editing.doctorId,
          visitType: editing.visitType,
          appointmentType: editing.appointmentType,
          reason: editing.reason,
          durationMinutes: Number(editing.durationMinutes),
          status: editing.status
        }
      });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function update(id, next) {
    setError('');
    try {
      await api(`/api/appointments/${id}`, { method: 'PATCH', body: { status: next } });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function shiftMonth(step) {
    const [year, month] = cursor.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1 + step, 1));
    const value = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
    setCursor(value);
    setDate(`${value}-01`);
  }

  const firstWeekday = new Date(Date.UTC(bounds.year, bounds.month - 1, 1)).getUTCDay();
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: bounds.last }, (_, index) => index + 1)];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Appointments</h1>
          <p className="text-mute">Pick a day, then add an appointment. Times are Muscat.</p>
        </div>
        {can('appointments.write') && <Button onClick={() => setOpen(true)}>Add appointment</Button>}
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <section className="rounded-3xl border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" className="rounded-full px-2 py-1 text-sm" onClick={() => shiftMonth(-1)}>Prev</button>
            <div className="font-medium">{new Date(Date.UTC(bounds.year, bounds.month - 1, 1)).toLocaleString('en-OM', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div>
            <button type="button" className="rounded-full px-2 py-1 text-sm" onClick={() => shiftMonth(1)}>Next</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-mute">
            {WEEKDAYS.map((day) => <div key={day}>{day}</div>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (!day) return <div key={`empty-${index}`} />;
              const stamp = `${bounds.from.slice(0, 8)}${String(day).padStart(2, '0')}`;
              const selected = stamp === date;
              return (
                <button
                  key={stamp}
                  type="button"
                  className={`flex h-10 flex-col items-center justify-center rounded-2xl text-sm ${selected ? 'bg-moss text-white' : stamp === today ? 'ring-1 ring-moss' : 'hover:bg-sand'}`}
                  onClick={() => setDate(stamp)}
                >
                  {day}
                  {counts[stamp] ? <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${selected ? 'bg-white' : 'bg-copper'}`} /> : null}
                </button>
              );
            })}
          </div>
          <div className="mt-4 grid gap-2">
            <select className={control} value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
              <option value="">All providers</option>
              {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>)}
            </select>
            <select className={control} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {['scheduled', 'confirmed', 'checked_in', 'in_consult', 'completed', 'no_show', 'cancelled', 'left', 'redirected'].map((item) => (
                <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>
              ))}
            </select>
          </div>
        </section>
        <div className="space-y-3">
          <div className="text-sm text-mute">{dayRows.length} visit{dayRows.length === 1 ? '' : 's'} on {date}</div>
          {dayRows.map((visit) => (
            <article key={visit.id} className="rounded-3xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{visit.first_name} {visit.last_name} <span className="text-mute">{visit.mrn}</span></div>
                  <div className="text-sm text-mute">{TYPE_LABEL[visit.appointment_type] || 'Consultation'} · {when(visit.starts_at)} · {minutesBetween(visit.starts_at, visit.ends_at)} min · {visit.doctor_name || 'Unassigned'} · {visit.visit_type.replaceAll('_', ' ')}</div>
                  <div className="text-sm">{visit.reason}</div>
                  <div className="text-xs text-mute">{visit.patient_email ? 'Email reminder queued' : 'No email on file'}</div>
                </div>
                <Badge tone={statusTone(visit.status)}>{visit.token_number ? `Token ${visit.token_number} · ` : ''}{visit.status.replaceAll('_', ' ')}</Badge>
              </div>
              {can('appointments.write') && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button tone="ghost" onClick={() => setEditing({
                    id: visit.id,
                    startsAt: muscatInput(visit.starts_at),
                    doctorId: visit.doctor_id || '',
                    visitType: visit.visit_type,
                    appointmentType: visit.appointment_type || 'consultation',
                    reason: visit.reason || '',
                    durationMinutes: minutesBetween(visit.starts_at, visit.ends_at),
                    status: visit.status
                  })}>Edit</Button>
                  {['completed', 'no_show', 'cancelled'].map((next) => (
                    <button key={next} className="rounded-full bg-sand px-3 py-1 text-xs" type="button" onClick={() => update(visit.id, next)}>{next.replaceAll('_', ' ')}</button>
                  ))}
                  {['confirmed', 'checked_in', 'in_consult'].includes(visit.status) || ['scheduled', 'confirmed'].includes(visit.status) ? (
                    <>
                      {['scheduled', 'confirmed'].includes(visit.status) && <button className="rounded-full bg-sand px-3 py-1 text-xs" type="button" onClick={() => update(visit.id, 'checked_in')}>Check in</button>}
                      {visit.status === 'checked_in' && <button className="rounded-full bg-sand px-3 py-1 text-xs" type="button" onClick={() => update(visit.id, 'in_consult')}>Start</button>}
                    </>
                  ) : null}
                </div>
              )}
            </article>
          ))}
          {!dayRows.length && <p className="text-mute">No visits on this date.</p>}
          <section className="rounded-3xl bg-moss-deep p-4 text-sand">
            <h2 className="font-display text-2xl text-white">Queue</h2>
            {queue.map((item) => (
              <div key={item.id} className="mt-3 flex justify-between text-sm">
                <span>{item.token_number ? `#${item.token_number}` : '—'} {item.first_name}</span>
                <span>{item.queue_status}</span>
              </div>
            ))}
            {!queue.length && <p className="mt-2 text-sm text-sand/70">Nobody is waiting.</p>}
          </section>
        </div>
      </div>
      {open && (
        <AppointmentBooking
          patients={patients}
          initialDate={date}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); load(); }}
        />
      )}
      {editing && (
        <Modal title="Edit visit" onClose={() => setEditing(null)}>
          <form className="grid gap-3" onSubmit={saveEdit}>
            <Field label="Provider">
              <select className={control} value={editing.doctorId} onChange={(event) => setEditing({ ...editing, doctorId: event.target.value })}>
                <option value="">Unassigned</option>
                {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>)}
              </select>
            </Field>
            <Field label="Date and time (Muscat)"><input className={control} type="datetime-local" required value={editing.startsAt} onChange={(event) => setEditing({ ...editing, startsAt: event.target.value })} /></Field>
            <Field label="Duration">
              <select className={control} value={editing.durationMinutes} onChange={(event) => setEditing({ ...editing, durationMinutes: Number(event.target.value) })}>
                {[15, 20, 30, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
              </select>
            </Field>
            <Field label="Appointment type">
              <select className={control} value={editing.appointmentType} onChange={(event) => setEditing({ ...editing, appointmentType: event.target.value })}>
                <option value="consultation">Consultation</option>
                <option value="follow_up">Follow-up</option>
                <option value="procedure">Procedure</option>
              </select>
            </Field>
            <Field label="Attendance">
              <select className={control} value={editing.visitType} onChange={(event) => setEditing({ ...editing, visitType: event.target.value })}>
                <option value="in_person">In person</option>
                <option value="walk_in">Walk-in</option>
                <option value="telemedicine">Telemedicine</option>
              </select>
            </Field>
            <Field label="Status">
              <select className={control} value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value })}>
                {['scheduled', 'completed', 'cancelled', 'no_show'].map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
              </select>
            </Field>
            <Field label="Reason"><input className={control} value={editing.reason} onChange={(event) => setEditing({ ...editing, reason: event.target.value })} /></Field>
            <Button type="submit">Save changes</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
