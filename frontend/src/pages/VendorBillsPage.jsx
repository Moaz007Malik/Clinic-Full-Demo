import { useEffect, useState } from 'react';
import { api, money } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, Panel, control, statusTone } from '../components/ui';

function muscatToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function blankLine() {
  return { kind: 'expense', description: '', medicineId: '', quantity: 1, unitCost: '', batchNo: '', expiryOn: '' };
}

export default function VendorBillsPage() {
  const { can, clinicId, organizationId } = useAuth();
  const [filters, setFilters] = useState({ supplierId: '', status: '', from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [bill, setBill] = useState(null);
  const [paying, setPaying] = useState(null);
  const [vendor, setVendor] = useState(null);

  function load() {
    const params = new URLSearchParams();
    if (filters.supplierId) params.set('supplierId', filters.supplierId);
    if (filters.status) params.set('status', filters.status);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    api(`/api/vendor-bills?${params}`).then(setData).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [filters.supplierId, filters.status, filters.from, filters.to, clinicId, organizationId]);

  const lineTotal = (bill?.items || []).reduce((sum, line) => {
    const named = line.kind === 'stock' ? line.medicineId : line.description;
    if (!named) return sum;
    return sum + Number(line.quantity || 0) * Number(line.unitCost || 0);
  }, 0);

  async function startBill() {
    let taxRate = 0;
    try {
      const tax = await api('/api/tax');
      const code = (tax.codes || []).find((item) => item.is_default && item.active);
      if (code) taxRate = Number(code.rate);
    } catch { /* bills stay untaxed until a rate is chosen */ }
    setBill({ supplierId: filters.supplierId, number: '', issuedOn: muscatToday(), dueOn: '', notes: '', taxRate, items: [blankLine(), blankLine()] });
  }

  async function saveBill(event) {
    event.preventDefault();
    setError('');
    const items = bill.items.filter((line) => line.kind === 'stock' ? line.medicineId : line.description).map((line) => (
      line.kind === 'stock'
        ? { medicineId: line.medicineId, quantity: Number(line.quantity), unitCost: Number(line.unitCost), batchNo: line.batchNo, expiryOn: line.expiryOn }
        : { description: line.description, quantity: Number(line.quantity), unitCost: Number(line.unitCost) }
    ));
    try {
      await api('/api/vendor-bills', {
        method: 'POST',
        body: { supplierId: bill.supplierId, number: bill.number, issuedOn: bill.issuedOn, dueOn: bill.dueOn, notes: bill.notes, taxRate: bill.taxRate, items }
      });
      setBill(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function savePayment(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/vendor-bills/${paying.id}/pay`, {
        method: 'POST',
        body: { amount: Number(paying.amount), paidOn: paying.paidOn, note: paying.note }
      });
      setPaying(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveVendor(event) {
    event.preventDefault();
    setError('');
    try {
      await api(vendor.id ? `/api/suppliers/${vendor.id}` : '/api/suppliers', {
        method: vendor.id ? 'PATCH' : 'POST',
        body: vendor
      });
      setVendor(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const report = data?.report;
  const write = can('accounting.write');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Vendor billing</h1>
          <p className="text-mute">Bills, stock purchases, and what each vendor has been paid.</p>
        </div>
        {write && (
          <div className="flex flex-wrap gap-2">
            <Button tone="ghost" onClick={() => setVendor({ name: '', phone: '', email: '', address: '', contactName: '', taxNumber: '' })}>Add vendor</Button>
            <Button onClick={startBill}>New bill</Button>
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className={control} value={filters.supplierId} onChange={(event) => setFilters((current) => ({ ...current, supplierId: event.target.value }))}>
          <option value="">All vendors</option>
          {(data?.suppliers || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select className={control} value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}>
          <option value="">All statuses</option>
          {['pending', 'partial', 'paid', 'overdue'].map((item) => <option key={item}>{item}</option>)}
        </select>
        <input className={control} type="date" value={filters.from} onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} />
        <input className={control} type="date" value={filters.to} onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} />
      </div>
      {report && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Billed', money(report.billed)],
            ['Paid', money(report.paid)],
            ['Outstanding', money(report.outstanding)],
            ['Overdue', money(report.overdue)]
          ].map(([label, value]) => (
            <div key={label} className="rounded-3xl border border-line bg-white p-4">
              <div className="text-sm text-mute">{label}</div>
              <div className="font-display text-2xl">{value}</div>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {(data?.bills || []).map((item) => (
          <article key={item.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-medium">{item.number} · {item.supplier_name || 'No vendor'}</div>
                <div className="text-sm text-mute">Issued {item.issued_on}{item.due_on ? ` · due ${item.due_on}` : ''}{Number(item.tax) ? ` · VAT ${money(item.tax)}` : ''} · balance {money(item.balance)}</div>
              </div>
              <Badge tone={statusTone(item.display_status)}>{item.display_status}</Badge>
            </div>
            <div className="mt-2 space-y-1 text-sm">
              {item.lines.map((line, index) => (
                <div key={index}>
                  {line.quantity} × {line.description} · {money(line.unitCost)}
                  {line.batchNo ? ` · batch ${line.batchNo} · expires ${line.expiryOn}` : ''}
                </div>
              ))}
              {!item.lines.length && <div className="text-mute">{money(item.amount)}</div>}
            </div>
            {!!item.payments.length && (
              <div className="mt-2 text-sm text-mute">
                {item.payments.map((payment) => (
                  <div key={payment.id}>Paid {money(payment.amount)} on {payment.paidOn}{payment.note ? ` · ${payment.note}` : ''}</div>
                ))}
              </div>
            )}
            {write && item.balance > 0 && (
              <Button className="mt-3" tone="ghost" onClick={() => setPaying({ id: item.id, number: item.number, amount: item.balance, paidOn: muscatToday(), note: '' })}>Record payment</Button>
            )}
          </article>
        ))}
        {data && !data.bills.length && <p className="text-mute">No vendor bills match these filters.</p>}
      </div>
      <Panel title="Payment report">
        {(data?.payments || []).map((payment) => (
          <div key={payment.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
            <span>{payment.paidOn} · {payment.number} · {payment.supplierName || 'No vendor'}</span>
            <span>{money(payment.amount)}{payment.note ? ` · ${payment.note}` : ''}</span>
          </div>
        ))}
        {data && !data.payments.length && <p className="text-sm text-mute">Payments appear here after a bill is settled.</p>}
      </Panel>
      <Panel title="Vendor performance">
        {(report?.vendors || []).map((row) => (
          <div key={row.id || row.name} className="flex flex-wrap items-start justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
            <div>
              <div className="font-medium">{row.name}</div>
              <div className="text-mute">{row.bills} {row.bills === 1 ? 'bill' : 'bills'} · outstanding {money(row.outstanding)} · overdue {money(row.overdue)}</div>
            </div>
            <div className="text-right text-mute">
              <div>Paid {money(row.paid)} of {money(row.billed)}</div>
              <div>{row.onTimeRate == null ? 'No due dates scored yet' : `${row.onTimeRate}% paid on time`}{row.averageDaysToPay == null ? '' : ` · ${row.averageDaysToPay} days to pay`}</div>
            </div>
          </div>
        ))}
        {report && !report.vendors.length && <p className="text-sm text-mute">Performance follows the bills in this filter.</p>}
      </Panel>
      <Panel title="Vendors">
        <div className="grid gap-3 md:grid-cols-2">
          {(data?.suppliers || []).map((item) => (
            <article key={item.id} className="rounded-2xl border border-line p-3">
              <div className="font-medium">{item.name}</div>
              <div className="text-sm text-mute">{[item.contact_name, item.phone, item.email, item.address, item.tax_number && `Tax ${item.tax_number}`].filter(Boolean).join(' · ') || 'No contact details yet'}</div>
              <div className="mt-2 flex gap-3 text-sm">
                <button className="text-moss" type="button" onClick={() => setFilters((current) => ({ ...current, supplierId: item.id }))}>Bills</button>
                {write && <button className="text-moss" type="button" onClick={() => setVendor({ id: item.id, name: item.name, phone: item.phone || '', email: item.email || '', address: item.address || '', contactName: item.contact_name || '', taxNumber: item.tax_number || '' })}>Edit</button>}
              </div>
            </article>
          ))}
        </div>
      </Panel>
      {bill && (
        <Modal title="Vendor bill" onClose={() => setBill(null)}>
          <form className="grid gap-3" onSubmit={saveBill}>
            <Field label="Vendor">
              <select className={control} required value={bill.supplierId} onChange={(event) => setBill((current) => ({ ...current, supplierId: event.target.value }))}>
                <option value="">Choose</option>
                {(data?.suppliers || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bill number"><input className={control} required value={bill.number} onChange={(event) => setBill((current) => ({ ...current, number: event.target.value }))} /></Field>
              <Field label="Issued"><input className={control} type="date" required value={bill.issuedOn} onChange={(event) => setBill((current) => ({ ...current, issuedOn: event.target.value }))} /></Field>
              <Field label="Due"><input className={control} type="date" value={bill.dueOn} onChange={(event) => setBill((current) => ({ ...current, dueOn: event.target.value }))} /></Field>
              <Field label="Notes"><input className={control} value={bill.notes} onChange={(event) => setBill((current) => ({ ...current, notes: event.target.value }))} /></Field>
              <Field label="VAT %"><input className={control} type="number" min="0" max="100" step="0.01" value={bill.taxRate ?? 0} onChange={(event) => setBill((current) => ({ ...current, taxRate: event.target.value }))} /></Field>
            </div>
            {bill.items.map((line, index) => (
              <div key={index} className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-2">
                <select className={control} value={line.kind} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, kind: event.target.value } : row) }))}>
                  <option value="expense">Expense</option>
                  <option value="stock">Stock purchase</option>
                </select>
                {line.kind === 'stock' ? (
                  <select className={control} value={line.medicineId} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, medicineId: event.target.value } : row) }))}>
                    <option value="">Item</option>
                    {(data?.medicines || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                ) : (
                  <input className={control} placeholder="Description" value={line.description} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row) }))} />
                )}
                <input className={control} type="number" min="1" step="1" placeholder="Qty" value={line.quantity} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row) }))} />
                <input className={control} type="number" min="0" step="0.001" placeholder="Unit cost" value={line.unitCost} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, unitCost: event.target.value } : row) }))} />
                {line.kind === 'stock' && (
                  <>
                    <input className={control} placeholder="Batch" value={line.batchNo} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, batchNo: event.target.value } : row) }))} />
                    <input className={control} type="date" value={line.expiryOn} onChange={(event) => setBill((current) => ({ ...current, items: current.items.map((row, rowIndex) => rowIndex === index ? { ...row, expiryOn: event.target.value } : row) }))} />
                  </>
                )}
              </div>
            ))}
            <button className="text-sm text-moss" type="button" onClick={() => setBill((current) => ({ ...current, items: [...current.items, blankLine()] }))}>Add line</button>
            <p className="text-sm">Total {money(lineTotal)}</p>
            <Button type="submit">Record bill</Button>
          </form>
        </Modal>
      )}
      {paying && (
        <Modal title={`Pay ${paying.number}`} onClose={() => setPaying(null)}>
          <form className="grid gap-3" onSubmit={savePayment}>
            <Field label="Amount"><input className={control} type="number" min="0" step="0.001" required value={paying.amount} onChange={(event) => setPaying((current) => ({ ...current, amount: event.target.value }))} /></Field>
            <Field label="Paid on"><input className={control} type="date" required value={paying.paidOn} onChange={(event) => setPaying((current) => ({ ...current, paidOn: event.target.value }))} /></Field>
            <Field label="Note"><input className={control} value={paying.note} onChange={(event) => setPaying((current) => ({ ...current, note: event.target.value }))} /></Field>
            <Button type="submit">Post payment</Button>
          </form>
        </Modal>
      )}
      {vendor && (
        <Modal title={vendor.id ? 'Edit vendor' : 'Add vendor'} onClose={() => setVendor(null)}>
          <form className="grid gap-3" onSubmit={saveVendor}>
            <Field label="Name"><input className={control} required value={vendor.name} onChange={(event) => setVendor((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label="Phone"><input className={control} value={vendor.phone} onChange={(event) => setVendor((current) => ({ ...current, phone: event.target.value }))} /></Field>
            <Field label="Email"><input className={control} type="email" value={vendor.email} onChange={(event) => setVendor((current) => ({ ...current, email: event.target.value }))} /></Field>
            <Field label="Address"><input className={control} value={vendor.address} onChange={(event) => setVendor((current) => ({ ...current, address: event.target.value }))} /></Field>
            <Field label="Contact"><input className={control} value={vendor.contactName || ''} onChange={(event) => setVendor((current) => ({ ...current, contactName: event.target.value }))} /></Field>
            <Field label="Tax number"><input className={control} value={vendor.taxNumber || ''} onChange={(event) => setVendor((current) => ({ ...current, taxNumber: event.target.value }))} /></Field>
            <Button type="submit">Save vendor</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
