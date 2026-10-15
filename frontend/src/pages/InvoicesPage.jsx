import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, control, statusTone } from '../components/ui';
import InvoiceWizard from '../components/InvoiceWizard';

const KINDS = ['service', 'product', 'procedure'];

function totals(lines, discount, taxRate) {
  const subtotal = lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
  const off = Math.min(Math.max(Number(discount || 0), 0), subtotal);
  const rate = Math.min(Math.max(Number(taxRate || 0), 0), 100);
  const tax = (subtotal - off) * rate / 100;
  return { subtotal, discount: off, tax, total: Math.max(subtotal - off + tax, 0) };
}

export default function InvoicesPage() {
  const { clinicId } = useOutletContext();
  const { can, organizationId } = useAuth();
  const [rows, setRows] = useState([]);
  const [patients, setPatients] = useState([]);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ status: '', date: '', patientId: '' });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [printing, setPrinting] = useState(null);
  const [pay, setPay] = useState({});
  const [payMethod, setPayMethod] = useState({});
  const [canceling, setCanceling] = useState(null);

  function load() {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.date) params.set('date', filters.date);
    if (filters.patientId) params.set('patientId', filters.patientId);
    api(`/api/invoices?${params}`).then((data) => setRows(data.invoices)).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [filters.status, filters.date, filters.patientId, clinicId, organizationId]);
  useEffect(() => {
    api('/api/patients').then((data) => setPatients(data.patients || [])).catch(() => {});
  }, [clinicId, organizationId]);

  async function saveEdit(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/invoices/${editing.id}`, {
        method: 'PATCH',
        body: { ...editing, lines: editing.lines.filter((line) => line.description) }
      });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function takePayment(id) {
    setError('');
    try {
      await api(`/api/invoices/${id}/payments`, { method: 'POST', body: { amount: Number(pay[id]), method: payMethod[id] || 'cash' } });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function cancel(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/invoices/${canceling.id}/cancel`, { method: 'POST', body: { reason: canceling.reason } });
      setCanceling(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(invoice) {
    setError('');
    try {
      await api(`/api/invoices/${invoice.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function printInvoice(invoice) {
    setPrinting(invoice);
    setTimeout(() => window.print(), 50);
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Invoices</h1>
          <p className="text-mute">Bills, payments, and corrections for this clinic.</p>
        </div>
        {can('billing.write') && <Button onClick={() => setOpen(true)}>Create invoice</Button>}
      </div>
      {error && <p className="no-print text-sm text-red-800">{error}</p>}
      <div className="no-print grid gap-2 sm:grid-cols-3">
        <select className={control} value={filters.patientId} onChange={(event) => setFilters({ ...filters, patientId: event.target.value })}>
          <option value="">All patients</option>
          {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name}</option>)}
        </select>
        <input className={control} type="date" value={filters.date} onChange={(event) => setFilters({ ...filters, date: event.target.value })} />
        <select className={control} value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">All statuses</option>
          {['pending', 'partial', 'paid', 'overdue', 'void'].map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      <div className="no-print space-y-3">
        {rows.map((invoice) => (
          <article key={invoice.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-medium">{invoice.number}</div>
                <div className="text-sm text-mute">{invoice.first_name} {invoice.last_name} · {invoice.mrn} · {when(invoice.issued_at)}{invoice.due_on ? ` · due ${invoice.due_on}` : ''}</div>
              </div>
              <Badge tone={statusTone(invoice.display_status)}>{invoice.display_status}</Badge>
            </div>
            <ul className="mt-3 space-y-1 text-sm">
              {(invoice.lines || []).map((line) => (
                <li key={line.id || line.description} className="flex justify-between gap-3">
                  <span>{line.description} · {line.kind} · {line.quantity} × {money(line.unitPrice)}</span>
                  <span>{money(line.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 text-sm text-mute">Subtotal {money(invoice.subtotal)} · discount {money(invoice.discount)} · tax {money(invoice.tax)}{Number(invoice.tax_rate) ? ` (${invoice.tax_rate}%)` : ''}</div>
            <div className="mt-1">Total {money(invoice.total)} · balance {money(invoice.balance)}</div>
            {!!(invoice.payments || []).length && (
              <div className="mt-3 border-t border-line pt-3 text-sm">
                <div className="text-mute">Transactions</div>
                {invoice.payments.map((payment) => (
                  <div key={payment.id} className="flex justify-between gap-3">
                    <span>{when(payment.receivedAt)} · {payment.kind} · {payment.method}</span>
                    <span>{money(payment.amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {invoice.cancel_reason && <p className="mt-2 text-sm text-mute">Cancelled · {invoice.cancel_reason}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button tone="ghost" onClick={() => printInvoice(invoice)}>Print / PDF</Button>
              {can('billing.write') && invoice.status !== 'void' && !(invoice.payments || []).length && (
                <Button tone="ghost" onClick={() => setEditing({
                  id: invoice.id,
                  discount: invoice.discount,
                  taxRate: invoice.tax_rate,
                  dueOn: invoice.due_on || '',
                  notes: invoice.notes || '',
                  lines: (invoice.lines || []).map((line) => ({ description: line.description, kind: line.kind || 'service', quantity: line.quantity, unitPrice: line.unitPrice }))
                })}>Edit</Button>
              )}
              {can('billing.write') && invoice.status !== 'void' && <Button tone="ghost" onClick={() => setCanceling({ id: invoice.id, number: invoice.number, reason: '' })}>Cancel</Button>}
              {can('billing.write') && !(invoice.payments || []).length && <Button tone="ghost" onClick={() => remove(invoice)}>Delete</Button>}
            </div>
            {can('billing.write') && Number(invoice.balance) > 0 && invoice.status !== 'void' && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input className={control} placeholder="Amount" value={pay[invoice.id] || ''} onChange={(event) => setPay((current) => ({ ...current, [invoice.id]: event.target.value }))} />
                <select className={control} value={payMethod[invoice.id] || 'cash'} onChange={(event) => setPayMethod((current) => ({ ...current, [invoice.id]: event.target.value }))}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="insurance">Insurance</option>
                </select>
                <Button className="shrink-0" onClick={() => takePayment(invoice.id)}>Take payment</Button>
              </div>
            )}
          </article>
        ))}
        {!rows.length && <p className="text-mute">No invoices match.</p>}
      </div>
      {printing && <InvoiceSheet invoice={printing} />}
      {open && (
        <InvoiceWizard
          patients={patients}
          onClose={() => setOpen(false)}
          onSaved={load}
          onPrint={(invoice) => { setPrinting(invoice); setTimeout(() => window.print(), 50); }}
        />
      )}
      {canceling && (
        <Modal title={`Cancel ${canceling.number}`} onClose={() => setCanceling(null)}>
          <form className="grid gap-3" onSubmit={cancel}>
            <Field label="Reason">
              <input className={control} required minLength={3} value={canceling.reason} onChange={(event) => setCanceling({ ...canceling, reason: event.target.value })} />
            </Field>
            <p className="text-sm text-mute">Payments stay on file. Issue a new invoice if the bill needs a correction.</p>
            <Button type="submit">Cancel invoice</Button>
          </form>
        </Modal>
      )}
      {editing && (
        <Modal title="Correct invoice" onClose={() => setEditing(null)}>
          <InvoiceForm form={editing} setForm={setEditing} patients={[]} preview={totals(editing.lines, editing.discount, editing.taxRate)} onSubmit={saveEdit} />
        </Modal>
      )}
    </div>
  );
}

function InvoiceForm({ form, setForm, patients, preview, onSubmit }) {
  function setLine(index, patch) {
    const lines = form.lines.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line));
    setForm({ ...form, lines });
  }
  return (
    <form className="grid gap-3" onSubmit={onSubmit}>
      {!!patients.length && (
        <Field label="Patient">
          <select className={control} required value={form.patientId} onChange={(event) => setForm({ ...form, patientId: event.target.value })}>
            <option value="">Choose</option>
            {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name}</option>)}
          </select>
        </Field>
      )}
      {form.lines.map((line, index) => (
        <div key={index} className="grid gap-2 sm:grid-cols-4">
          <select className={control} value={line.kind} onChange={(event) => setLine(index, { kind: event.target.value })}>
            {KINDS.map((kind) => <option key={kind}>{kind}</option>)}
          </select>
          <input className={control} placeholder="Description" value={line.description} onChange={(event) => setLine(index, { description: event.target.value })} />
          <input className={control} type="number" min="1" step="1" value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} />
          <input className={control} type="number" min="0" step="0.001" placeholder="Price" value={line.unitPrice} onChange={(event) => setLine(index, { unitPrice: event.target.value })} />
        </div>
      ))}
      <button type="button" className="text-left text-sm text-moss" onClick={() => setForm({ ...form, lines: [...form.lines, emptyLine()] })}>Add line</button>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Discount"><input className={control} type="number" min="0" step="0.001" value={form.discount} onChange={(event) => setForm({ ...form, discount: event.target.value })} /></Field>
        <Field label="Tax %"><input className={control} type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: event.target.value })} /></Field>
        <Field label="Due"><input className={control} type="date" value={form.dueOn || ''} onChange={(event) => setForm({ ...form, dueOn: event.target.value })} /></Field>
      </div>
      <p className="text-sm">Subtotal {money(preview.subtotal)} · discount {money(preview.discount)} · tax {money(preview.tax)} · total {money(preview.total)}</p>
      <Button type="submit">Save invoice</Button>
    </form>
  );
}

function InvoiceSheet({ invoice }) {
  const settings = invoice.org_settings || {};
  const documents = settings.documents || {};
  const address = [invoice.clinic_address || invoice.org_address, invoice.clinic_city || invoice.org_city].filter(Boolean).join(', ');
  return (
    <article className="invoice-print mx-auto max-w-3xl bg-white p-8 text-ink">
      <header className="flex items-start justify-between gap-6 border-b border-line pb-4">
        <div>
          {documents.header && <p className="mb-2 text-sm">{documents.header}</p>}
          {invoice.logo_url && <img src={invoice.logo_url} alt="" className="mb-2 h-12 object-contain" />}
          <div className="font-display text-3xl">{invoice.org_name}</div>
          {invoice.legal_name && invoice.legal_name !== invoice.org_name && <div className="text-sm">{invoice.legal_name}</div>}
          <div className="text-sm">{invoice.clinic_name}</div>
          <div className="text-sm">{address}</div>
          <div className="text-sm">{[invoice.clinic_phone || invoice.org_phone, invoice.org_email, invoice.org_website].filter(Boolean).join(' · ')}</div>
          {(settings.taxNumber || settings.registrationNumber) && (
            <div className="text-sm">{[settings.taxNumber && `Tax ${settings.taxNumber}`, settings.registrationNumber && `Reg ${settings.registrationNumber}`].filter(Boolean).join(' · ')}</div>
          )}
        </div>
        <div className="text-right text-sm">
          <div className="font-display text-2xl">{invoice.receipt ? 'Receipt' : invoice.number}</div>
          {invoice.receipt && <div>{invoice.number}</div>}
          <div>{when(invoice.issued_at)}</div>
          <div>{invoice.display_status}</div>
          {invoice.due_on && <div>Due {invoice.due_on}</div>}
        </div>
      </header>
      <p className="mt-4 text-sm">{invoice.first_name} {invoice.last_name} · {invoice.mrn}</p>
      <table className="mt-4 w-full text-left text-sm">
        <thead><tr><th>Item</th><th>Kind</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>
          {(invoice.lines || []).map((line) => (
            <tr key={line.id || line.description}>
              <td>{line.description}</td><td>{line.kind}</td><td>{line.quantity}</td><td>{money(line.unitPrice)}</td><td>{money(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 text-right text-sm">
        <div>Subtotal {money(invoice.subtotal)}</div>
        <div>Discount {money(invoice.discount)}</div>
        <div>Tax {money(invoice.tax)}</div>
        <div className="font-display text-2xl">Total {money(invoice.total)}</div>
        <div>Balance {money(invoice.balance)}</div>
        {(invoice.payments || []).map((payment) => (
          <div key={payment.id}>Paid {money(payment.amount)} · {payment.method}</div>
        ))}
      </div>
      <footer className="mt-10 border-t border-line pt-3 text-center text-xs text-mute">
        {documents.footer || `${invoice.org_name} · ${address} · Thank you for visiting ${invoice.clinic_name || 'the clinic'}.`}
      </footer>
    </article>
  );
}
