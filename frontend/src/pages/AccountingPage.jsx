import { useEffect, useState } from 'react';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, Panel, control } from '../components/ui';

function muscatToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function monthStart() {
  return `${muscatToday().slice(0, 8)}01`;
}

export default function AccountingPage() {
  const { can, clinicId, organizationId } = useAuth();
  const [filters, setFilters] = useState({ from: monthStart(), to: muscatToday(), source: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [entry, setEntry] = useState(null);

  function load() {
    const params = new URLSearchParams();
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    if (filters.source) params.set('source', filters.source);
    api(`/api/accounting?${params}`).then(setData).catch((err) => setError(err.message));
  }

  useEffect(() => { load(); }, [filters.from, filters.to, filters.source, clinicId, organizationId]);

  async function saveEntry(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/accounting/entries', { method: 'POST', body: entry });
      setEntry(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const accounts = data?.accounts || [];
  const categories = accounts.filter((account) => account.kind === entry?.direction);
  const cash = accounts.find((account) => account.code === '1000');
  const receivables = accounts.find((account) => account.code === '1100');
  const payables = accounts.find((account) => account.code === '2000');
  const statement = data?.profitAndLoss;
  const cashFlow = data?.cashFlow;
  const period = statement?.from || statement?.to
    ? `${statement.from || 'Start'} to ${statement.to || 'today'}`
    : 'All activity';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Accounting</h1>
          <p className="text-mute">Income, expenses, and the cash that moved with them.</p>
        </div>
        {can('accounting.write') && data && (
          <Button onClick={() => setEntry({ direction: 'income', accountCode: '4100', amount: '', memo: '', entryOn: muscatToday() })}>Record transaction</Button>
        )}
      </div>
      {error && <p className="text-sm text-red-800">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <input className={control} type="date" aria-label="From" value={filters.from} onChange={(event) => setFilters((current) => ({ ...current, from: event.target.value }))} />
        <input className={control} type="date" aria-label="To" value={filters.to} onChange={(event) => setFilters((current) => ({ ...current, to: event.target.value }))} />
        <select className={control} aria-label="Transaction type" value={filters.source} onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))}>
          <option value="">All types</option>
          {(data?.types || []).map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </div>
      <p className="text-sm text-mute">Dates set the statements. Type narrows the history.</p>
      {!data && !error && <p className="text-mute">Loading the ledger…</p>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-3xl bg-white p-4"><div className="text-sm text-mute">Cash on hand</div><div className="font-display text-3xl">{money(cash?.balance)}</div></div>
            <div className="rounded-3xl bg-white p-4"><div className="text-sm text-mute">Profit · {period}</div><div className="font-display text-3xl">{money(statement.net)}</div></div>
            <div className="rounded-3xl bg-white p-4"><div className="text-sm text-mute">Owed by patients</div><div className="font-display text-3xl">{money(receivables?.balance)}</div></div>
            <div className="rounded-3xl bg-white p-4"><div className="text-sm text-mute">Owed to vendors</div><div className="font-display text-3xl">{money(payables?.balance)}</div></div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Profit and loss">
              <p className="text-sm text-mute">{period}</p>
              <h3 className="mt-4 text-sm font-medium">Income</h3>
              {statement.income.map((row) => (
                <div key={row.code} className="flex justify-between gap-3 py-1 text-sm"><span>{row.name}</span><span>{money(row.amount)}</span></div>
              ))}
              {!statement.income.length && <p className="py-1 text-sm text-mute">No income in this period.</p>}
              <div className="flex justify-between gap-3 border-t border-line py-2 text-sm font-medium"><span>Total income</span><span>{money(statement.totalIncome)}</span></div>
              <h3 className="mt-3 text-sm font-medium">Expenses</h3>
              {statement.expenses.map((row) => (
                <div key={row.code} className="flex justify-between gap-3 py-1 text-sm"><span>{row.name}</span><span>{money(row.amount)}</span></div>
              ))}
              {!statement.expenses.length && <p className="py-1 text-sm text-mute">No expenses in this period.</p>}
              <div className="flex justify-between gap-3 border-t border-line py-2 text-sm font-medium"><span>Total expenses</span><span>{money(statement.totalExpense)}</span></div>
              <div className="flex justify-between gap-3 pt-2 font-medium"><span>Net profit</span><span>{money(statement.net)}</span></div>
            </Panel>
            <Panel title="Cash flow">
              <p className="text-sm text-mute">{period}</p>
              <div className="mt-4 flex justify-between gap-3 text-sm"><span>Opening cash</span><span>{money(cashFlow.opening)}</span></div>
              <h3 className="mt-4 text-sm font-medium">Cash in</h3>
              {cashFlow.inflows.map((row) => (
                <div key={row.source} className="flex justify-between gap-3 py-1 text-sm"><span>{row.label}</span><span>{money(row.amount)}</span></div>
              ))}
              {!cashFlow.inflows.length && <p className="py-1 text-sm text-mute">No cash came in.</p>}
              <h3 className="mt-3 text-sm font-medium">Cash out</h3>
              {cashFlow.outflows.map((row) => (
                <div key={row.source} className="flex justify-between gap-3 py-1 text-sm"><span>{row.label}</span><span>{money(row.amount)}</span></div>
              ))}
              {!cashFlow.outflows.length && <p className="py-1 text-sm text-mute">No cash went out.</p>}
              <div className="mt-3 flex justify-between gap-3 border-t border-line py-2 text-sm font-medium"><span>Net cash</span><span>{money(cashFlow.net)}</span></div>
              <div className="flex justify-between gap-3 font-medium"><span>Closing cash</span><span>{money(cashFlow.closing)}</span></div>
            </Panel>
          </div>
          <Panel title="Account balances">
            {accounts.map((account) => (
              <div key={account.code} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
                <span>{account.code} · {account.name}</span>
                <span className="text-mute capitalize">{account.kind} · {money(account.balance)}</span>
              </div>
            ))}
          </Panel>
          <Panel title="Transaction history">
            {data.entries.map((item) => (
              <div key={item.id} className="border-b border-line py-3 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium">{item.memo}</div>
                  <Badge>{item.label}</Badge>
                </div>
                <div className="mt-1 text-sm text-mute">{item.entry_on} · recorded {when(item.created_at)} · {money(item.amount)}</div>
                <div className="mt-1 text-sm text-mute">
                  {item.lines.filter((line) => line.debit > 0 || line.credit > 0).map((line) => (
                    <span key={line.code} className="mr-3">{line.debit > 0 ? 'Dr' : 'Cr'} {line.code} {line.name} {money(line.debit || line.credit)}</span>
                  ))}
                </div>
              </div>
            ))}
            {!data.entries.length && <p className="text-sm text-mute">No transactions in this view.</p>}
          </Panel>
        </>
      )}
      {entry && (
        <Modal title={entry.direction === 'expense' ? 'Record expense' : 'Record income'} onClose={() => setEntry(null)}>
          <form className="grid gap-3" onSubmit={saveEntry}>
            <Field label="Type">
              <select className={control} value={entry.direction} onChange={(event) => setEntry((current) => ({ ...current, direction: event.target.value, accountCode: event.target.value === 'expense' ? '5400' : '4100' }))}>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
            </Field>
            <Field label="Category">
              <select className={control} required value={entry.accountCode} onChange={(event) => setEntry((current) => ({ ...current, accountCode: event.target.value }))}>
                {categories.map((account) => <option key={account.code} value={account.code}>{account.code} · {account.name}</option>)}
              </select>
            </Field>
            <Field label="Amount"><input className={control} type="number" min="0" step="0.001" required value={entry.amount} onChange={(event) => setEntry((current) => ({ ...current, amount: event.target.value }))} /></Field>
            <Field label="Date"><input className={control} type="date" required value={entry.entryOn} onChange={(event) => setEntry((current) => ({ ...current, entryOn: event.target.value }))} /></Field>
            <Field label="Description"><input className={control} required value={entry.memo} onChange={(event) => setEntry((current) => ({ ...current, memo: event.target.value }))} /></Field>
            <p className="text-sm text-mute">Income adds to cash. An expense pays cash out.</p>
            <Button type="submit">Post to the ledger</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
