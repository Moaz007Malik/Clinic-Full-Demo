import { useEffect, useState } from 'react';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, Modal, control } from './ui';

const STEPS = [
  'Queue', 'Record', 'History', 'Vitals', 'Exam', 'SOAP', 'Diagnosis',
  'Orders', 'Prescription', 'Follow-up', 'Finalize', 'Complete', 'Invoice'
];
const OPTIONAL = new Set([7, 8, 9, 12]);

function SystemNote({ title, children }) {
  return (
    <aside className="rounded-3xl bg-moss/10 p-4 text-sm">
      <div className="font-medium text-moss">{title}</div>
      <div className="mt-2 space-y-1 text-ink">{children}</div>
    </aside>
  );
}

export default function EncounterWizard({ onClose, onSaved }) {
  const { can } = useAuth();
  const [step, setStep] = useState(0);
  const [prep, setPrep] = useState(null);
  const [chart, setChart] = useState(null);
  const [visit, setVisit] = useState(null);
  const [encounter, setEncounter] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [vitals, setVitals] = useState({ systolic: '', diastolic: '', pulse: '', temperature: '', spo2: '', respiratoryRate: '', weight: '', height: '' });
  const [note, setNote] = useState({ symptoms: '', subjective: '', objective: '', assessment: '', plan: '', diagnosis: '' });
  const [testIds, setTestIds] = useState([]);
  const [study, setStudy] = useState('');
  const [rx, setRx] = useState({ medicineName: '', dosage: '', frequency: '', duration: '' });
  const [followOn, setFollowOn] = useState('');
  const [followNote, setFollowNote] = useState('');
  const [extras, setExtras] = useState({ orders: null, prescription: null, followUp: null, invoice: null, completed: false });

  useEffect(() => {
    api('/api/encounters/prepare').then(setPrep).catch((err) => setError(err.message));
  }, []);

  const queue = prep?.queue || [];
  const next = queue[0] || null;

  function choose(item, index) {
    if (index !== 0) return;
    setVisit(item);
    setError('');
  }

  async function createRecord() {
    setSaving(true);
    setError('');
    try {
      if (visit.draft_id) {
        const data = await api(`/api/encounters?patientId=${visit.patient_id}`);
        const draft = (data.encounters || []).find((row) => row.id === visit.draft_id);
        if (!draft) throw new Error('The open encounter for this visit could not be loaded.');
        setEncounter(draft);
        setNote({
          symptoms: draft.symptoms || '',
          subjective: draft.subjective || '',
          objective: draft.objective || '',
          assessment: draft.assessment || '',
          plan: draft.plan || '',
          diagnosis: draft.diagnosis || ''
        });
      } else {
        const data = await api('/api/encounters', {
          method: 'POST',
          body: {
            patientId: visit.patient_id,
            appointmentId: visit.id,
            doctorId: visit.doctor_id,
            sign: false
          }
        });
        setEncounter(data.encounter);
      }
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function loadHistory() {
    if (chart?.patient?.id === visit.patient_id) {
      setStep(3);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/patients/${visit.patient_id}/chart`);
      setChart(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveVitals() {
    if (!vitals.systolic || !vitals.diastolic) {
      setError('Record the blood pressure before continuing.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api('/api/vitals', { method: 'POST', body: { ...vitals, patientId: visit.patient_id, encounterId: encounter.id } });
      setStep(4);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveExam() {
    if (note.objective.trim().length < 3) {
      setError('Write the examination findings.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/encounters/${encounter.id}`, {
        method: 'PATCH',
        body: { objective: note.objective, symptoms: note.symptoms }
      });
      setEncounter(data.encounter);
      setStep(5);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveSoap() {
    if (note.subjective.trim().length < 3 || note.assessment.trim().length < 3 || note.plan.trim().length < 3) {
      setError('Subjective, assessment, and plan are each required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/encounters/${encounter.id}`, {
        method: 'PATCH',
        body: { subjective: note.subjective, objective: note.objective, assessment: note.assessment, plan: note.plan }
      });
      setEncounter(data.encounter);
      setStep(6);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveDiagnosis() {
    if (note.diagnosis.trim().length < 3) {
      setError('Assign a diagnosis.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/encounters/${encounter.id}`, {
        method: 'PATCH',
        body: { diagnosis: note.diagnosis }
      });
      setEncounter(data.encounter);
      setStep(7);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function placeOrders() {
    if (!testIds.length && !study.trim()) {
      setError('Choose a test or name an imaging study, or skip this step.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const placed = [];
      if (testIds.length) {
        const data = await api('/api/lab/orders', {
          method: 'POST',
          body: { patientId: visit.patient_id, doctorId: visit.doctor_id, encounterId: encounter.id, testIds }
        });
        placed.push(`Lab order ${data.order.id.slice(0, 8)}`);
      }
      if (study.trim() && can('imaging.write')) {
        const data = await api('/api/imaging', {
          method: 'POST',
          body: { patientId: visit.patient_id, doctorId: visit.doctor_id, studyName: study.trim(), modality: 'other', clinicalInfo: note.diagnosis }
        });
        placed.push(data.order.study_name);
      }
      setExtras((current) => ({ ...current, orders: placed.join(' · ') }));
      setStep(8);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function prescribe() {
    if (!rx.medicineName.trim()) {
      setError('Name the medicine, or skip this step.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api('/api/prescriptions', {
        method: 'POST',
        body: {
          patientId: visit.patient_id,
          encounterId: encounter.id,
          items: [{ medicineName: rx.medicineName.trim(), dosage: rx.dosage, frequency: rx.frequency, duration: rx.duration }]
        }
      });
      setExtras((current) => ({ ...current, prescription: data.prescription.id }));
      setStep(9);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function scheduleFollowUp() {
    if (!followOn) {
      setError('Choose a follow-up date, or skip this step.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api('/api/follow-ups', {
        method: 'POST',
        body: { patientId: visit.patient_id, encounterId: encounter.id, scheduledOn: followOn, notes: followNote, followType: 'review' }
      });
      await api(`/api/encounters/${encounter.id}`, { method: 'PATCH', body: { followUpOn: followOn } });
      setExtras((current) => ({ ...current, followUp: data.followUp.scheduled_on }));
      setStep(10);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function finalize() {
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/encounters/${encounter.id}/sign`, { method: 'POST', body: { completeVisit: false } });
      setEncounter(data.encounter);
      setStep(11);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function completeVisit() {
    setSaving(true);
    setError('');
    try {
      const data = await api(`/api/encounters/${encounter.id}/complete`, { method: 'POST', body: {} });
      setExtras((current) => ({ ...current, completed: true, appointment: data.appointment }));
      onSaved();
      setStep(12);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function generateInvoice() {
    const service = prep?.consultation;
    if (!service) {
      setError('This clinic has no consultation price to bill.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await api('/api/invoices', {
        method: 'POST',
        body: {
          patientId: visit.patient_id,
          doctorId: visit.doctor_id,
          category: 'consultation',
          taxRate: prep.taxRate,
          notes: `Encounter ${encounter.id}`,
          lines: [{ description: service.name, kind: 'service', quantity: 1, unitPrice: service.price }]
        }
      });
      setExtras((current) => ({ ...current, invoice: data.invoice }));
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function skip() {
    setError('');
    setStep((value) => value + 1);
  }

  return (
    <Modal title="Patient encounter" wide onClose={onClose}>
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        {STEPS.map((label, index) => (
          <span key={label} className={`rounded-full px-2.5 py-1 ${index === step ? 'bg-moss text-white' : OPTIONAL.has(index) ? 'border border-dashed border-line text-mute' : 'bg-sand text-mute'}`}>
            {index + 1}. {label}
          </span>
        ))}
      </div>
      {error && <p className="mb-3 text-sm text-red-800">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-3">
          {step === 0 && (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {queue.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={index !== 0}
                  className={`block w-full rounded-2xl px-3 py-2 text-left text-sm ${visit?.id === item.id ? 'bg-moss text-white' : 'bg-white'} disabled:opacity-60`}
                  onClick={() => choose(item, index)}
                >
                  <div className="font-medium">{index + 1}. {item.first_name} {item.last_name} · {item.mrn}</div>
                  <div className={visit?.id === item.id ? 'text-white/80' : 'text-mute'}>
                    {when(item.starts_at)} · {item.doctor_name || 'Unassigned'} · {item.queue_status}
                    {index === 0 ? '' : ' · later in the queue'}
                  </div>
                </button>
              ))}
              {!queue.length && <p className="text-sm text-mute">Nobody is waiting in today’s queue.</p>}
            </div>
          )}
          {step === 1 && visit && (
            <div className="rounded-3xl bg-white p-4 text-sm">
              <div className="font-medium">{visit.first_name} {visit.last_name} · {visit.mrn}</div>
              <p className="mt-1 text-mute">{when(visit.starts_at)} · {visit.reason || visit.appointment_type}</p>
              <p className="mt-2">{visit.draft_id ? 'An encounter record is already open for this visit.' : 'Creating the record moves this patient into the consultation.'}</p>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-2 text-sm">
              {!chart && <p className="text-mute">Open the chart to review allergies, conditions, and earlier notes.</p>}
              {chart && (
                <>
                  <p><strong>Allergies.</strong> {chart.allergies.length ? chart.allergies.map((row) => `${row.substance} (${row.severity})`).join(', ') : 'None on file.'}</p>
                  <p><strong>Conditions.</strong> {chart.conditions.length ? chart.conditions.map((row) => row.name).join(', ') : 'None on file.'}</p>
                  <p><strong>Earlier notes.</strong> {chart.encounters.length ? chart.encounters.slice(0, 3).map((row) => row.diagnosis || row.note_status).join(' · ') : 'This is the first note.'}</p>
                  <p><strong>Last vitals.</strong> {chart.vitals[0] ? `${chart.vitals[0].systolic || '—'}/${chart.vitals[0].diastolic || '—'} · pulse ${chart.vitals[0].pulse || '—'}` : 'None recorded.'}</p>
                </>
              )}
            </div>
          )}
          {step === 3 && (
            <div className="grid grid-cols-2 gap-2">
              {[
                ['systolic', 'Systolic'], ['diastolic', 'Diastolic'], ['pulse', 'Pulse'], ['temperature', 'Temperature °C'],
                ['spo2', 'SpO2'], ['respiratoryRate', 'Respiratory rate'], ['weight', 'Weight kg'], ['height', 'Height cm']
              ].map(([key, label]) => (
                <Field key={key} label={label}>
                  <input className={control} inputMode="decimal" value={vitals[key]} onChange={(event) => setVitals((current) => ({ ...current, [key]: event.target.value }))} />
                </Field>
              ))}
            </div>
          )}
          {step === 4 && (
            <>
              <Field label="Examination findings">
                <textarea className={control} rows={4} value={note.objective} onChange={(event) => setNote((current) => ({ ...current, objective: event.target.value }))} />
              </Field>
              <Field label="Symptoms">
                <textarea className={control} rows={2} value={note.symptoms} onChange={(event) => setNote((current) => ({ ...current, symptoms: event.target.value }))} />
              </Field>
            </>
          )}
          {step === 5 && (
            <>
              {[['subjective', 'Subjective'], ['objective', 'Objective'], ['assessment', 'Assessment'], ['plan', 'Plan']].map(([key, label]) => (
                <Field key={key} label={label}>
                  <textarea className={control} rows={2} value={note[key]} onChange={(event) => setNote((current) => ({ ...current, [key]: event.target.value }))} />
                </Field>
              ))}
            </>
          )}
          {step === 6 && (
            <Field label="Diagnosis">
              <input className={control} value={note.diagnosis} onChange={(event) => setNote((current) => ({ ...current, diagnosis: event.target.value }))} />
            </Field>
          )}
          {step === 7 && (
            <>
              <div className="flex flex-wrap gap-2">
                {(prep?.tests || []).map((test) => (
                  <button
                    key={test.id}
                    type="button"
                    className={`rounded-full px-3 py-1 text-sm ${testIds.includes(test.id) ? 'bg-moss text-white' : 'bg-white'}`}
                    onClick={() => setTestIds((current) => current.includes(test.id) ? current.filter((id) => id !== test.id) : [...current, test.id])}
                  >
                    {test.name}
                  </button>
                ))}
              </div>
              {can('imaging.write') && (
                <Field label="Imaging study">
                  <input className={control} placeholder="Study name" value={study} onChange={(event) => setStudy(event.target.value)} />
                </Field>
              )}
            </>
          )}
          {step === 8 && (
            <>
              <div className="flex flex-wrap gap-2">
                {(prep?.medicines || []).map((item) => (
                  <button key={item.id} type="button" className={`rounded-full px-3 py-1 text-sm ${rx.medicineName === item.name ? 'bg-moss text-white' : 'bg-white'}`} onClick={() => setRx((current) => ({ ...current, medicineName: item.name }))}>
                    {item.name}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Field label="Dosage"><input className={control} value={rx.dosage} onChange={(event) => setRx((current) => ({ ...current, dosage: event.target.value }))} /></Field>
                <Field label="Frequency"><input className={control} value={rx.frequency} onChange={(event) => setRx((current) => ({ ...current, frequency: event.target.value }))} /></Field>
                <Field label="Duration"><input className={control} value={rx.duration} onChange={(event) => setRx((current) => ({ ...current, duration: event.target.value }))} /></Field>
              </div>
            </>
          )}
          {step === 9 && (
            <>
              <Field label="Follow-up date">
                <input className={control} type="date" value={followOn} onChange={(event) => setFollowOn(event.target.value)} />
              </Field>
              <Field label="Note">
                <input className={control} value={followNote} onChange={(event) => setFollowNote(event.target.value)} />
              </Field>
            </>
          )}
          {step === 10 && (
            <div className="space-y-1 text-sm">
              <p><strong>S</strong> {note.subjective}</p>
              <p><strong>O</strong> {note.objective}</p>
              <p><strong>A</strong> {note.assessment}</p>
              <p><strong>P</strong> {note.plan}</p>
              <p><strong>Diagnosis</strong> {note.diagnosis}</p>
              <p className="text-mute">Vitals {vitals.systolic}/{vitals.diastolic}{vitals.pulse ? ` · pulse ${vitals.pulse}` : ''}</p>
            </div>
          )}
          {step === 11 && (
            <p className="text-sm">The note is signed. Completing the encounter takes {visit.first_name} off the queue.</p>
          )}
          {step === 12 && (
            <div className="space-y-2 text-sm">
              {extras.invoice ? (
                <p>{extras.invoice.number} is open for {money(extras.invoice.balance)}.</p>
              ) : can('billing.write') && prep?.consultation ? (
                <p>Bill {prep.consultation.name} at {money(prep.consultation.price)} plus {prep.taxRate}% tax.</p>
              ) : (
                <p>The front desk can invoice this visit from Invoices.</p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {step === 0 && <Button type="button" disabled={!visit} onClick={() => setStep(1)}>Receive patient</Button>}
            {step === 1 && <Button type="button" disabled={saving} onClick={createRecord}>{saving ? 'Saving…' : 'Create encounter'}</Button>}
            {step === 2 && <Button type="button" disabled={saving} onClick={chart ? () => setStep(3) : loadHistory}>{chart ? 'History reviewed' : (saving ? 'Loading…' : 'Review history')}</Button>}
            {step === 3 && <Button type="button" disabled={saving} onClick={saveVitals}>{saving ? 'Saving…' : 'Save vitals'}</Button>}
            {step === 4 && <Button type="button" disabled={saving} onClick={saveExam}>{saving ? 'Saving…' : 'Save examination'}</Button>}
            {step === 5 && <Button type="button" disabled={saving} onClick={saveSoap}>{saving ? 'Saving…' : 'Save SOAP note'}</Button>}
            {step === 6 && <Button type="button" disabled={saving} onClick={saveDiagnosis}>{saving ? 'Saving…' : 'Assign diagnosis'}</Button>}
            {step === 7 && <Button type="button" disabled={saving} onClick={placeOrders}>{saving ? 'Saving…' : 'Place orders'}</Button>}
            {step === 8 && can('prescriptions.write') && <Button type="button" disabled={saving} onClick={prescribe}>{saving ? 'Saving…' : 'Prescribe'}</Button>}
            {step === 9 && <Button type="button" disabled={saving} onClick={scheduleFollowUp}>{saving ? 'Saving…' : 'Schedule follow-up'}</Button>}
            {step === 10 && <Button type="button" disabled={saving} onClick={finalize}>{saving ? 'Saving…' : 'Finalize note'}</Button>}
            {step === 11 && <Button type="button" disabled={saving} onClick={completeVisit}>{saving ? 'Saving…' : 'Complete encounter'}</Button>}
            {step === 12 && can('billing.write') && prep?.consultation && !extras.invoice && (
              <Button type="button" disabled={saving} onClick={generateInvoice}>{saving ? 'Saving…' : 'Generate invoice'}</Button>
            )}
            {OPTIONAL.has(step) && step < 12 && <Button type="button" tone="ghost" onClick={skip}>Skip</Button>}
            {step === 12 && <Button type="button" tone="ghost" onClick={onClose}>{extras.invoice ? 'Done' : 'Skip invoice'}</Button>}
          </div>
        </div>
        <div>
          {step === 0 && (
            <SystemNote title="Doctor receives the patient">
              <p>The queue is in token order, then by appointment time. The next patient is first.</p>
            </SystemNote>
          )}
          {step === 1 && (
            <SystemNote title="Create encounter record">
              <p>The record stays a draft until the note is finalized.</p>
            </SystemNote>
          )}
          {step === 2 && (
            <SystemNote title="Review history">
              <p>Allergies, conditions, and earlier notes are on the chart before the examination.</p>
            </SystemNote>
          )}
          {step === 3 && (
            <SystemNote title="Record vital signs">
              <p>Blood pressure is required. The other measurements are stored with this visit.</p>
            </SystemNote>
          )}
          {step === 4 && (
            <SystemNote title="Conduct examination">
              <p>Findings are saved on the encounter as the objective note.</p>
            </SystemNote>
          )}
          {step === 5 && (
            <SystemNote title="Document SOAP note">
              <p>Subjective, objective, assessment, and plan stay editable until the note is signed.</p>
            </SystemNote>
          )}
          {step === 6 && (
            <SystemNote title="Assign diagnosis">
              <p>A diagnosis is required before the note can be finalized.</p>
            </SystemNote>
          )}
          {step === 7 && (
            <SystemNote title="Create orders">
              <p>Lab tests and imaging are optional. Skip when this visit needs neither.</p>
              {extras.orders && <p>{extras.orders}</p>}
            </SystemNote>
          )}
          {step === 8 && (
            <SystemNote title="Prescribe">
              <p>A prescription is optional. The pharmacy dispenses it from an active script.</p>
            </SystemNote>
          )}
          {step === 9 && (
            <SystemNote title="Schedule follow-up">
              <p>Optional. The date is stored on the note and on the follow-up list.</p>
            </SystemNote>
          )}
          {step === 10 && (
            <SystemNote title="Finalize note">
              <p>Signing locks the note. Later changes go through an amendment.</p>
            </SystemNote>
          )}
          {step === 11 && (
            <SystemNote title="Complete encounter">
              <p>The appointment is marked completed and leaves the queue.</p>
            </SystemNote>
          )}
          {step === 12 && (
            <SystemNote title="Generate invoice">
              <p>Optional. The invoice is issued open so the desk can collect payment.</p>
            </SystemNote>
          )}
        </div>
      </div>
    </Modal>
  );
}
