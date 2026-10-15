import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, when } from '../lib/api';
import { Badge, statusTone } from '../components/ui';

function Summary({ label, value }) {
  return (
    <div className="rounded-3xl border border-line bg-white p-5">
      <div className="text-sm text-mute">{label}</div>
      <div className="font-display mt-2 text-4xl">{value}</div>
    </div>
  );
}

function Visit({ visit, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 last:border-0">
      <div className="min-w-0">
        <div className="font-medium">{visit.first_name} {visit.last_name}</div>
        <div className="text-sm text-mute">
          {visit.mrn} · {when(visit.starts_at)}
          {visit.reason ? ` · ${visit.reason}` : ''}
          {visit.token_number ? ` · token ${visit.token_number}` : ''}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {visit.status && <Badge tone={statusTone(visit.status)}>{String(visit.status).replaceAll('_', ' ')}</Badge>}
        <Link className="text-sm text-moss" to={`/app/patients/${visit.patient_id}`}>{action}</Link>
      </div>
    </div>
  );
}

export default function DoctorDashboard({ clinicId, name }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/dashboard/doctor').then(setData).catch((err) => setError(err.message));
  }, [clinicId]);

  if (error) return <p className="text-red-800">{error}</p>;
  if (!data) return <p className="text-mute">Gathering your clinic day…</p>;

  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const first = /^dr\.?$/i.test(parts[0] || '') && parts[1] ? `${parts[0]} ${parts[1]}` : (parts[0] || 'Doctor');

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs tracking-[0.2em] text-mute">TODAY · MUSCAT</div>
        <h1 className="font-display text-4xl">Good day, {first}.</h1>
        <p className="text-mute">Your waiting room, the visits still ahead, and anything that needs a look.</p>
      </div>

      <section>
        <h2 className="font-display mb-3 text-2xl">Today’s summary</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Summary label="Waiting" value={data.waiting} />
          <Summary label="With you" value={data.inConsult} />
          <Summary label="Seen today" value={data.seenToday} />
          <Summary label="Alerts" value={data.alerts.length} />
        </div>
        {!!data.seen.length && (
          <div className="mt-4 rounded-3xl border border-line bg-white px-5">
            {data.seen.map((visit) => <Visit key={visit.id} visit={visit} action="Open chart" />)}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl">Patient queue</h2>
          <p className="mb-2 text-sm text-mute">Patients waiting or already in the room.</p>
          {data.queue.map((visit) => <Visit key={visit.id} visit={visit} action="Open chart" />)}
          {!data.queue.length && <p className="text-sm text-mute">No one is waiting.</p>}
        </section>
        <section className="rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl">Upcoming appointments</h2>
          <p className="mb-2 text-sm text-mute">The next booked visits on your schedule.</p>
          {data.upcoming.map((visit) => <Visit key={visit.id} visit={visit} action="Open chart" />)}
          {!data.upcoming.length && <p className="text-sm text-mute">No upcoming visits.</p>}
        </section>
      </div>

      <section className="rounded-3xl border border-line bg-white p-5">
        <h2 className="font-display text-2xl">Alerts</h2>
        <div className="mt-3 space-y-3">
          {data.alerts.map((alert, index) => (
            <div key={`${alert.kind}-${index}`} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-sand px-4 py-3">
              <div className="min-w-0">
                <div className="font-medium">{alert.title}</div>
                <div className="text-sm text-mute">{alert.body}</div>
              </div>
              {alert.patientId && <Link className="text-sm text-moss" to={`/app/patients/${alert.patientId}`}>Open chart</Link>}
            </div>
          ))}
          {!data.alerts.length && <p className="text-sm text-mute">Nothing needs attention.</p>}
        </div>
      </section>
    </div>
  );
}
