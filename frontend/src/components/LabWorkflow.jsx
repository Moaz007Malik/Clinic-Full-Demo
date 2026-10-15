import { useEffect, useState } from 'react';
import { api, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, Modal, control } from './ui';

const STEPS = [
  ['Order', 'Doctor'],
  ['Sent', 'System'],
  ['Receive', 'Laboratory'],
  ['Perform', 'Laboratory'],
  ['Record', 'Laboratory'],
  ['Flag', 'Laboratory'],
  ['Upload', 'Laboratory'],
  ['Notify', 'System'],
  ['Review', 'Doctor'],
  ['Chart', 'Doctor'],
  ['Discuss', 'Doctor'],
  ['SOAP', 'Doctor']
];

function rangeLabel(item) {
  const low = item.catalogLow ?? item.refLow;
  const high = item.catalogHigh ?? item.refHigh;
  const unit = item.catalogUnit || item.unit || '';
  if (low == null || high == null || low === '' || high === '') return item.refText || item.catalogText || '';
  return `${Number(low)}–${Number(high)}${unit ? ` ${unit}` : ''}`;
}

function suggestedFlag(item) {
  const value = Number(item.resultValue);
  const low = Number(item.refLow);
  const high = Number(item.refHigh);
  if (!item.resultValue || !Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high)) return '';
  return value >= low && value <= high ? 'normal' : 'abnormal';
}

function resultDraft(order) {
  return (order?.items || []).map((item) => ({
    id: item.id,
    name: item.name,
    resultValue: item.resultValue || '',
    resultUnit: item.catalogUnit || item.resultUnit || item.unit || '',
    refLow: item.catalogLow ?? item.refLow ?? '',
    refHigh: item.catalogHigh ?? item.refHigh ?? '',
    refText: item.catalogText || item.refText || rangeLabel(item)
  }));
}

export default function LabWorkflow({ onClose, onSaved }) {
  const { can } = useAuth();
  const [step, setStep] = useState(0);
  const [orders, setOrders] = useState([]);
  const [patients, setPatients] = useState([]);
  const [tests, setTests] = useState([]);
  const [order, setOrder] = useState(null);
  const [draft, setDraft] = useState({ patientId: '', testIds: [] });
  const [results, setResults] = useState([]);
  const [flags, setFlags] = useState({});
  const [discussion, setDiscussion] = useState('');
  const [notice, setNotice] = useState(null);
  const [plan, setPlan] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/api/lab/orders').then((data) => setOrders(data.orders || [])).catch((err) => setError(err.message));
    api('/api/patients').then((data) => setPatients(data.patients || [])).catch(() => {});
    api('/api/lab/tests').then((data) => setTests(data.tests || [])).catch(() => {});
  }, []);

  const waiting = orders.filter((item) => ['ordered', 'collected'].includes(item.status) && !item.uploaded_at);
  const actor = STEPS[step][1];

  function choose(item) {
    setOrder(item);
    setResults(resultDraft(item));
    setError('');
  }

  async function run(work) {
    setSaving(true);
    setError('');
    try {
      await work();
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function placeOrder() {
    run(async () => {
      const created = await api('/api/lab/orders', { method: 'POST', body: draft });
      const data = await api('/api/lab/orders');
      const next = (data.orders || []).find((item) => item.id === created.order.id) || created.order;
      setOrders(data.orders || []);
      setOrder(next);
      setResults(resultDraft(next));
      setStep(1);
    });
  }

  function saveResults() {
    run(async () => {
      const data = await api(`/api/lab/orders/${order.id}/record`, {
        method: 'POST',
        body: { items: results.map((item) => ({ id: item.id, resultValue: item.resultValue, resultUnit: item.resultUnit, refLow: item.refLow, refHigh: item.refHigh, refText: item.refText })) }
      });
      setOrder(data.order);
      const next = {};
      for (const item of data.order.items || []) next[item.id] = item.flag || suggestedFlag(item);
      setFlags(next);
      setStep(5);
    });
  }

  function saveFlags() {
    run(async () => {
      const data = await api(`/api/lab/orders/${order.id}/flag`, {
        method: 'POST',
        body: { items: (order.items || []).map((item) => ({ id: item.id, flag: flags[item.id] })) }
      });
      setOrder(data.order);
      setStep(6);
    });
  }

  function upload() {
    run(async () => {
      const data = await api(`/api/lab/orders/${order.id}/upload`, { method: 'POST', body: {} });
      setOrder(data.order);
      setNotice(data.notice);
      setStep(7);
    });
  }

  function advance(path, apply) {
    run(async () => {
      const data = await api(path, { method: 'POST', body: {} });
      setOrder(data.order);
      if (apply) apply(data);
    });
  }

  return (
    <Modal title="Lab results" wide onClose={onClose}>
      <div className="mb-2 flex flex-wrap gap-2 text-xs">
        {STEPS.map(([label], index) => (
          <span key={label} className={`rounded-full px-2.5 py-1 ${index === step ? 'bg-moss text-white' : 'bg-sand text-mute'}`}>
            {index + 1}. {label}
          </span>
        ))}
      </div>
      <p className="mb-4 text-xs text-mute">{actor}</p>
      {error && <p className="mb-3 text-sm text-red-800">{error}</p>}
      <div className="space-y-3">
        {step === 0 && (
          <>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {waiting.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`block w-full rounded-2xl px-3 py-2 text-left text-sm ${order?.id === item.id ? 'bg-moss text-white' : 'bg-white'}`}
                  onClick={() => choose(item)}
                >
                  <div className="font-medium">{item.first_name} {item.last_name} · {item.mrn}</div>
                  <div>{item.items.map((test) => test.name).join(', ')} · {when(item.ordered_at)} · {item.doctor_name}</div>
                </button>
              ))}
              {!waiting.length && <p className="text-sm text-mute">No orders are waiting in the laboratory.</p>}
            </div>
            {order && <Button onClick={() => setStep(1)}>Continue this order</Button>}
            {can('emr.write') && (
              <div className="rounded-3xl bg-white p-4">
                <div className="mb-2 text-sm font-medium">New order</div>
                <Field label="Patient">
                  <select className={control} value={draft.patientId} onChange={(event) => setDraft({ ...draft, patientId: event.target.value })}>
                    <option value="">Choose a patient</option>
                    {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name} · {patient.mrn}</option>)}
                  </select>
                </Field>
                <div className="mt-3 flex flex-wrap gap-2">
                  {tests.map((test) => {
                    const on = draft.testIds.includes(test.id);
                    return (
                      <button key={test.id} type="button" className={`rounded-full px-3 py-1 text-sm ${on ? 'bg-moss text-white' : 'bg-sand'}`} onClick={() => setDraft((current) => ({ ...current, testIds: on ? current.testIds.filter((id) => id !== test.id) : [...current.testIds, test.id] }))}>
                        {test.name}
                      </button>
                    );
                  })}
                </div>
                <Button className="mt-3" disabled={saving || !draft.patientId || !draft.testIds.length} onClick={placeOrder}>{saving ? 'Saving…' : 'Place order'}</Button>
              </div>
            )}
          </>
        )}

        {step === 1 && order && (
          <>
            <aside className="rounded-3xl bg-sand p-4 text-sm">
              <div className="font-medium">Order created and sent</div>
              <p className="mt-2">{order.items.map((item) => item.name).join(', ')} for {order.first_name} {order.last_name} is with the laboratory. Ordering doctor: {order.doctor_name || 'the clinician'}.</p>
            </aside>
            <Button onClick={() => setStep(2)}>Continue</Button>
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm">The laboratory accepts the order and the specimen.</p>
            {can('lab.write') && <Button disabled={saving} onClick={() => advance(`/api/lab/orders/${order.id}/receive`, () => setStep(3))}>{saving ? 'Saving…' : 'Receive order'}</Button>}
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-sm">The laboratory runs {order?.items?.map((item) => item.name).join(', ')}.</p>
            {can('lab.write') && <Button disabled={saving} onClick={() => advance(`/api/lab/orders/${order.id}/perform`, () => setStep(4))}>{saving ? 'Saving…' : 'Test performed'}</Button>}
          </>
        )}

        {step === 4 && (
          <>
            {results.map((item, index) => (
              <div key={item.id} className="rounded-3xl bg-white p-4">
                <div className="mb-3 font-medium">{item.name}</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Result value">
                    <input className={control} value={item.resultValue} onChange={(event) => setResults(results.map((row, rowIndex) => rowIndex === index ? { ...row, resultValue: event.target.value } : row))} />
                  </Field>
                  <Field label="Unit of measurement">
                    <input className={control} value={item.resultUnit} onChange={(event) => setResults(results.map((row, rowIndex) => rowIndex === index ? { ...row, resultUnit: event.target.value } : row))} />
                  </Field>
                  <Field label="Normal range low">
                    <input className={control} value={item.refLow} onChange={(event) => setResults(results.map((row, rowIndex) => rowIndex === index ? { ...row, refLow: event.target.value } : row))} />
                  </Field>
                  <Field label="Normal range high">
                    <input className={control} value={item.refHigh} onChange={(event) => setResults(results.map((row, rowIndex) => rowIndex === index ? { ...row, refHigh: event.target.value } : row))} />
                  </Field>
                </div>
                <div className="mt-3">
                  <Field label="Reference range">
                    <input className={control} value={item.refText} onChange={(event) => setResults(results.map((row, rowIndex) => rowIndex === index ? { ...row, refText: event.target.value } : row))} />
                  </Field>
                </div>
              </div>
            ))}
            {can('lab.write') && <Button disabled={saving} onClick={saveResults}>{saving ? 'Saving…' : 'Save results'}</Button>}
          </>
        )}

        {step === 5 && (
          <>
            {(order?.items || []).map((item) => (
              <div key={item.id} className="rounded-3xl bg-white p-4 text-sm">
                <div className="font-medium">{item.name}</div>
                <p className="text-mute">{item.resultValue} {item.resultUnit} · reference {item.refText || `${item.refLow}–${item.refHigh}`}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[['normal', 'Normal', 'Within range'], ['abnormal', 'Abnormal', 'Manual flag'], ['critical', 'Critical', 'Immediate']].map(([value, label, hint]) => (
                    <button key={value} type="button" className={`rounded-2xl px-3 py-2 text-left ${flags[item.id] === value ? 'bg-moss text-white' : 'bg-sand'}`} onClick={() => setFlags((current) => ({ ...current, [item.id]: value }))}>
                      <div className="text-sm font-medium">{label}</div>
                      <div className="text-xs opacity-80">{hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {can('lab.write') && <Button disabled={saving || (order?.items || []).some((item) => !flags[item.id])} onClick={saveFlags}>{saving ? 'Saving…' : 'Flag result'}</Button>}
          </>
        )}

        {step === 6 && (
          <>
            {(order?.items || []).map((item) => (
              <p key={item.id} className="text-sm">{item.name}: {item.resultValue} {item.resultUnit} · {item.flag}</p>
            ))}
            <p className="text-sm text-mute">Uploading releases the report and asks the system to notify the ordering doctor.</p>
            {can('lab.write') && <Button disabled={saving} onClick={upload}>{saving ? 'Saving…' : 'Upload results'}</Button>}
          </>
        )}

        {step === 7 && notice && (
          <>
            <aside className="rounded-3xl bg-sand p-4 text-sm">
              <div className="font-medium">Doctor notified</div>
              <p className="mt-2">{notice.doctorName} received the standard result.</p>
              <p className="mt-2">{notice.body}</p>
              <p className="mt-2">{notice.critical ? 'A priority alert was also sent because a result is critical.' : 'No priority alert. Priority alerts are only for critical results.'}</p>
            </aside>
            <Button onClick={() => setStep(8)}>Continue</Button>
          </>
        )}

        {step === 8 && (
          <>
            <p className="text-sm">The ordering doctor reads the released result.</p>
            {can('emr.write') && <Button disabled={saving} onClick={() => advance(`/api/lab/orders/${order.id}/review`, () => setStep(9))}>{saving ? 'Saving…' : 'Mark reviewed'}</Button>}
          </>
        )}

        {step === 9 && (
          <>
            <p className="text-sm">The result is filed on {order?.first_name} {order?.last_name}’s chart.</p>
            {can('emr.write') && <Button disabled={saving} onClick={() => advance(`/api/lab/orders/${order.id}/chart`, () => setStep(10))}>{saving ? 'Saving…' : 'Add to patient record'}</Button>}
          </>
        )}

        {step === 10 && (
          <>
            <Field label="Discussion">
              <textarea className={control} rows={3} value={discussion} onChange={(event) => setDiscussion(event.target.value)} />
            </Field>
            {can('emr.write') && (
              <Button disabled={saving} onClick={() => run(async () => {
                const data = await api(`/api/lab/orders/${order.id}/discuss`, { method: 'POST', body: { note: discussion } });
                setOrder(data.order);
                setStep(11);
              })}
              >{saving ? 'Saving…' : 'Discussion recorded'}</Button>
            )}
          </>
        )}

        {step === 11 && (
          <>
            {plan ? (
              <>
                <p className="text-sm">Added to the visit note.</p>
                <p className="whitespace-pre-wrap rounded-3xl bg-white p-4 text-sm">{plan}</p>
                <Button onClick={onClose}>Done</Button>
              </>
            ) : (
              <>
                <p className="text-sm">The result is appended to the plan. A signed note is amended, and the earlier plan is kept.</p>
                {can('emr.write') && (
                  <Button disabled={saving} onClick={() => advance(`/api/lab/orders/${order.id}/soap`, (data) => { setPlan(data.plan); })}>{saving ? 'Saving…' : 'Add to SOAP note'}</Button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
