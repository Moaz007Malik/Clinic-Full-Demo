import { useEffect, useMemo, useState } from 'react';
import { api, money } from '../lib/api';
import { Button, Field, Modal, control } from './ui';

const STEPS = ['Patient', 'Services', 'Discount', 'Totals', 'Payment', 'Generate', 'Collect', 'Receipt'];
const METHODS = [
  ['cash', 'Cash'],
  ['card', 'Card'],
  ['insurance', 'Insurance']
];

function previewOf(lines, discount, taxRate) {
  const clean = lines.filter((line) => line.description && Number(line.quantity) > 0);
  const subtotal = Math.round(clean.reduce((sum, line) => sum + Math.round(Number(line.quantity) * Number(line.unitPrice) * 1000) / 1000, 0) * 1000) / 1000;
  const off = Math.min(Math.max(Number(discount || 0), 0), subtotal);
  const rate = Math.min(Math.max(Number(taxRate || 0), 0), 100);
  const tax = Math.round((subtotal - off) * rate) / 100;
  const total = Math.max(Math.round((subtotal - off + tax) * 1000) / 1000, 0);
  return { subtotal, discount: off, tax, taxRate: rate, total };
}

function SystemNote({ title, children }) {
  return (
    <aside className="rounded-3xl bg-moss/10 p-4 text-sm">
      <div className="font-medium text-moss">{title}</div>
      <div className="mt-2 space-y-1 text-ink">{children}</div>
    </aside>
  );
}

export default function InvoiceWizard({ patients, onClose, onSaved, onPrint }) {
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState('');
  const [prep, setPrep] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoice, setInvoice] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [form, setForm] = useState({
    patientId: '',
    lines: [],
    discount: '',
    taxRate: 0,
    method: 'cash',
    amount: ''
  });

  useEffect(() => {
    const params = new URLSearchParams();
    if (form.patientId) params.set('patientId', form.patientId);
    let active = true;
    api(`/api/invoices/prepare?${params}`)
      .then((data) => {
        if (!active) return;
        setPrep(data);
        setForm((current) => (current.taxRate ? current : { ...current, taxRate: data.taxRate || 0 }));
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [form.patientId]);

  const matches = patients.filter((patient) => `${patient.first_name} ${patient.last_name} ${patient.mrn}`.toLowerCase().includes(query.trim().toLowerCase()));
  const preview = useMemo(() => previewOf(form.lines, form.discount, form.taxRate), [form.lines, form.discount, form.taxRate]);
  const patient = prep?.patient;

  function addCatalog(item, kind) {
    setForm((current) => {
      const existing = current.lines.findIndex((line) => line.sourceId === item.id);
      if (existing >= 0) {
        const lines = current.lines.map((line, index) => (index === existing ? { ...line, quantity: Number(line.quantity) + 1 } : line));
        return { ...current, lines };
      }
      return {
        ...current,
        lines: [...current.lines, { sourceId: item.id, description: item.name, kind, quantity: 1, unitPrice: item.price }]
      };
    });
  }

  function setLine(index, patch) {
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line))
    }));
  }

  async function generate() {
    setError('');
    setSaving(true);
    try {
      const category = form.lines.some((line) => line.kind === 'procedure') ? 'procedure' : form.lines.every((line) => line.kind === 'product') ? 'pharmacy' : 'consultation';
      const result = await api('/api/invoices', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          category,
          payerType: form.method === 'insurance' ? 'insurance' : 'patient',
          discount: preview.discount,
          taxRate: preview.taxRate,
          lines: form.lines.map((line) => ({ description: line.description, kind: line.kind, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) }))
        }
      });
      const balance = Number(result.invoice.balance);
      setInvoice(result.invoice);
      setForm((current) => ({ ...current, amount: balance.toFixed(3) }));
      setStep(6);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function collect() {
    setError('');
    const amount = Math.round(Number(form.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter the amount to collect.');
      return;
    }
    setSaving(true);
    try {
      await api(`/api/invoices/${invoice.id}/payments`, { method: 'POST', body: { amount, method: form.method } });
      const list = await api('/api/invoices');
      const full = (list.invoices || []).find((item) => item.id === invoice.id);
      setReceipt(full || { ...invoice, balance: Math.max(Number(invoice.balance) - amount, 0), display_status: amount + 0.001 >= Number(invoice.balance) ? 'paid' : 'partial', payments: [{ id: 'new', amount, method: form.method }] });
      setStep(7);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function canContinue() {
    if (step === 0) return Boolean(form.patientId && patient?.id === form.patientId);
    if (step === 1) return form.lines.length > 0;
    if (step === 4) return Boolean(form.method);
    return true;
  }

  return (
    <Modal title="Create invoice" wide onClose={onClose}>
      {step < 7 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {STEPS.map((label, index) => (
            <span key={label} className={`rounded-full px-2.5 py-1 ${index === step ? 'bg-moss text-white' : 'bg-sand text-mute'}`}>{index + 1}. {label}</span>
          ))}
        </div>
      )}
      {error && <p className="mb-3 text-sm text-red-800">{error}</p>}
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
              <div className="text-sm text-mute">Services</div>
              <div className="flex flex-wrap gap-2">
                {(prep?.services || []).map((item) => (
                  <button key={item.id} type="button" className="rounded-full bg-white px-3 py-1 text-sm" onClick={() => addCatalog(item, item.category === 'procedure' ? 'procedure' : 'service')}>
                    {item.name} · {money(item.price)}
                  </button>
                ))}
              </div>
              <div className="text-sm text-mute">Products</div>
              <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                {(prep?.products || []).map((item) => (
                  <button key={item.id} type="button" className="rounded-full bg-white px-3 py-1 text-sm" onClick={() => addCatalog(item, 'product')}>
                    {item.name} · {money(item.price)}
                  </button>
                ))}
              </div>
              {form.lines.map((line, index) => (
                <div key={`${line.sourceId}-${index}`} className="grid grid-cols-[1fr_5rem_6rem_auto] items-center gap-2 text-sm">
                  <span>{line.description}</span>
                  <input className={control} type="number" min="1" step="1" value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} />
                  <span>{money(Number(line.quantity) * Number(line.unitPrice))}</span>
                  <button type="button" className="text-mute" onClick={() => setForm((current) => ({ ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }))}>Remove</button>
                </div>
              ))}
              {!form.lines.length && <p className="text-sm text-mute">Choose a service or product. The price and a quantity of 1 are filled in.</p>}
            </>
          )}
          {step === 2 && (
            <Field label="Discount">
              <input className={control} type="number" min="0" step="0.001" value={form.discount} onChange={(event) => setForm((current) => ({ ...current, discount: event.target.value }))} placeholder="0.000" />
            </Field>
          )}
          {step === 3 && (
            <div className="space-y-2 text-sm">
              <p>Subtotal {money(preview.subtotal)}</p>
              <p>Discount {money(preview.discount)}</p>
              <p>Tax {money(preview.tax)} at {preview.taxRate}%</p>
              <p className="font-display text-2xl">Total {money(preview.total)}</p>
              <Field label="Tax %">
                <input className={control} type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={(event) => setForm((current) => ({ ...current, taxRate: event.target.value }))} />
              </Field>
            </div>
          )}
          {step === 4 && (
            <div className="grid gap-2">
              {METHODS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`rounded-2xl px-3 py-2 text-left text-sm ${form.method === value ? 'bg-moss text-white' : 'bg-white'}`}
                  onClick={() => setForm((current) => ({ ...current, method: value }))}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {step === 5 && (
            <div className="space-y-2 text-sm">
              <p>{patient?.firstName} {patient?.lastName} · {patient?.mrn}</p>
              {form.lines.map((line) => <p key={line.sourceId}>{line.description} · {line.quantity} × {money(line.unitPrice)}</p>)}
              <p>Total {money(preview.total)} · {form.method}</p>
            </div>
          )}
          {step === 6 && invoice && (
            <div className="space-y-3 text-sm">
              <p>{invoice.number} is open for {money(invoice.balance)}.</p>
              <Field label="Amount to collect">
                <input className={control} type="number" min="0.001" step="0.001" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} />
              </Field>
              <p className="text-mute">Method: {form.method}</p>
            </div>
          )}
          {step === 7 && receipt && (
            <div className="space-y-2 text-sm">
              <p className="font-display text-2xl">{receipt.number}</p>
              <p>Status {receipt.display_status}</p>
              <p>Total {money(receipt.total)} · balance {money(receipt.balance)}</p>
              {(receipt.payments || []).map((payment) => (
                <p key={payment.id}>{money(payment.amount)} by {payment.method}</p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {step > 0 && step < 6 && <Button tone="ghost" type="button" onClick={() => setStep((value) => value - 1)}>Back</Button>}
            {step === 0 && <Button type="button" disabled={!canContinue()} onClick={() => setStep(1)}>Continue</Button>}
            {step === 1 && (
              <>
                <Button type="button" disabled={!canContinue()} onClick={() => setStep(2)}>Apply discount</Button>
                <Button tone="ghost" type="button" disabled={!canContinue()} onClick={() => { setForm((current) => ({ ...current, discount: '' })); setStep(3); }}>Skip discount</Button>
              </>
            )}
            {step === 2 && <Button type="button" onClick={() => setStep(3)}>Continue</Button>}
            {step === 3 && <Button type="button" onClick={() => setStep(4)}>Continue</Button>}
            {step === 4 && <Button type="button" disabled={!canContinue()} onClick={() => setStep(5)}>Continue</Button>}
            {step === 5 && <Button type="button" disabled={saving} onClick={generate}>{saving ? 'Saving…' : 'Generate invoice'}</Button>}
            {step === 6 && <Button type="button" disabled={saving} onClick={collect}>{saving ? 'Saving…' : 'Collect payment'}</Button>}
            {step === 7 && (
              <>
                <Button type="button" onClick={() => onPrint({ ...receipt, receipt: true })}>Print receipt</Button>
                <Button tone="ghost" type="button" onClick={onClose}>Done</Button>
              </>
            )}
          </div>
        </div>
        <div>
          {step === 0 && (
            <SystemNote title="System shows">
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
            <SystemNote title="System auto-fills">
              <p>Each service uses this clinic’s price. Each product uses its sell price. Quantity starts at 1.</p>
              <p>{form.lines.length} {form.lines.length === 1 ? 'line' : 'lines'} · {money(preview.subtotal)}</p>
            </SystemNote>
          )}
          {step === 2 && (
            <SystemNote title="Optional step">
              <p>Leave the discount blank to bill the full amount.</p>
            </SystemNote>
          )}
          {step === 3 && (
            <SystemNote title="System calculates">
              <p>Subtotal {money(preview.subtotal)}</p>
              <p>Tax {money(preview.tax)}</p>
              <p>Total {money(preview.total)}</p>
            </SystemNote>
          )}
          {step === 4 && (
            <SystemNote title="Payment method">
              <p>Cash, card, or insurance. The choice is stored with the payment.</p>
            </SystemNote>
          )}
          {step === 5 && (
            <SystemNote title="Generate invoice">
              <p>Saving creates the invoice and posts it to patient receivables.</p>
            </SystemNote>
          )}
          {step === 6 && (
            <SystemNote title="Collect payment">
              <p>The amount updates the invoice status and posts the cash entry.</p>
            </SystemNote>
          )}
          {step === 7 && receipt && (
            <SystemNote title="Finished">
              <p>Status is {receipt.display_status}.</p>
              <p>The invoice and payment are in the accounting ledger.</p>
              <p>Print the receipt for the patient.</p>
            </SystemNote>
          )}
        </div>
      </div>
    </Modal>
  );
}
