import { useEffect, useState } from 'react';
import { api, money } from '../lib/api';
import { Button, Field, Modal, control } from './ui';

const STEPS = ['Patient', 'Date and time', 'Doctor', 'Type', 'Notes', 'Confirm'];
const TYPES = [
  ['consultation', 'Consultation', 30],
  ['follow_up', 'Follow-up', 15],
  ['procedure', 'Procedure', 45]
];

function SystemNote({ title, children }) {
  return (
    <aside className="rounded-3xl bg-moss/10 p-4 text-sm">
      <div className="font-medium text-moss">{title}</div>
      <div className="mt-2 space-y-1 text-ink">{children}</div>
    </aside>
  );
}

export default function AppointmentBooking({ patients, initialDate, onClose, onSaved }) {
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState('');
  const [prep, setPrep] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);
  const [form, setForm] = useState({
    patientId: '',
    date: initialDate,
    time: '',
    doctorId: '',
    appointmentType: 'consultation',
    durationMinutes: 20,
    visitType: 'in_person',
    notes: '',
    repeatEvery: 'none',
    repeatCount: 2
  });

  useEffect(() => {
    if (step !== 3) return;
    const suggested = TYPES.find((item) => item[0] === form.appointmentType)?.[2];
    if (!suggested) return;
    setForm((current) => (current.durationMinutes === suggested ? current : { ...current, durationMinutes: suggested }));
  }, [step, form.appointmentType]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (form.patientId) params.set('patientId', form.patientId);
    if (form.date) params.set('date', form.date);
    params.set('duration', String(step >= 3 ? form.durationMinutes : 20));
    let active = true;
    api(`/api/appointments/prepare?${params}`)
      .then((data) => { if (active) setPrep(data); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [form.patientId, form.date, form.durationMinutes, step]);

  const matches = patients.filter((patient) => `${patient.first_name} ${patient.last_name} ${patient.mrn}`.toLowerCase().includes(query.trim().toLowerCase()));
  const slot = prep?.slots?.find((item) => item.time === form.time);
  const chosenDoctor = prep?.doctors?.find((doctor) => doctor.id === form.doctorId);
  const doctorOffer = slot?.doctors?.find((doctor) => doctor.id === form.doctorId);
  const typeLabel = TYPES.find((item) => item[0] === form.appointmentType)?.[1] || 'Consultation';

  function doctorNote(doctor) {
    if (doctor.onLeave) return 'On leave';
    if (!doctor.working) return doctor.windows?.length ? 'Not available' : 'Not scheduled this day';
    const offer = slot?.doctors?.find((item) => item.id === doctor.id);
    if (!form.time) return `Working ${doctor.windows.join(', ')}`;
    if (!offer?.free) return 'Already booked for that time';
    return 'Free, no conflict';
  }

  function canContinue() {
    if (step === 0) return Boolean(form.patientId);
    if (step === 1) return Boolean(form.date && form.time);
    if (step === 2) return Boolean(form.doctorId && doctorOffer?.free);
    if (step >= 3) return Boolean(doctorOffer?.free);
    return true;
  }

  async function confirm() {
    setError('');
    setSaving(true);
    try {
      const result = await api('/api/appointments', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          doctorId: form.doctorId,
          startsAt: new Date(`${form.date}T${form.time}:00+04:00`).toISOString(),
          durationMinutes: form.durationMinutes,
          appointmentType: form.appointmentType,
          visitType: form.visitType,
          notes: form.notes,
          repeatEvery: form.repeatEvery === 'none' ? undefined : form.repeatEvery,
          repeatCount: form.repeatEvery === 'none' ? 1 : Number(form.repeatCount)
        }
      });
      setDone(result.notices);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const patient = prep?.patient;

  return (
    <Modal title="Add appointment" wide onClose={onClose}>
      {!done && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {STEPS.map((label, index) => (
            <span key={label} className={`rounded-full px-2.5 py-1 ${index === step ? 'bg-moss text-white' : 'bg-sand text-mute'}`}>{index + 1}. {label}</span>
          ))}
        </div>
      )}
      {error && <p className="mb-3 text-sm text-red-800">{error}</p>}
      {done ? (
        <div className="space-y-4">
          <SystemNote title="Notifications sent">
            <p>The appointment is on {done.doctor ? `${done.doctor}'s` : 'the'} schedule.</p>
            <p>{done.email ? `Email and SMS are queued for ${done.patient}.` : `${done.patient} has no email on file. SMS is queued.`}</p>
            <p>{done.doctor ? `${done.doctor} was notified.` : 'No doctor was assigned.'}</p>
            <p>{done.desk?.length ? `Front desk notified: ${done.desk.join(', ')}.` : 'No other front-desk account was notified.'}</p>
          </SystemNote>
          <Button onClick={onSaved}>Done</Button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="space-y-3">
            {step === 0 && (
              <>
                <Field label="Patient">
                  <input className={control} placeholder="Search by name or MRN" value={query} onChange={(event) => setQuery(event.target.value)} />
                </Field>
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {matches.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`block w-full rounded-2xl px-3 py-2 text-left text-sm ${form.patientId === item.id ? 'bg-moss text-white' : 'bg-white hover:bg-sand'}`}
                      onClick={() => setForm((current) => ({ ...current, patientId: item.id }))}
                    >
                      {item.first_name} {item.last_name} <span className={form.patientId === item.id ? 'text-white/80' : 'text-mute'}>{item.mrn}</span>
                    </button>
                  ))}
                  {!matches.length && <p className="text-sm text-mute">No matching patient.</p>}
                </div>
              </>
            )}
            {step === 1 && (
              <>
                <Field label="Date">
                  <input className={control} type="date" required value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, time: '', doctorId: '' }))} />
                </Field>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {(prep?.slots || []).map((item) => {
                    const free = item.doctors.filter((doctor) => doctor.free).length;
                    return (
                      <button
                        key={item.time}
                        type="button"
                        disabled={!free}
                        className={`rounded-2xl px-2 py-2 text-sm ${form.time === item.time ? 'bg-moss text-white' : 'bg-white'} disabled:opacity-40`}
                        onClick={() => setForm((current) => ({ ...current, time: item.time, doctorId: '' }))}
                      >
                        <div>{item.time}</div>
                        <div className={`text-xs ${form.time === item.time ? 'text-white/80' : 'text-mute'}`}>{free} free</div>
                      </button>
                    );
                  })}
                </div>
                {prep && !prep.slots.length && <p className="text-sm text-mute">No doctor is working at this clinic that day.</p>}
              </>
            )}
            {step === 2 && (
              <div className="space-y-2">
                {(prep?.doctors || []).map((doctor) => {
                  const note = doctorNote(doctor);
                  const free = note === 'Free, no conflict';
                  return (
                    <button
                      key={doctor.id}
                      type="button"
                      disabled={!free}
                      className={`block w-full rounded-2xl px-3 py-2 text-left text-sm ${form.doctorId === doctor.id ? 'bg-moss text-white' : 'bg-white'} disabled:opacity-50`}
                      onClick={() => setForm((current) => ({ ...current, doctorId: doctor.id }))}
                    >
                      <div>{doctor.name}</div>
                      <div className={`text-xs ${form.doctorId === doctor.id ? 'text-white/80' : 'text-mute'}`}>{note}</div>
                    </button>
                  );
                })}
                {prep && !prep.doctors.length && <p className="text-sm text-mute">No doctors are assigned to this clinic.</p>}
              </div>
            )}
            {step === 3 && (
              <>
                <div className="grid gap-2">
                  {TYPES.map(([value, label, minutes]) => (
                    <button
                      key={value}
                      type="button"
                      className={`rounded-2xl px-3 py-2 text-left text-sm ${form.appointmentType === value ? 'bg-moss text-white' : 'bg-white'}`}
                      onClick={() => setForm((current) => ({ ...current, appointmentType: value, durationMinutes: minutes }))}
                    >
                      <div>{label}</div>
                      <div className={`text-xs ${form.appointmentType === value ? 'text-white/80' : 'text-mute'}`}>Suggested {minutes} minutes</div>
                    </button>
                  ))}
                </div>
                <Field label="Duration">
                  <select className={control} value={form.durationMinutes} onChange={(event) => setForm((current) => ({ ...current, durationMinutes: Number(event.target.value) }))}>
                    {[15, 20, 30, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                  </select>
                </Field>
                <Field label="Attendance">
                  <select className={control} value={form.visitType} onChange={(event) => setForm((current) => ({ ...current, visitType: event.target.value }))}>
                    <option value="in_person">In person</option>
                    <option value="telemedicine">Telemedicine</option>
                  </select>
                </Field>
                {form.doctorId && doctorOffer && !doctorOffer.free && (
                  <p className="text-sm text-red-800">A {form.durationMinutes}-minute visit does not fit {form.time}. Choose another time or a shorter duration.</p>
                )}
              </>
            )}
            {step === 4 && (
              <Field label="Notes">
                <textarea className={control} rows={4} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional" />
              </Field>
            )}
            {step === 5 && patient && (
              <div className="space-y-2 text-sm">
                <p><span className="text-mute">Patient</span> {patient.firstName} {patient.lastName} · {patient.mrn}</p>
                <p><span className="text-mute">When</span> {form.date} {form.time} · {form.durationMinutes} min</p>
                <p><span className="text-mute">Doctor</span> {chosenDoctor?.name} · {typeLabel} · {form.visitType === 'telemedicine' ? 'Telemedicine' : 'In person'}</p>
                <p><span className="text-mute">Notes</span> {form.notes.trim() || 'None'}</p>
                <Field label="Repeat">
                  <select className={control} value={form.repeatEvery} onChange={(event) => setForm((current) => ({ ...current, repeatEvery: event.target.value }))}>
                    <option value="none">Does not repeat</option>
                    <option value="week">Weekly</option>
                    <option value="month">Monthly</option>
                  </select>
                </Field>
                {form.repeatEvery !== 'none' && (
                  <Field label="How many visits">
                    <input className={control} type="number" min="2" max="12" value={form.repeatCount} onChange={(event) => setForm((current) => ({ ...current, repeatCount: Number(event.target.value) }))} />
                  </Field>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              {step > 0 && <Button tone="ghost" type="button" onClick={() => setStep((value) => value - 1)}>Back</Button>}
              {step < 5 && step !== 3 && <Button type="button" disabled={!canContinue()} onClick={() => setStep((value) => value + 1)}>Continue</Button>}
              {step === 3 && (
                <>
                  <Button type="button" disabled={!canContinue()} onClick={() => setStep(4)}>Add notes</Button>
                  <Button tone="ghost" type="button" disabled={!canContinue()} onClick={() => setStep(5)}>Skip notes</Button>
                </>
              )}
              {step === 5 && <Button type="button" disabled={saving || !canContinue()} onClick={confirm}>{saving ? 'Saving…' : 'Confirm appointment'}</Button>}
            </div>
          </div>
          <div className="space-y-3">
            {step === 0 && (
              <SystemNote title="System checks">
                {!patient && <p>Outstanding balance and insurance appear after a patient is selected.</p>}
                {patient && (
                  <>
                    <p>Outstanding balance {money(patient.outstanding)}{patient.openInvoices ? ` across ${patient.openInvoices} open ${patient.openInvoices === 1 ? 'invoice' : 'invoices'}` : ''}.</p>
                    {patient.insurance?.length
                      ? patient.insurance.map((cover) => <p key={cover.member_number}>{cover.insurer} · {cover.plan} · {cover.member_number}{cover.valid_until ? ` until ${cover.valid_until}` : ''}</p>)
                      : <p>No active insurance on file.</p>}
                  </>
                )}
              </SystemNote>
            )}
            {step === 1 && (
              <SystemNote title="System shows">
                <p>Open times follow each doctor's working hours, leave, and visits already on the schedule.</p>
                <p>{prep?.slots?.length ? `${prep.slots.length} slots on ${form.date}.` : 'Choose a date to see slots.'}</p>
              </SystemNote>
            )}
            {step === 2 && (
              <SystemNote title="System validates">
                <p>A doctor can be chosen when they are working and the time does not overlap another visit.</p>
                {chosenDoctor && <p>{chosenDoctor.name}: {doctorNote(chosenDoctor)}.</p>}
              </SystemNote>
            )}
            {step === 3 && (
              <SystemNote title="System suggests">
                <p>Consultation 30 minutes, follow-up 15, procedure 45. The duration can be changed.</p>
                <p>This visit is set to {form.durationMinutes} minutes.</p>
              </SystemNote>
            )}
            {step === 4 && (
              <SystemNote title="Optional step">
                <p>Notes can be left blank. Skip them to confirm the appointment.</p>
              </SystemNote>
            )}
            {step === 5 && (
              <SystemNote title="System actions">
                <p>Creates the appointment record.</p>
                <p>{patient?.email ? `Queues email to ${patient.email} and SMS.` : 'Queues SMS. No email is on file.'}</p>
                <p>Adds the visit to {chosenDoctor?.name || 'the doctor'}'s schedule.</p>
                <p>Notifies the doctor and the front desk.</p>
              </SystemNote>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
