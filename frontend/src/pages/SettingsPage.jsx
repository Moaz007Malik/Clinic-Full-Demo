import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, money } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge, Button, Field, Modal, Panel, control, statusTone } from '../components/ui';

const TABS = [
  ['company', 'Company Information'],
  ['departments', 'Departments'],
  ['services', 'Services'],
  ['vendors', 'Vendors'],
  ['users', 'Users'],
  ['data', 'Data Management'],
  ['tax', 'Tax']
];

function muscatRange() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { from: `${today.slice(0, 8)}01`, to: today };
}

function companyForm(organization) {
  const settings = organization?.settings || {};
  const social = settings.social || {};
  const documents = settings.documents || {};
  return {
    name: organization?.name || '',
    legalName: organization?.legal_name || '',
    email: organization?.email || '',
    phone: organization?.phone || '',
    website: organization?.website || '',
    address: organization?.address || '',
    city: organization?.city || '',
    country: organization?.country || '',
    logoUrl: organization?.logo_url || '',
    primaryColor: organization?.primary_color || '#1c6b52',
    taxNumber: settings.taxNumber || '',
    registrationNumber: settings.registrationNumber || '',
    description: settings.description || '',
    specialties: settings.specialties || '',
    facebook: social.facebook || '',
    instagram: social.instagram || '',
    x: social.x || '',
    linkedin: social.linkedin || '',
    header: documents.header || '',
    footer: documents.footer || '',
    prescriptionPhone: documents.prescriptionPhone || '',
    prescriptionEmail: documents.prescriptionEmail || '',
    prescriptionAddress: documents.prescriptionAddress || ''
  };
}

function nestDepartments(departments) {
  const ids = new Set(departments.map((item) => item.id));
  const children = new Map();
  for (const item of departments) {
    const key = item.parent_id && ids.has(item.parent_id) ? item.parent_id : 'root';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(item);
  }
  const rows = [];
  function walk(key, depth) {
    for (const item of children.get(key) || []) {
      rows.push({ ...item, depth });
      walk(item.id, depth + 1);
    }
  }
  walk('root', 0);
  return rows;
}

export default function SettingsPage() {
  const { session } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'company';
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-4xl">Settings</h1>
        <p className="text-sm text-mute">Company profile, departments, services, vendors, users, data, and tax.</p>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm ${tab === id ? 'border-moss font-medium text-moss' : 'border-transparent text-mute'}`}
            type="button"
            onClick={() => setParams({ tab: id })}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'company' && <CompanyTab organization={session.organization} />}
      {tab === 'departments' && <DepartmentsTab />}
      {tab === 'services' && <ServicesTab />}
      {tab === 'vendors' && <VendorsTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'data' && <DataTab />}
      {tab === 'tax' && <TaxTab />}
    </div>
  );
}

function CompanyTab({ organization }) {
  const { session, refresh } = useAuth();
  const [form, setForm] = useState(() => companyForm(organization));
  const [plans, setPlans] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api('/api/plans').then((data) => setPlans(data.plans || [])).catch(() => {}); }, []);

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onLogo(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      setError('Upload a PNG, JPEG, or WebP logo.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((current) => ({ ...current, logoUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const settings = {
        ...(organization?.settings || {}),
        taxNumber: form.taxNumber,
        registrationNumber: form.registrationNumber,
        description: form.description,
        specialties: form.specialties,
        social: { facebook: form.facebook, instagram: form.instagram, x: form.x, linkedin: form.linkedin },
        documents: {
          header: form.header,
          footer: form.footer,
          prescriptionPhone: form.prescriptionPhone,
          prescriptionEmail: form.prescriptionEmail,
          prescriptionAddress: form.prescriptionAddress
        }
      };
      await api('/api/organization', {
        method: 'PATCH',
        body: {
          name: form.name, legalName: form.legalName, email: form.email, phone: form.phone, website: form.website,
          address: form.address, city: form.city, country: form.country, logoUrl: form.logoUrl, primaryColor: form.primaryColor, settings
        }
      });
      await refresh();
      setMessage('Company information saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function setPharmacy() {
    const enabled = organization?.settings?.pharmacyEnabled === false;
    await api('/api/organization', { method: 'PATCH', body: { settings: { pharmacyEnabled: enabled } } });
    await refresh();
    setMessage(enabled ? 'Pharmacy is on.' : 'Pharmacy is off.');
  }

  async function changePlan(planKey) {
    const result = await api('/api/subscription', { method: 'POST', body: { planKey, billingCycle: 'monthly' } });
    setMessage(`Moved to ${result.plan.name}. Invoice ${result.invoice} recorded as paid in the demo ledger.`);
    await refresh();
  }

  return (
    <div className="space-y-5">
      {error && <p className="text-sm text-red-800">{error}</p>}
      {message && <p className="text-sm">{message}</p>}
      <form className="space-y-5" onSubmit={save}>
        <Panel title="Company Information">
          <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
            <div className="rounded-3xl border border-dashed border-line p-4 text-center">
              {form.logoUrl ? <img src={form.logoUrl} alt="" className="mx-auto mb-3 h-24 w-24 rounded-2xl object-contain" /> : <div className="mx-auto mb-3 grid h-24 w-24 place-items-center rounded-2xl bg-sand text-sm text-mute">No logo</div>}
              <label className="inline-flex cursor-pointer rounded-full border border-line px-4 py-2 text-sm">
                Upload logo
                <input className="hidden" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onLogo} />
              </label>
              <p className="mt-2 text-xs text-mute">Square image, max 2 MB</p>
              {form.logoUrl && <button className="mt-2 text-sm text-copper" type="button" onClick={() => set('logoUrl', '')}>Remove logo</button>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Clinic name"><input className={control} required value={form.name} onChange={(event) => set('name', event.target.value)} /></Field>
              <Field label="Legal name"><input className={control} value={form.legalName} onChange={(event) => set('legalName', event.target.value)} /></Field>
              <Field label="Phone"><input className={control} value={form.phone} onChange={(event) => set('phone', event.target.value)} /></Field>
              <Field label="Email"><input className={control} type="email" value={form.email} onChange={(event) => set('email', event.target.value)} /></Field>
              <Field label="Address"><input className={control} value={form.address} onChange={(event) => set('address', event.target.value)} /></Field>
              <Field label="City"><input className={control} value={form.city} onChange={(event) => set('city', event.target.value)} /></Field>
              <Field label="Country"><input className={control} value={form.country} onChange={(event) => set('country', event.target.value)} /></Field>
              <Field label="Website"><input className={control} value={form.website} onChange={(event) => set('website', event.target.value)} /></Field>
              <Field label="Tax number"><input className={control} value={form.taxNumber} onChange={(event) => set('taxNumber', event.target.value)} /></Field>
              <Field label="Registration number"><input className={control} value={form.registrationNumber} onChange={(event) => set('registrationNumber', event.target.value)} /></Field>
              <Field label="Brand color"><input className={control} type="color" value={form.primaryColor} onChange={(event) => set('primaryColor', event.target.value)} /></Field>
            </div>
          </div>
          <div className="mt-4 grid gap-3">
            <Field label="Description"><textarea className={control} rows={3} value={form.description} onChange={(event) => set('description', event.target.value)} /></Field>
            <Field label="Specialties"><input className={control} value={form.specialties} onChange={(event) => set('specialties', event.target.value)} placeholder="Family medicine, pediatrics, dental" /></Field>
          </div>
        </Panel>
        <Panel title="Social links">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Facebook"><input className={control} value={form.facebook} onChange={(event) => set('facebook', event.target.value)} /></Field>
            <Field label="Instagram"><input className={control} value={form.instagram} onChange={(event) => set('instagram', event.target.value)} /></Field>
            <Field label="X"><input className={control} value={form.x} onChange={(event) => set('x', event.target.value)} /></Field>
            <Field label="LinkedIn"><input className={control} value={form.linkedin} onChange={(event) => set('linkedin', event.target.value)} /></Field>
          </div>
        </Panel>
        <Panel title="Documents">
          <p className="mb-3 text-sm text-mute">Header and footer print on prescriptions, invoices, and the tax report. Prescription contact can differ from the main clinic phone.</p>
          <div className="grid gap-3">
            <Field label="Header"><textarea className={control} rows={2} value={form.header} onChange={(event) => set('header', event.target.value)} /></Field>
            <Field label="Footer"><textarea className={control} rows={2} value={form.footer} onChange={(event) => set('footer', event.target.value)} /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Prescription phone"><input className={control} value={form.prescriptionPhone} onChange={(event) => set('prescriptionPhone', event.target.value)} /></Field>
              <Field label="Prescription email"><input className={control} value={form.prescriptionEmail} onChange={(event) => set('prescriptionEmail', event.target.value)} /></Field>
              <Field label="Prescription address"><input className={control} value={form.prescriptionAddress} onChange={(event) => set('prescriptionAddress', event.target.value)} /></Field>
            </div>
          </div>
          <Button className="mt-4" type="submit">Save company</Button>
        </Panel>
      </form>
      <Panel title="Pharmacy">
        <p className="text-sm text-mute">Turn the pharmacy desk on when this clinic dispenses medicines and supplies. The Pharmacy page stays hidden while it is off.</p>
        <Button className="mt-3" tone={organization?.settings?.pharmacyEnabled === false ? 'solid' : 'ghost'} onClick={setPharmacy}>
          {organization?.settings?.pharmacyEnabled === false ? 'Enable pharmacy' : 'Disable pharmacy'}
        </Button>
      </Panel>
      <Panel title="Subscription">
        <p className="mb-3 text-sm">Current plan: {session.subscription?.plan_name} · {session.subscription?.status}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {plans.map((plan) => (
            <button key={plan.id} className="rounded-3xl border border-line p-4 text-left" type="button" onClick={() => changePlan(plan.key)}>
              <div className="font-display text-2xl">{plan.name}</div>
              <div>{money(plan.price_monthly)} / month</div>
              <div className="text-sm text-mute">{plan.max_branches ? `${plan.max_branches} branches` : 'Unlimited branches'} · {plan.max_users ? `${plan.max_users} users` : 'Unlimited users'}</div>
            </button>
          ))}
        </div>
      </Panel>
      <MfaCard />
    </div>
  );
}

function DepartmentsTab() {
  const { clinicId, organizationId } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({ name: '', code: '', parentId: '' });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const rows = useMemo(() => nestDepartments(departments.filter((item) => !clinicId || item.clinic_id === clinicId)), [departments, clinicId]);

  function load() {
    api('/api/facilities').then((data) => setDepartments(data.departments || [])).catch((err) => setError(err.message));
  }
  useEffect(() => { load(); }, [clinicId, organizationId]);

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/departments', { method: 'POST', body: { ...form, clinicId, parentId: form.parentId || null } });
      setForm({ name: '', code: '', parentId: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/departments/${editing.id}`, { method: 'PATCH', body: { ...editing, parentId: editing.parentId || null } });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(item) {
    setError('');
    try {
      await api(`/api/departments/${item.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-800">{error}</p>}
      <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-4" onSubmit={save}>
        <Field label="Name"><input className={control} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></Field>
        <Field label="Code"><input className={control} value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} /></Field>
        <Field label="Reports to">
          <select className={control} value={form.parentId} onChange={(event) => setForm((current) => ({ ...current, parentId: event.target.value }))}>
            <option value="">Top level</option>
            {rows.map((item) => <option key={item.id} value={item.id}>{`${'· '.repeat(item.depth)}${item.name}`}</option>)}
          </select>
        </Field>
        <div className="flex items-end"><Button type="submit">Add department</Button></div>
      </form>
      <div className="space-y-2">
        {rows.map((item) => (
          <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4" style={{ marginLeft: `${item.depth * 1.25}rem` }}>
            <div>
              <div className="font-medium">{item.name}</div>
              <div className="text-sm text-mute">{item.code}{item.parent_name ? ` · under ${item.parent_name}` : ''} · {item.clinic_name}</div>
            </div>
            <div className="flex gap-2">
              <Button tone="ghost" onClick={() => setEditing({ id: item.id, name: item.name, code: item.code, parentId: item.parent_id || '', clinicId: item.clinic_id })}>Edit</Button>
              <Button tone="ghost" onClick={() => remove(item)}>Delete</Button>
            </div>
          </article>
        ))}
        {!rows.length && <p className="text-sm text-mute">No departments at this branch yet.</p>}
      </div>
      {editing && (
        <Modal title="Edit department" onClose={() => setEditing(null)}>
          <form className="grid gap-3" onSubmit={saveEdit}>
            <Field label="Name"><input className={control} required value={editing.name} onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label="Code"><input className={control} value={editing.code} onChange={(event) => setEditing((current) => ({ ...current, code: event.target.value }))} /></Field>
            <Field label="Reports to">
              <select className={control} value={editing.parentId} onChange={(event) => setEditing((current) => ({ ...current, parentId: event.target.value }))}>
                <option value="">Top level</option>
                {rows.filter((item) => item.id !== editing.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <Button type="submit">Save department</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function ServicesTab() {
  const { clinicId, organizationId } = useAuth();
  const [services, setServices] = useState([]);
  const [prices, setPrices] = useState([]);
  const [form, setForm] = useState({ name: '', category: 'consultation', price: '', durationMinutes: 20 });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  function load() {
    api('/api/facilities').then((data) => {
      setServices(data.services || []);
      setPrices(data.prices || []);
    }).catch((err) => setError(err.message));
  }
  useEffect(() => { load(); }, [clinicId, organizationId]);

  function clinicPrice(service) {
    const match = prices.find((item) => item.service_id === service.id && item.clinic_id === clinicId);
    return match ? match.price : service.base_price;
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      const created = await api('/api/services', { method: 'POST', body: form });
      if (clinicId) await api('/api/service-prices', { method: 'POST', body: { serviceId: created.service.id, clinicId, price: Number(form.price || 0) } });
      setForm({ name: '', category: 'consultation', price: '', durationMinutes: 20 });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/services/${editing.id}`, { method: 'PATCH', body: editing });
      if (clinicId) await api('/api/service-prices', { method: 'POST', body: { serviceId: editing.id, clinicId, price: Number(editing.price || 0) } });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-800">{error}</p>}
      <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-5" onSubmit={save}>
        <Field label="Service"><input className={control} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></Field>
        <Field label="Category"><input className={control} value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} /></Field>
        <Field label="Price"><input className={control} type="number" min="0" step="0.001" required value={form.price} onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} /></Field>
        <Field label="Minutes"><input className={control} type="number" min="5" value={form.durationMinutes} onChange={(event) => setForm((current) => ({ ...current, durationMinutes: event.target.value }))} /></Field>
        <div className="flex items-end"><Button type="submit">Add service</Button></div>
      </form>
      <div className="grid gap-3 md:grid-cols-2">
        {services.map((service) => (
          <article key={service.id} className="rounded-3xl bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium">{service.name}</div>
                <div className="text-sm text-mute">{service.category} · {service.duration_minutes} min · {money(clinicPrice(service))}</div>
              </div>
              <Badge tone={service.active ? 'moss' : 'red'}>{service.active ? 'active' : 'inactive'}</Badge>
            </div>
            <div className="mt-3 flex gap-2">
              <Button tone="ghost" onClick={() => setEditing({ id: service.id, name: service.name, category: service.category, price: clinicPrice(service), durationMinutes: service.duration_minutes, active: service.active })}>Edit</Button>
              <Button tone="ghost" onClick={async () => { await api(`/api/services/${service.id}`, { method: 'DELETE' }); load(); }}>Delete</Button>
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <Modal title="Edit service" onClose={() => setEditing(null)}>
          <form className="grid gap-3" onSubmit={saveEdit}>
            <Field label="Service"><input className={control} required value={editing.name} onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label="Category"><input className={control} value={editing.category} onChange={(event) => setEditing((current) => ({ ...current, category: event.target.value }))} /></Field>
            <Field label="Price at this branch"><input className={control} type="number" min="0" step="0.001" value={editing.price} onChange={(event) => setEditing((current) => ({ ...current, price: event.target.value }))} /></Field>
            <Field label="Minutes"><input className={control} type="number" min="5" value={editing.durationMinutes} onChange={(event) => setEditing((current) => ({ ...current, durationMinutes: event.target.value }))} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.active} onChange={(event) => setEditing((current) => ({ ...current, active: event.target.checked }))} /> Active</label>
            <Button type="submit">Save service</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function VendorsTab() {
  const { organizationId } = useAuth();
  const [vendors, setVendors] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const blank = { name: '', phone: '', email: '', address: '', contactName: '', taxNumber: '' };

  function load() {
    api('/api/suppliers').then((data) => setVendors(data.suppliers || [])).catch((err) => setError(err.message));
  }
  useEffect(() => { load(); }, [organizationId]);

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await api(form.id ? `/api/suppliers/${form.id}` : '/api/suppliers', { method: form.id ? 'PATCH' : 'POST', body: form });
      setForm(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-800">{error}</p>}
      <Button onClick={() => setForm(blank)}>Add vendor</Button>
      <div className="grid gap-3 md:grid-cols-2">
        {vendors.map((item) => (
          <article key={item.id} className="rounded-3xl bg-white p-4">
            <div className="font-medium">{item.name}</div>
            <div className="text-sm text-mute">{[item.contact_name, item.phone, item.email, item.address, item.tax_number && `Tax ${item.tax_number}`].filter(Boolean).join(' · ') || 'No details yet'}</div>
            <Button className="mt-3" tone="ghost" onClick={() => setForm({ id: item.id, name: item.name, phone: item.phone || '', email: item.email || '', address: item.address || '', contactName: item.contact_name || '', taxNumber: item.tax_number || '' })}>Edit</Button>
          </article>
        ))}
      </div>
      {form && (
        <Modal title={form.id ? 'Edit vendor' : 'Add vendor'} onClose={() => setForm(null)}>
          <form className="grid gap-3" onSubmit={save}>
            <Field label="Name"><input className={control} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label="Contact"><input className={control} value={form.contactName} onChange={(event) => setForm((current) => ({ ...current, contactName: event.target.value }))} /></Field>
            <Field label="Phone"><input className={control} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></Field>
            <Field label="Email"><input className={control} type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} /></Field>
            <Field label="Address"><input className={control} value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} /></Field>
            <Field label="Tax number"><input className={control} value={form.taxNumber} onChange={(event) => setForm((current) => ({ ...current, taxNumber: event.target.value }))} /></Field>
            <Button type="submit">Save vendor</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function UsersTab() {
  const { session, clinicId, organizationId } = useAuth();
  const [data, setData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({ fullName: '', email: '', password: '', roleId: '', departmentIds: [] });
  const [roleForm, setRoleForm] = useState({ name: '', permissions: [] });
  const [editingRole, setEditingRole] = useState(null);
  const [reset, setReset] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function load() {
    api('/api/users').then(setData).catch((err) => setError(err.message));
    api('/api/facilities').then((next) => setDepartments((next.departments || []).filter((item) => !clinicId || item.clinic_id === clinicId))).catch(() => {});
  }
  useEffect(() => { load(); }, [clinicId, organizationId]);

  const catalog = data?.catalog || [];
  const modules = [...new Set(catalog.map((item) => item.module))];

  async function createUser(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/users', { method: 'POST', body: { ...form, clinicId } });
      setForm({ fullName: '', email: '', password: '', roleId: '', departmentIds: [] });
      setMessage('User added.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function patchUser(id, body) {
    setError('');
    try {
      await api(`/api/users/${id}`, { method: 'PATCH', body });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/users/${reset.id}/password`, { method: 'POST', body: { password: reset.password } });
      setReset(null);
      setMessage('Password reset.');
    } catch (err) {
      setError(err.message);
    }
  }

  function togglePermission(list, key, setter) {
    setter((current) => ({
      ...current,
      permissions: current.permissions.includes(key) ? current.permissions.filter((item) => item !== key) : [...current.permissions, key]
    }));
  }

  async function createRole(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/roles', { method: 'POST', body: roleForm });
      setRoleForm({ name: '', permissions: [] });
      setMessage('Role created.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveRole(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/roles/${editingRole.id}`, { method: 'PATCH', body: { permissions: editingRole.permissions } });
      setEditingRole(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-5">
      {error && <p className="text-sm text-red-800">{error}</p>}
      {message && <p className="text-sm">{message}</p>}
      <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-2" onSubmit={createUser}>
        <Field label="Name"><input className={control} required value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} /></Field>
        <Field label="Email"><input className={control} type="email" required value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} /></Field>
        <Field label="Password"><input className={control} type="password" required value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} /></Field>
        <Field label="Role">
          <select className={control} required value={form.roleId} onChange={(event) => setForm((current) => ({ ...current, roleId: event.target.value }))}>
            <option value="">Choose</option>
            {(data?.roles || []).filter((role) => role.key !== 'super_admin').map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
          </select>
        </Field>
        <div className="md:col-span-2">
          <div className="mb-2 text-sm text-mute">Departments</div>
          <div className="flex flex-wrap gap-3">
            {departments.map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.departmentIds.includes(item.id)} onChange={(event) => setForm((current) => ({ ...current, departmentIds: event.target.checked ? [...current.departmentIds, item.id] : current.departmentIds.filter((id) => id !== item.id) }))} />
                {item.name}
              </label>
            ))}
          </div>
        </div>
        <Button type="submit">Add user</Button>
      </form>
      <div className="space-y-3">
        {(data?.users || []).map((user) => (
          <article key={user.id} className="rounded-3xl bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-medium">{user.full_name}</div>
                <div className="text-sm text-mute">{user.email}</div>
              </div>
              <Badge tone={statusTone(user.status)}>{user.status}</Badge>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <Field label="Role">
                <select className={control} value={user.role_id} onChange={(event) => patchUser(user.id, { roleId: event.target.value })}>
                  {(data?.roles || []).filter((role) => role.key !== 'super_admin').map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select>
              </Field>
              <div className="flex flex-wrap items-end gap-2">
                {user.id !== session.user.id && (
                  <Button tone="ghost" onClick={() => patchUser(user.id, { status: user.status === 'active' ? 'disabled' : 'active' })}>
                    {user.status === 'active' ? 'Deactivate' : 'Activate'}
                  </Button>
                )}
                <Button tone="ghost" onClick={() => setReset({ id: user.id, name: user.full_name, password: '' })}>Reset password</Button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              {departments.map((item) => (
                <label key={item.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={(user.department_ids || []).includes(item.id)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...(user.department_ids || []), item.id]
                        : (user.department_ids || []).filter((id) => id !== item.id);
                      patchUser(user.id, { departmentIds: next });
                    }}
                  />
                  {item.name}
                </label>
              ))}
            </div>
          </article>
        ))}
      </div>
      <Panel title="Custom role">
        <form className="space-y-3" onSubmit={createRole}>
          <Field label="Role name"><input className={control} required value={roleForm.name} onChange={(event) => setRoleForm((current) => ({ ...current, name: event.target.value }))} /></Field>
          <PermissionGrid modules={modules} catalog={catalog} selected={roleForm.permissions} onToggle={(key) => togglePermission(roleForm.permissions, key, setRoleForm)} />
          <Button type="submit">Create role</Button>
        </form>
        <div className="mt-4 space-y-2">
          {(data?.roles || []).filter((role) => role.key !== 'super_admin').map((role) => (
            <div key={role.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{role.name} · {(role.permissions || []).length} permissions{role.is_system ? ' · built in' : ''}</span>
              {!role.is_system && <button className="text-moss" type="button" onClick={() => setEditingRole({ id: role.id, name: role.name, permissions: role.permissions || [] })}>Edit permissions</button>}
            </div>
          ))}
        </div>
      </Panel>
      {reset && (
        <Modal title={`Reset password for ${reset.name}`} onClose={() => setReset(null)}>
          <form className="grid gap-3" onSubmit={resetPassword}>
            <Field label="New password"><input className={control} type="password" required value={reset.password} onChange={(event) => setReset((current) => ({ ...current, password: event.target.value }))} /></Field>
            <p className="text-sm text-mute">At least 10 characters, with upper and lower case, a number, and a symbol.</p>
            <Button type="submit">Reset password</Button>
          </form>
        </Modal>
      )}
      {editingRole && (
        <Modal title={editingRole.name} onClose={() => setEditingRole(null)}>
          <form className="space-y-3" onSubmit={saveRole}>
            <PermissionGrid modules={modules} catalog={catalog} selected={editingRole.permissions} onToggle={(key) => togglePermission(editingRole.permissions, key, setEditingRole)} />
            <Button type="submit">Save permissions</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function PermissionGrid({ modules, catalog, selected, onToggle }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {modules.map((module) => (
        <div key={module}>
          <div className="mb-1 text-sm font-medium">{module}</div>
          {catalog.filter((item) => item.module === module && !item.key.startsWith('platform.')).map((item) => (
            <label key={item.key} className="flex items-start gap-2 py-1 text-sm">
              <input type="checkbox" checked={selected.includes(item.key)} onChange={() => onToggle(item.key)} />
              <span>{item.description}</span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

function DataTab() {
  const { session } = useAuth();
  const [restoreWord, setRestoreWord] = useState('');
  const [dump, setDump] = useState(null);
  const [clearText, setClearText] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const name = session.organization?.name || '';

  async function exportData() {
    setError('');
    const backup = await api('/api/backup');
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${session.organization.slug}-backup.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('Export downloaded.');
  }

  async function onFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setDump(JSON.parse(await file.text()));
      setError('');
    } catch {
      setDump(null);
      setError('That file is not JSON.');
    }
  }

  async function restore(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/restore', { method: 'POST', body: { confirm: restoreWord, dump } });
      setMessage('Import finished. Sign in again if the staff list changed.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function clearData(event) {
    event.preventDefault();
    setError('');
    if (!window.confirm(`Remove patients, visits, invoices, stock, payroll runs, and ledger entries for ${name}? Staff accounts, branches, and these settings stay.`)) return;
    try {
      await api('/api/data/clear', { method: 'POST', body: { confirm: clearText } });
      setMessage('Clinic records were cleared.');
      setClearText('');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-800">{error}</p>}
      {message && <p className="text-sm">{message}</p>}
      <Panel title="Export">
        <p className="text-sm text-mute">Download this clinic’s records as JSON.</p>
        <Button className="mt-3" onClick={exportData}>Export JSON</Button>
      </Panel>
      <Panel title="Import">
        <form className="space-y-3" onSubmit={restore}>
          <p className="text-sm text-mute">Replace clinic records with a JSON export from this same organization. Type RESTORE to confirm.</p>
          <input className={control} type="file" accept="application/json" onChange={onFile} />
          <Field label="Confirmation"><input className={control} value={restoreWord} onChange={(event) => setRestoreWord(event.target.value)} placeholder="RESTORE" /></Field>
          <Button type="submit" disabled={!dump || restoreWord !== 'RESTORE'}>Import JSON</Button>
        </form>
      </Panel>
      <Panel title="Clear data">
        <form className="space-y-3" onSubmit={clearData}>
          <p className="text-sm text-mute">Removes patients, visits, invoices, stock, payroll runs, and ledger entries. Staff accounts, branches, departments, services, vendors, and company settings stay. Type {name} to confirm.</p>
          <Field label="Clinic name"><input className={control} value={clearText} onChange={(event) => setClearText(event.target.value)} /></Field>
          <Button tone="danger" type="submit" disabled={clearText !== name}>Clear all data</Button>
        </form>
      </Panel>
    </div>
  );
}

function TaxTab() {
  const { organizationId } = useAuth();
  const [range, setRange] = useState(muscatRange);
  const [report, setReport] = useState(null);
  const [form, setForm] = useState({ code: '', name: '', rate: '5', isDefault: true });
  const [error, setError] = useState('');
  const settings = useAuth().session.organization?.settings || {};
  const documents = settings.documents || {};

  function load() {
    const params = new URLSearchParams();
    if (range.from) params.set('from', range.from);
    if (range.to) params.set('to', range.to);
    api(`/api/tax?${params}`).then(setReport).catch((err) => setError(err.message));
  }
  useEffect(() => { load(); }, [range.from, range.to, organizationId]);

  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/tax-codes', { method: 'POST', body: { ...form, rate: Number(form.rate), isDefault: form.isDefault } });
      setForm({ code: '', name: '', rate: '5', isDefault: false });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {documents.header && <p className="text-sm text-mute">{documents.header}</p>}
      {error && <p className="text-sm text-red-800">{error}</p>}
      <form className="grid gap-3 rounded-3xl bg-white p-4 md:grid-cols-5" onSubmit={save}>
        <Field label="Code"><input className={control} required value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} /></Field>
        <Field label="Name"><input className={control} required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></Field>
        <Field label="Rate %"><input className={control} type="number" min="0" max="100" step="0.01" required value={form.rate} onChange={(event) => setForm((current) => ({ ...current, rate: event.target.value }))} /></Field>
        <label className="flex items-end gap-2 pb-3 text-sm"><input type="checkbox" checked={form.isDefault} onChange={(event) => setForm((current) => ({ ...current, isDefault: event.target.checked }))} /> Default</label>
        <div className="flex items-end"><Button type="submit">Add tax code</Button></div>
      </form>
      <div className="grid gap-3 md:grid-cols-2">
        {(report?.codes || []).map((code) => (
          <article key={code.id} className="flex items-center justify-between gap-3 rounded-3xl bg-white p-4">
            <div>
              <div className="font-medium">{code.code} · {code.name}</div>
              <div className="text-sm text-mute">{code.rate}%{code.is_default ? ' · default on new invoices' : ''}</div>
            </div>
            <div className="flex gap-2">
              {!code.is_default && <Button tone="ghost" onClick={async () => { await api(`/api/tax-codes/${code.id}`, { method: 'PATCH', body: { isDefault: true } }); load(); }}>Make default</Button>}
              <Button tone="ghost" onClick={async () => { await api(`/api/tax-codes/${code.id}`, { method: 'DELETE' }); load(); }}>Delete</Button>
            </div>
          </article>
        ))}
      </div>
      <Panel title="VAT report">
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <Field label="From"><input className={control} type="date" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></Field>
          <Field label="To"><input className={control} type="date" value={range.to} onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="VAT collected" value={money(report?.collected || 0)} />
          <Stat label="VAT on purchases" value={money(report?.purchase || 0)} />
          <Stat label="Tax payable" value={money(report?.payable || 0)} />
          <Stat label="Tax receivable" value={money(report?.receivable || 0)} />
        </div>
        <div className="mt-4 space-y-1 text-sm">
          {(report?.invoices || []).map((row) => <div key={row.number}>{row.issued_on} · {row.number} · VAT {money(row.tax)} at {row.tax_rate}%</div>)}
          {(report?.bills || []).map((row) => <div key={row.number}>{row.issued_on} · {row.number} · purchase VAT {money(row.tax)} at {row.tax_rate}%</div>)}
          {report && !report.invoices.length && !report.bills.length && <p className="text-mute">No VAT in this period yet. New invoices use the default tax code.</p>}
        </div>
        {documents.footer && <p className="mt-4 border-t border-line pt-3 text-xs text-mute">{documents.footer}</p>}
      </Panel>
    </div>
  );
}

function Stat({ label, value }) {
  return <div className="rounded-3xl border border-line p-4"><div className="text-sm text-mute">{label}</div><div className="font-display text-2xl">{value}</div></div>;
}

function MfaCard() {
  const { session, refresh } = useAuth();
  const [setup, setSetup] = useState(null);
  const [otp, setOtp] = useState('');
  const [message, setMessage] = useState('');
  async function begin() {
    setSetup(await api('/api/auth/mfa/setup', { method: 'POST' }));
  }
  async function enable(event) {
    event.preventDefault();
    try {
      await api('/api/auth/mfa/enable', { method: 'POST', body: { otp } });
      setMessage('MFA is on for the next sign-in.');
      await refresh();
    } catch (err) {
      setMessage(err.message);
    }
  }
  return (
    <Panel title="Two-factor authentication">
      <p className="text-sm text-mute">{session.user.mfaEnabled ? 'This account asks for a code at sign-in.' : 'Add a time-based code from an authenticator app.'}</p>
      {!session.user.mfaEnabled && <Button className="mt-3" tone="ghost" onClick={begin}>Set up</Button>}
      {setup && (
        <form className="mt-3 space-y-2" onSubmit={enable}>
          <p className="break-all text-sm">Secret: {setup.secret}</p>
          <input className={control} placeholder="6-digit code" value={otp} onChange={(event) => setOtp(event.target.value)} />
          <Button type="submit">Confirm code</Button>
        </form>
      )}
      {message && <p className="mt-2 text-sm">{message}</p>}
    </Panel>
  );
}
