import { useEffect, useState } from 'react';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, Panel, control, statusTone } from '../components/ui';

function muscatToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function boundsFor(kind) {
  const [year, month, day] = muscatToday().split('-').map(Number);
  const today = new Date(Date.UTC(year, month - 1, day));
  if (kind === 'weekly') {
    const start = new Date(today);
    start.setUTCDate(day - today.getUTCDay());
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return { periodStart: start.toISOString().slice(0, 10), periodEnd: end.toISOString().slice(0, 10) };
  }
  const periodStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { periodStart, periodEnd };
}

function previewNet(line) {
  const overtime = Number(line.overtimeHours || 0) * Number(line.overtimeRate || 0);
  return Number(line.base || 0) + Number(line.allowance || 0) + Number(line.bonus || 0) + overtime - Number(line.deduction || 0);
}

export default function PayrollPage() {
  const { can, organizationId, clinicId } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ userId: '', departmentId: '', from: '', to: '' });
  const [preparing, setPreparing] = useState(null);
  const [editing, setEditing] = useState(null);
  const [salary, setSalary] = useState(null);
  const [printing, setPrinting] = useState(null);

  function load() {
    const params = new URLSearchParams();
    if (filters.userId) params.set('userId', filters.userId);
    if (filters.departmentId) params.set('departmentId', filters.departmentId);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    api(`/api/payroll?${params}`).then(setData).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [filters.userId, filters.departmentId, filters.from, filters.to, organizationId, clinicId]);

  const summary = data?.summary;

  async function prepare(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/payroll/runs', { method: 'POST', body: preparing });
      setPreparing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveLine(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/payroll/items/${editing.id}`, { method: 'PATCH', body: editing });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function pay(id) {
    setError('');
    try {
      await api(`/api/payroll/runs/${id}/pay`, { method: 'POST', body: {} });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveSalary(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/payroll/salaries/${salary.id}`, { method: 'PUT', body: salary });
      setSalary(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function printSlip(run, item) {
    setPrinting({ run, item, branding: data.branding });
    setTimeout(() => window.print(), 50);
  }

  const departments = data?.departments || [];
  const staff = data?.staff || [];

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Payroll</h1>
          <p className="text-mute">Weekly or monthly pay for employees and doctors, then a ledger posting when it is paid.</p>
        </div>
        {can('payroll.write') && (
          <Button onClick={() => setPreparing({ periodKind: 'monthly', ...boundsFor('monthly') })}>Prepare payroll</Button>
        )}
      </div>
      {error && <p className="no-print text-sm text-red-800">{error}</p>}
      <div className="no-print grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className={control} value={filters.userId} onChange={(event) => setFilters((current) => ({ ...current, userId: event.target.value }))}>
          <option value="">All employees</option>
          {staff.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
        </select>
        <select className={control} value={filters.departmentId} onChange={(event) => setFilters((current) => ({ ...current, departmentId: event.target.value }))}>
          <option value="">All departments</option>
          {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input className={control} type="date" value={filters.from} onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} />
        <input className={control} type="date" value={filters.to} onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} />
      </div>
      {summary && (
        <div className="no-print grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Employees', summary.employees],
            ['Base', money(summary.base)],
            ['Allowances and bonuses', money(summary.allowance + summary.bonus)],
            ['Overtime', money(summary.overtime)],
            ['Deductions', money(summary.deduction)],
            ['Net paid', money(summary.net)]
          ].map(([label, value]) => (
            <div key={label} className="rounded-3xl border border-line bg-white p-4">
              <div className="text-sm text-mute">{label}</div>
              <div className="font-display text-2xl">{value}</div>
            </div>
          ))}
        </div>
      )}
      {!!summary?.byDepartment?.length && (
        <Panel title="By department" className="no-print">
          {summary.byDepartment.map((row) => (
            <div key={row.department} className="flex justify-between gap-3 py-2 text-sm">
              <span>{row.department} · {row.employees} {row.employees === 1 ? 'payslip' : 'payslips'}</span>
              <span>{money(row.net)}</span>
            </div>
          ))}
        </Panel>
      )}
      <div className="no-print space-y-4">
        {(data?.runs || []).map((run) => (
          <article key={run.id} className="rounded-3xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-medium">{run.period_kind} · {run.period_start} to {run.period_end}</div>
                <div className="text-sm text-mute">
                  {money(run.items.reduce((sum, item) => sum + Number(item.net), 0))}
                  {run.paid_at ? ` · paid ${when(run.paid_at)}` : ''}
                  {run.journal_id ? ' · posted to the ledger' : ''}
                </div>
              </div>
              <Badge tone={statusTone(run.status)}>{run.status}</Badge>
            </div>
            <div className="mt-3 space-y-3">
              {run.items.map((item) => (
                <div key={item.id} className="border-t border-line pt-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-medium">{item.full_name}</div>
                      <div className="text-mute">{item.position} · {item.role_name}{item.department_name ? ` · ${item.department_name}` : ''}</div>
                    </div>
                    <div>{money(item.net)}</div>
                  </div>
                  <div className="mt-1 text-mute">
                    Base {money(item.base_salary)} · allowance {money(item.allowance)} · bonus {money(item.bonus)} · overtime {item.overtime_hours} h × {money(item.overtime_rate)} · deduction {money(item.deduction)}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button tone="ghost" onClick={() => printSlip(run, item)}>Payslip</Button>
                    {can('payroll.write') && run.status === 'draft' && (
                      <Button tone="ghost" onClick={() => setEditing({
                        id: item.id,
                        name: item.full_name,
                        base: item.base_salary,
                        allowance: item.allowance,
                        bonus: item.bonus,
                        deduction: item.deduction,
                        overtimeHours: item.overtime_hours,
                        overtimeRate: item.overtime_rate
                      })}>Edit</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {can('payroll.write') && run.status === 'draft' && (
              <Button className="mt-4" onClick={() => pay(run.id)}>Pay and post to the ledger</Button>
            )}
          </article>
        ))}
        {data && !data.runs.length && <p className="text-mute">No payroll matches these filters.</p>}
      </div>
      <Panel title="Standing pay" className="no-print">
        <div className="grid gap-3 md:grid-cols-2">
          {staff.map((person) => (
            <div key={person.id} className="rounded-2xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{person.full_name}</div>
                  <div className="text-sm text-mute">{person.role_name}{person.department_name ? ` · ${person.department_name}` : ''}</div>
                </div>
                <Badge tone={statusTone(person.employment_status)}>{person.employment_status}</Badge>
              </div>
              <div className="mt-2 text-sm text-mute">Base {money(person.base_salary)} · allowance {money(person.allowance)} · deduction {money(person.deduction)} · overtime {money(person.overtime_rate)} / hour</div>
              {can('payroll.write') && (
                <button className="mt-2 text-sm text-moss" type="button" onClick={() => setSalary({
                  id: person.id, baseSalary: person.base_salary, allowance: person.allowance, deduction: person.deduction, overtimeRate: person.overtime_rate
                })}>Edit salary</button>
              )}
            </div>
          ))}
        </div>
      </Panel>
      {printing && <Payslip slip={printing} />}
      {preparing && (
        <Modal title="Prepare payroll" onClose={() => setPreparing(null)}>
          <form className="grid gap-3" onSubmit={prepare}>
            {error && <p className="text-sm text-red-800">{error}</p>}
            <Field label="Period">
              <select className={control} value={preparing.periodKind} onChange={(event) => setPreparing((current) => ({ ...current, periodKind: event.target.value, ...boundsFor(event.target.value) }))}>
                <option value="monthly">monthly</option>
                <option value="weekly">weekly</option>
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From"><input className={control} type="date" required value={preparing.periodStart} onChange={(event) => setPreparing((current) => ({ ...current, periodStart: event.target.value }))} /></Field>
              <Field label="To"><input className={control} type="date" required value={preparing.periodEnd} onChange={(event) => setPreparing((current) => ({ ...current, periodEnd: event.target.value }))} /></Field>
            </div>
            <p className="text-sm text-mute">Active employees and doctors with a salary are included. A weekly period uses 12/52 of the monthly amounts. Overtime starts at zero hours.</p>
            <Button type="submit">Create draft</Button>
          </form>
        </Modal>
      )}
      {editing && (
        <Modal title={`Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <form className="grid gap-3" onSubmit={saveLine}>
            {error && <p className="text-sm text-red-800">{error}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bonus"><input className={control} type="number" min="0" step="0.001" value={editing.bonus} onChange={(event) => setEditing((current) => ({ ...current, bonus: event.target.value }))} /></Field>
              <Field label="Deduction"><input className={control} type="number" min="0" step="0.001" value={editing.deduction} onChange={(event) => setEditing((current) => ({ ...current, deduction: event.target.value }))} /></Field>
              <Field label="Overtime hours"><input className={control} type="number" min="0" step="0.25" value={editing.overtimeHours} onChange={(event) => setEditing((current) => ({ ...current, overtimeHours: event.target.value }))} /></Field>
              <Field label="Overtime rate"><input className={control} type="number" min="0" step="0.001" value={editing.overtimeRate} onChange={(event) => setEditing((current) => ({ ...current, overtimeRate: event.target.value }))} /></Field>
            </div>
            <p className="text-sm">Net {money(previewNet(editing))}</p>
            <Button type="submit">Save line</Button>
          </form>
        </Modal>
      )}
      {salary && (
        <Modal title="Standing pay" onClose={() => setSalary(null)}>
          <form className="grid gap-3" onSubmit={saveSalary}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Base"><input className={control} type="number" min="0" step="0.001" value={salary.baseSalary} onChange={(event) => setSalary((current) => ({ ...current, baseSalary: event.target.value }))} /></Field>
              <Field label="Allowance"><input className={control} type="number" min="0" step="0.001" value={salary.allowance} onChange={(event) => setSalary((current) => ({ ...current, allowance: event.target.value }))} /></Field>
              <Field label="Deduction"><input className={control} type="number" min="0" step="0.001" value={salary.deduction} onChange={(event) => setSalary((current) => ({ ...current, deduction: event.target.value }))} /></Field>
              <Field label="Overtime / hour"><input className={control} type="number" min="0" step="0.001" value={salary.overtimeRate} onChange={(event) => setSalary((current) => ({ ...current, overtimeRate: event.target.value }))} /></Field>
            </div>
            <Button type="submit">Save salary</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Payslip({ slip }) {
  const { run, item, branding } = slip;
  const address = [item.clinic_address || branding?.address, item.clinic_city || branding?.city].filter(Boolean).join(', ');
  return (
    <article className="payslip-print mx-auto max-w-3xl bg-white p-8 text-ink">
      <header className="flex items-start justify-between gap-6 border-b border-line pb-4">
        <div>
          {branding?.logo_url && <img src={branding.logo_url} alt="" className="mb-2 h-12 object-contain" />}
          <div className="font-display text-3xl">{branding?.name}</div>
          {branding?.legal_name && branding.legal_name !== branding.name && <div className="text-sm">{branding.legal_name}</div>}
          <div className="text-sm">{item.clinic_name}</div>
          <div className="text-sm">{address}</div>
          <div className="text-sm">{item.clinic_phone || branding?.phone} {branding?.email}</div>
        </div>
        <div className="text-right text-sm">
          <div className="font-display text-2xl">Payslip</div>
          <div>{run.period_start} to {run.period_end}</div>
          <div>{run.period_kind} · {run.status}</div>
        </div>
      </header>
      <p className="mt-4 text-sm">{item.full_name} · {item.position}{item.department_name ? ` · ${item.department_name}` : ''}</p>
      <table className="mt-4 w-full text-left text-sm">
        <tbody>
          <tr><td>Base salary</td><td>{money(item.base_salary)}</td></tr>
          <tr><td>Allowance</td><td>{money(item.allowance)}</td></tr>
          <tr><td>Bonus</td><td>{money(item.bonus)}</td></tr>
          <tr><td>Overtime ({item.overtime_hours} h × {money(item.overtime_rate)})</td><td>{money(item.overtime_amount)}</td></tr>
          <tr><td>Deduction</td><td>{money(item.deduction)}</td></tr>
        </tbody>
      </table>
      <div className="mt-4 text-right font-display text-2xl">Net {money(item.net)}</div>
      <footer className="mt-10 border-t border-line pt-3 text-center text-xs text-mute">
        {branding?.name} · {address} · Pay record for {item.clinic_name || 'the clinic'}.
      </footer>
    </article>
  );
}
