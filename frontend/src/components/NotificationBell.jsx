import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, when } from '../lib/api';
import { useAuth } from '../lib/auth';

const DEST = {
  'stock.low': ['/app/inventory', 'inventory.read'],
  'appointments.upcoming': ['/app/appointments', 'appointments.read'],
  'invoices.pending': ['/app/invoices', 'billing.read'],
  'vendors.due': ['/app/vendor-bills', 'accounting.read'],
  'payroll.due': ['/app/payroll', 'payroll.read'],
  'system.error': ['/app/audit', 'audit.read'],
  'lab.resulted': ['/app/lab', 'lab.read'],
  'lab.critical': ['/app/lab', 'lab.read']
};

export default function NotificationBell() {
  const { can, clinicId, organizationId } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const box = useRef(null);
  const allowed = can('notifications.read');

  function load() {
    api('/api/notifications').then(setData).catch(() => {});
  }

  useEffect(() => {
    if (!allowed) return undefined;
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('focus', load);
    window.addEventListener('linden-notifications', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('linden-notifications', load);
    };
  }, [allowed, clinicId, organizationId]);

  useEffect(() => {
    if (!open) return undefined;
    function onDoc(event) {
      if (!box.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!allowed) return null;
  const unread = data?.unread || 0;
  const recent = (data?.notifications || []).slice(0, 8);

  async function openItem(item) {
    if (!item.read_at) {
      try {
        await api(`/api/notifications/${item.id}/read`, { method: 'POST' });
        setData((current) => current && ({
          ...current,
          unread: Math.max(0, current.unread - 1),
          notifications: current.notifications.map((row) => (row.id === item.id ? { ...row, read_at: new Date().toISOString(), status: 'read' } : row))
        }));
      } catch { /* the list refreshes on the next poll */ }
    }
    setOpen(false);
    const [path, permission] = DEST[item.trigger_key] || ['/app/inbox'];
    navigate(!permission || can(permission) ? path : '/app/inbox');
  }

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => { setOpen((value) => !value); if (!open) load(); }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 9a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9Z" stroke="currentColor" strokeWidth="1.7" />
          <path d="M10 20a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-copper px-1 text-[10px] font-medium leading-5 text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 flex max-h-[min(28rem,calc(100dvh-5.5rem))] w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
            <div className="font-display text-lg">Notifications</div>
            <button
              type="button"
              className="text-sm text-moss"
              onClick={async () => { await api('/api/notifications/read', { method: 'POST' }); load(); }}
            >
              Mark all read
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {recent.map((item) => (
              <button key={item.id} type="button" className="block w-full border-b border-line px-4 py-3 text-left hover:bg-sand" onClick={() => openItem(item)}>
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium">{item.title}</span>
                  {!item.read_at && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-copper" />}
                </div>
                <p className="mt-1 text-sm text-mute">{item.body}</p>
                <div className="mt-1 text-xs text-mute">{when(item.created_at)}</div>
              </button>
            ))}
            {!recent.length && <p className="px-4 py-6 text-sm text-mute">No alerts right now.</p>}
          </div>
          <button type="button" className="block w-full shrink-0 border-t border-line px-4 py-3 text-left text-sm text-moss" onClick={() => { setOpen(false); navigate('/app/inbox'); }}>
            All notifications and preferences
          </button>
        </div>
      )}
    </div>
  );
}
