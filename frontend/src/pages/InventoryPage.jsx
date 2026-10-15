import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money, when } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, Panel, control } from '../components/ui';

const MOVE = {
  receipt: 'Received',
  sale: 'Dispensed',
  adjustment: 'Adjustment',
  transfer_out: 'Transfer out',
  transfer_in: 'Transfer in',
  return: 'Return'
};

function useStock() {
  const { clinicId, organizationId } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    api('/api/stock').then((next) => { if (active) setData(next); }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [clinicId, organizationId, tick]);
  return { data, error, setError, reload: () => setTick((value) => value + 1) };
}

export default function InventoryPage() {
  const { can, session } = useAuth();
  const stock = useStock();
  const [adding, setAdding] = useState(null);
  const [receiving, setReceiving] = useState(null);
  const [adjusting, setAdjusting] = useState(null);
  const [reorder, setReorder] = useState(null);

  async function saveItem(event) {
    event.preventDefault();
    stock.setError('');
    try {
      await api('/api/medicines', { method: 'POST', body: adding });
      setAdding(null);
      stock.reload();
    } catch (err) {
      stock.setError(err.message);
    }
  }

  async function saveReorder(event) {
    event.preventDefault();
    stock.setError('');
    try {
      await api(`/api/medicines/${reorder.id}`, { method: 'PATCH', body: reorder });
      setReorder(null);
      stock.reload();
    } catch (err) {
      stock.setError(err.message);
    }
  }

  async function receive(event) {
    event.preventDefault();
    stock.setError('');
    try {
      await api('/api/stock/receive', { method: 'POST', body: receiving });
      setReceiving(null);
      stock.reload();
    } catch (err) {
      stock.setError(err.message);
    }
  }

  async function adjust(event) {
    event.preventDefault();
    stock.setError('');
    try {
      await api('/api/stock/adjust', { method: 'POST', body: adjusting });
      setAdjusting(null);
      stock.reload();
    } catch (err) {
      stock.setError(err.message);
    }
  }

  const data = stock.data;
  const write = can('inventory.write');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl">Inventory</h1>
          <p className="text-mute">Batches, expiry, and every stock change. Purchases are received from <Link className="text-moss" to="/app/vendor-bills">Vendor billing</Link>.</p>
        </div>
        {write && (
          <div className="flex flex-wrap gap-2">
            <Button tone="ghost" onClick={() => setAdding({ name: '', genericName: '', form: '', strength: '', unit: 'tablet', reorderLevel: 20, sellPrice: 0, categoryId: '', controlled: false, maxDispenseQty: '', minDaysBetween: '' })}>Add item</Button>
            <Button onClick={() => setReceiving({ medicineId: '', batchNo: '', expiryOn: '', quantity: 1, costPrice: 0, reason: 'Opening stock' })}>Receive batch</Button>
          </div>
        )}
      </div>
      {stock.error && <p className="text-sm text-red-800">{stock.error}</p>}
      {data && (
        <div className="grid gap-3 lg:grid-cols-3">
          <Alert title="Expired" rows={data.alerts.expired} empty="No expired stock on hand." render={(batch) => `${batch.medicine_name} · ${batch.batch_no} · ${batch.expiry_on} · ${batch.quantity}`} />
          <Alert title="Expiring in 90 days" rows={data.alerts.expiring} empty="Nothing expires in the next 90 days." render={(batch) => `${batch.medicine_name} · ${batch.batch_no} · ${batch.expiry_on} · ${batch.quantity}`} />
          <Alert title="Below reorder point" rows={data.alerts.low} empty="Every item is above its reorder point." render={(item) => `${item.name} · ${item.on_hand} ${item.unit} · reorder ${item.reorder_level}`} />
        </div>
      )}
      <Panel title="Items">
        <div className="grid gap-3 md:grid-cols-2">
          {(data?.items || []).map((item) => (
            <article key={item.id} className="rounded-2xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{item.name}</div>
                  <div className="text-sm text-mute">{[item.category_name, item.generic_name, item.strength, item.form].filter(Boolean).join(' · ')}{item.controlled ? ' · controlled' : ''}</div>
                </div>
                <Badge tone={item.on_hand <= item.reorder_level ? 'red' : 'moss'}>{item.on_hand} {item.unit}</Badge>
              </div>
              <div className="mt-2 text-sm text-mute">Reorder {item.reorder_level} · {money(item.sell_price)} · next expiry {item.next_expiry || '—'}</div>
              {write && (
                <button className="mt-2 text-sm text-moss" type="button" onClick={() => setReorder({
                  id: item.id, name: item.name, reorderLevel: item.reorder_level, sellPrice: item.sell_price,
                  categoryId: item.category_id || '', controlled: Boolean(item.controlled),
                  maxDispenseQty: item.max_dispense_qty ?? '', minDaysBetween: item.min_days_between ?? ''
                })}>Edit item</button>
              )}
            </article>
          ))}
        </div>
      </Panel>
      <Panel title="Batches" action={write ? <Button tone="ghost" onClick={() => data?.batches?.[0] && setAdjusting({ batchId: data.batches[0].id, quantity: -1, reason: '' })}>Adjust stock</Button> : null}>
        {(data?.batches || []).map((batch) => {
          const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          const expired = batch.expiry_on && batch.expiry_on < today && batch.quantity > 0;
          return (
            <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
              <div>
                <div className="font-medium">{batch.medicine_name} · {batch.batch_no}</div>
                <div className="text-mute">{batch.clinic_name}{batch.supplier_name ? ` · ${batch.supplier_name}` : ''} · cost {money(batch.cost_price)}</div>
              </div>
              <div className="flex items-center gap-2">
                <span>{batch.quantity} {batch.unit}</span>
                {expired ? <Badge tone="red">expired {batch.expiry_on}</Badge> : <span className="text-mute">{batch.expiry_on || 'No expiry'}</span>}
              </div>
            </div>
          );
        })}
        {data && !data.batches.length && <p className="text-sm text-mute">No batches yet. Receive stock or record a vendor bill.</p>}
      </Panel>
      <Panel title="Movement history">
        {(data?.movements || []).map((row) => (
          <div key={row.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
            <div>
              <div>{MOVE[row.movement_type] || row.movement_type} · {row.medicine_name}{row.batch_no ? ` · ${row.batch_no}` : ''}</div>
              <div className="text-mute">{row.reason}{row.created_by_name ? ` · ${row.created_by_name}` : ''} · {when(row.created_at)}</div>
            </div>
            <span>{row.quantity > 0 ? '+' : ''}{row.quantity}</span>
          </div>
        ))}
        {data && !data.movements.length && <p className="text-sm text-mute">Stock movements will appear here.</p>}
      </Panel>
      {adding && (
        <Modal title="Add item" onClose={() => setAdding(null)}>
          <form className="grid gap-3" onSubmit={saveItem}>
            <Field label="Name"><input className={control} required value={adding.name} onChange={(event) => setAdding((current) => ({ ...current, name: event.target.value }))} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Generic"><input className={control} value={adding.genericName} onChange={(event) => setAdding((current) => ({ ...current, genericName: event.target.value }))} /></Field>
              <Field label="Form"><input className={control} value={adding.form} onChange={(event) => setAdding((current) => ({ ...current, form: event.target.value }))} /></Field>
              <Field label="Strength"><input className={control} value={adding.strength} onChange={(event) => setAdding((current) => ({ ...current, strength: event.target.value }))} /></Field>
              <Field label="Unit"><input className={control} value={adding.unit} onChange={(event) => setAdding((current) => ({ ...current, unit: event.target.value }))} /></Field>
              <Field label="Reorder point"><input className={control} type="number" min="0" step="1" value={adding.reorderLevel} onChange={(event) => setAdding((current) => ({ ...current, reorderLevel: event.target.value }))} /></Field>
              <Field label="Sell price"><input className={control} type="number" min="0" step="0.001" value={adding.sellPrice} onChange={(event) => setAdding((current) => ({ ...current, sellPrice: event.target.value }))} /></Field>
              <Field label="Category">
                <select className={control} value={adding.categoryId} onChange={(event) => setAdding((current) => ({ ...current, categoryId: event.target.value }))}>
                  <option value="">None</option>
                  {(data?.categories || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Quantity limit"><input className={control} type="number" min="1" step="1" value={adding.maxDispenseQty} onChange={(event) => setAdding((current) => ({ ...current, maxDispenseQty: event.target.value }))} /></Field>
              <Field label="Days between dispenses"><input className={control} type="number" min="1" step="1" value={adding.minDaysBetween} onChange={(event) => setAdding((current) => ({ ...current, minDaysBetween: event.target.value }))} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adding.controlled} onChange={(event) => setAdding((current) => ({ ...current, controlled: event.target.checked }))} /> Controlled substance</label>
            <p className="text-sm text-mute">Quantity starts at zero. Stock comes in through a receipt.</p>
            <Button type="submit">Save item</Button>
          </form>
        </Modal>
      )}
      {reorder && (
        <Modal title="Edit item" onClose={() => setReorder(null)}>
          <form className="grid gap-3" onSubmit={saveReorder}>
            <Field label="Name"><input className={control} required value={reorder.name} onChange={(event) => setReorder((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label="Reorder when on hand is at or below"><input className={control} type="number" min="0" step="1" value={reorder.reorderLevel} onChange={(event) => setReorder((current) => ({ ...current, reorderLevel: event.target.value }))} /></Field>
            <Field label="Sell price"><input className={control} type="number" min="0" step="0.001" value={reorder.sellPrice} onChange={(event) => setReorder((current) => ({ ...current, sellPrice: event.target.value }))} /></Field>
            <Field label="Category">
              <select className={control} value={reorder.categoryId} onChange={(event) => setReorder((current) => ({ ...current, categoryId: event.target.value }))}>
                <option value="">None</option>
                {(data?.categories || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Quantity limit"><input className={control} type="number" min="1" step="1" value={reorder.maxDispenseQty} onChange={(event) => setReorder((current) => ({ ...current, maxDispenseQty: event.target.value }))} /></Field>
            <Field label="Days between dispenses"><input className={control} type="number" min="1" step="1" value={reorder.minDaysBetween} onChange={(event) => setReorder((current) => ({ ...current, minDaysBetween: event.target.value }))} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reorder.controlled} onChange={(event) => setReorder((current) => ({ ...current, controlled: event.target.checked }))} /> Controlled substance</label>
            <Button type="submit">Save</Button>
          </form>
        </Modal>
      )}
      {receiving && (
        <Modal title="Receive batch" onClose={() => setReceiving(null)}>
          <form className="grid gap-3" onSubmit={receive}>
            <Field label="Item">
              <select className={control} required value={receiving.medicineId} onChange={(event) => setReceiving((current) => ({ ...current, medicineId: event.target.value }))}>
                <option value="">Choose</option>
                {(data?.items || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Batch"><input className={control} required value={receiving.batchNo} onChange={(event) => setReceiving((current) => ({ ...current, batchNo: event.target.value }))} /></Field>
              <Field label="Expiry"><input className={control} type="date" required value={receiving.expiryOn} onChange={(event) => setReceiving((current) => ({ ...current, expiryOn: event.target.value }))} /></Field>
              <Field label="Quantity"><input className={control} type="number" min="1" step="1" required value={receiving.quantity} onChange={(event) => setReceiving((current) => ({ ...current, quantity: event.target.value }))} /></Field>
              <Field label="Cost"><input className={control} type="number" min="0" step="0.001" value={receiving.costPrice} onChange={(event) => setReceiving((current) => ({ ...current, costPrice: event.target.value }))} /></Field>
            </div>
            <Field label="Reason"><input className={control} required minLength={3} value={receiving.reason} onChange={(event) => setReceiving((current) => ({ ...current, reason: event.target.value }))} /></Field>
            <Button type="submit">Post receipt</Button>
          </form>
        </Modal>
      )}
      {adjusting && (
        <Modal title="Stock adjustment" onClose={() => setAdjusting(null)}>
          <form className="grid gap-3" onSubmit={adjust}>
            <p className="text-sm text-mute">Authorized by {session?.user?.fullName}. The change is stored with this reason.</p>
            <Field label="Batch">
              <select className={control} required value={adjusting.batchId} onChange={(event) => setAdjusting((current) => ({ ...current, batchId: event.target.value }))}>
                {(data?.batches || []).map((batch) => <option key={batch.id} value={batch.id}>{batch.medicine_name} · {batch.batch_no} · {batch.quantity}</option>)}
              </select>
            </Field>
            <Field label="Units to add or remove"><input className={control} type="number" step="1" required value={adjusting.quantity} onChange={(event) => setAdjusting((current) => ({ ...current, quantity: event.target.value }))} /></Field>
            <Field label="Reason"><input className={control} required minLength={3} value={adjusting.reason} onChange={(event) => setAdjusting((current) => ({ ...current, reason: event.target.value }))} /></Field>
            <Button type="submit">Post adjustment</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Alert({ title, rows, empty, render }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-4">
      <h2 className="font-display text-xl">{title}</h2>
      <div className="mt-2 space-y-1 text-sm">
        {rows.map((row, index) => <div key={row.id || index}>{render(row)}</div>)}
        {!rows.length && <p className="text-mute">{empty}</p>}
      </div>
    </section>
  );
}
