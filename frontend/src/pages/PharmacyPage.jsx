import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Panel, control } from '../components/ui';

function blankLine() {
  return { medicineId: '', quantity: 1 };
}

export default function PharmacyPage() {
  const { can, clinicId, organizationId, session } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [patients, setPatients] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [prescriptionId, setPrescriptionId] = useState('');
  const [lines, setLines] = useState([blankLine()]);
  const [authorizeControlled, setAuthorizeControlled] = useState(false);
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  const [warnings, setWarnings] = useState([]);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState({ name: '', kind: 'medication' });
  const [interaction, setInteraction] = useState({ medicineA: '', medicineB: '', severity: 'moderate', note: '' });

  function load() {
    api('/api/pharmacy').then(setData).catch((err) => setError(err.message));
    api('/api/patients').then((result) => setPatients(result.patients || [])).catch(() => {});
  }

  useEffect(() => { load(); }, [clinicId, organizationId]);

  useEffect(() => {
    if (!patientId) {
      setScripts([]);
      setPrescriptionId('');
      return;
    }
    api(`/api/prescriptions?patientId=${patientId}`)
      .then((result) => setScripts((result.prescriptions || []).filter((item) => item.status === 'active')))
      .catch((err) => setError(err.message));
  }, [patientId]);

  const medicines = data?.medicines || [];
  const chosen = medicines.filter((item) => lines.some((line) => line.medicineId === item.id));
  const needsAuth = chosen.some((item) => item.controlled);
  const script = scripts.find((item) => item.id === prescriptionId);
  const write = can('pharmacy.write');
  const turnedOff = session.organization?.settings?.pharmacyEnabled === false || data?.enabled === false;

  async function dispense(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const result = await api('/api/pharmacy/dispense', {
        method: 'POST',
        body: { patientId, prescriptionId, lines, authorizeControlled, acknowledgeWarnings }
      });
      setMessage(`Dispensed. Invoice ${result.invoice.number}.`);
      setWarnings([]);
      setAcknowledgeWarnings(false);
      setAuthorizeControlled(false);
      setLines([blankLine()]);
      setPrescriptionId('');
      load();
      const next = await api(`/api/prescriptions?patientId=${patientId}`);
      setScripts((next.prescriptions || []).filter((item) => item.status === 'active'));
    } catch (err) {
      if (err.details?.warnings) setWarnings(err.details.warnings);
      setError(err.message);
    }
  }

  async function addCategory(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/medicine-categories', { method: 'POST', body: category });
      setCategory({ name: '', kind: 'medication' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function addInteraction(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/medicine-interactions', { method: 'POST', body: interaction });
      setInteraction({ medicineA: '', medicineB: '', severity: 'moderate', note: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (turnedOff && data) {
    return (
      <div className="space-y-3">
        <h1 className="font-display text-4xl">Pharmacy</h1>
        <p className="text-mute">Pharmacy is turned off. An administrator can enable it in Settings.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Pharmacy</h1>
          <p className="text-mute">Dispense what a doctor prescribed. Stock changes only through this record. Receive batches in <Link className="text-moss" to="/app/inventory">Inventory</Link>.</p>
        </div>
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      {message && <p className="text-sm">{message}</p>}
      {data && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Alert title="Expired" rows={data.alerts.expired} empty="No expired stock on hand." />
          <Alert title="Expiring in 90 days" rows={data.alerts.expiring} empty="Nothing expires in the next 90 days." />
        </div>
      )}
      {write && (
        <form className="rounded-3xl border border-line bg-white p-4" onSubmit={dispense}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Patient">
              <select className={control} required value={patientId} onChange={(event) => { setPatientId(event.target.value); setPrescriptionId(''); setWarnings([]); }}>
                <option value="">Choose</option>
                {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name}</option>)}
              </select>
            </Field>
            <Field label="Prescription">
              <select className={control} required value={prescriptionId} onChange={(event) => setPrescriptionId(event.target.value)}>
                <option value="">Active prescription</option>
                {scripts.map((item) => <option key={item.id} value={item.id}>{item.doctor_name || 'Doctor'} · {(item.items || []).map((row) => row.medicineName).join(', ')}</option>)}
              </select>
            </Field>
          </div>
          {patientId && !scripts.length && <p className="mt-2 text-sm text-mute">This patient has no active prescription. Dispensing needs a doctor’s authorization.</p>}
          {script && <p className="mt-2 text-sm text-mute">Authorized by {script.doctor_name || 'the prescribing doctor'}.</p>}
          {lines.map((line, index) => (
            <div key={index} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px]">
              <select className={control} value={line.medicineId} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: event.target.value } : row))}>
                <option value="">Medicine or supply</option>
                {medicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name} · {medicine.on_hand} {medicine.unit}{medicine.controlled ? ' · controlled' : ''}</option>)}
              </select>
              <input className={control} type="number" min="1" step="1" value={line.quantity} onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))} />
            </div>
          ))}
          <button className="mt-2 text-sm text-moss" type="button" onClick={() => setLines((current) => [...current, blankLine()])}>Add line</button>
          {needsAuth && (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" required checked={authorizeControlled} onChange={(event) => setAuthorizeControlled(event.target.checked)} />
              <span>I authorize this controlled dispensing as {session.user?.fullName}.</span>
            </label>
          )}
          {warnings.length > 0 && (
            <div className="mt-3 rounded-2xl bg-sand p-3 text-sm">
              {warnings.map((warning) => <p key={warning.pair}>{warning.severity}: {warning.pair}{warning.note ? ` · ${warning.note}` : ''}</p>)}
              <label className="mt-2 flex items-start gap-2">
                <input type="checkbox" checked={acknowledgeWarnings} onChange={(event) => setAcknowledgeWarnings(event.target.checked)} />
                <span>I have reviewed these interaction warnings.</span>
              </label>
            </div>
          )}
          <div className="mt-3"><Button type="submit">Dispense and bill</Button></div>
        </form>
      )}
      <Panel title="Dispensing history">
        {(data?.dispenses || []).map((row) => (
          <div key={row.id} className="border-b border-line py-3 text-sm last:border-0">
            <div className="font-medium">{row.first_name} {row.last_name}</div>
            <div className="text-mute">{when(row.created_at)} · {row.pharmacist_name || 'Pharmacist'}{row.authorized_name ? ` · controlled authorization ${row.authorized_name}` : ''}</div>
            <div className="mt-1">{(row.lines || []).map((line) => `${line.quantity} × ${line.medicine}${line.batch ? ` · ${line.batch}` : ''}`).join(' · ')}</div>
          </div>
        ))}
        {data && !data.dispenses.length && <p className="text-sm text-mute">Dispensed items will be listed here.</p>}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Categories">
          {write && (
            <form className="mb-3 grid gap-2 sm:grid-cols-[1fr_140px_auto]" onSubmit={addCategory}>
              <input className={control} placeholder="Category name" required value={category.name} onChange={(event) => setCategory((current) => ({ ...current, name: event.target.value }))} />
              <select className={control} value={category.kind} onChange={(event) => setCategory((current) => ({ ...current, kind: event.target.value }))}>
                <option value="medication">Medication</option>
                <option value="equipment">Equipment</option>
              </select>
              <Button type="submit">Add</Button>
            </form>
          )}
          {(data?.categories || []).map((item) => (
            <div key={item.id} className="flex justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
              <span>{item.name}</span>
              <span className="capitalize text-mute">{item.kind}</span>
            </div>
          ))}
          {data && !data.categories.length && <p className="text-sm text-mute">Add medication and equipment categories.</p>}
        </Panel>
        <Panel title="Interaction warnings">
          {write && (
            <form className="mb-3 grid gap-2" onSubmit={addInteraction}>
              <select className={control} required value={interaction.medicineA} onChange={(event) => setInteraction((current) => ({ ...current, medicineA: event.target.value }))}>
                <option value="">First medicine</option>
                {medicines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <select className={control} required value={interaction.medicineB} onChange={(event) => setInteraction((current) => ({ ...current, medicineB: event.target.value }))}>
                <option value="">Second medicine</option>
                {medicines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <div className="grid gap-2 sm:grid-cols-[140px_1fr_auto]">
                <select className={control} value={interaction.severity} onChange={(event) => setInteraction((current) => ({ ...current, severity: event.target.value }))}>
                  <option value="moderate">Moderate</option>
                  <option value="major">Major</option>
                </select>
                <input className={control} placeholder="Note" value={interaction.note} onChange={(event) => setInteraction((current) => ({ ...current, note: event.target.value }))} />
                <Button type="submit">Add</Button>
              </div>
            </form>
          )}
          {(data?.interactions || []).map((item) => (
            <div key={item.id} className="border-b border-line py-2 text-sm last:border-0">
              <div>{item.medicine_a_name} · {item.medicine_b_name}</div>
              <div className="text-mute capitalize">{item.severity}{item.note ? ` · ${item.note}` : ''}</div>
            </div>
          ))}
          {data && !data.interactions.length && <p className="text-sm text-mute">No interaction pairs yet.</p>}
        </Panel>
      </div>
      <Panel title="On the shelf">
        <div className="grid gap-3 md:grid-cols-2">
          {medicines.map((medicine) => (
            <article key={medicine.id} className="rounded-2xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{medicine.name}</strong>
                <Badge tone={medicine.on_hand <= 0 ? 'red' : 'moss'}>{medicine.on_hand} {medicine.unit}</Badge>
              </div>
              <div className="mt-1 text-sm text-mute">{[medicine.category_name, medicine.strength, medicine.form].filter(Boolean).join(' · ') || 'Uncategorized'} · {money(medicine.sell_price)}</div>
              <div className="mt-1 flex flex-wrap gap-2 text-xs">
                {medicine.controlled && <Badge tone="red">Controlled</Badge>}
                {medicine.max_dispense_qty && <span className="text-mute">Limit {medicine.max_dispense_qty}</span>}
                {medicine.min_days_between && <span className="text-mute">Every {medicine.min_days_between} {Number(medicine.min_days_between) === 1 ? 'day' : 'days'}</span>}
                {medicine.next_expiry && <span className="text-mute">Expires {medicine.next_expiry}</span>}
              </div>
            </article>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Alert({ title, rows, empty }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <h2 className="font-display text-xl">{title}</h2>
      <div className="mt-2 space-y-1 text-sm">
        {rows.map((row) => <div key={row.id}>{row.medicine_name} · {row.batch_no} · {row.expiry_on} · {row.quantity}</div>)}
        {!rows.length && <p className="text-mute">{empty}</p>}
      </div>
    </section>
  );
}
