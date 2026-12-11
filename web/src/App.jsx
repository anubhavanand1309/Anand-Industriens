import { useEffect, useState } from 'react';
import { api } from './api';
import Thread from './Thread';
import Photos from './Photos';

const APP_NAME = "Anand's Industries"; // change the name here
const byCategory = (list) => list.reduce((m, s) => { (m[s.category || 'Other'] ||= []).push(s); return m; }, {});
const STATUS = { requested: 'Waiting for worker', assigned: 'Worker assigned', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' };

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const login = (d) => { localStorage.setItem('token', d.token); localStorage.setItem('user', JSON.stringify(d.user)); setUser(d.user); };
  const logout = () => { localStorage.clear(); setUser(null); };
  return (
    <>
      <header>
        <img src="/logo.svg" alt="" />
        <h1>{APP_NAME}</h1>
        {user && <button className="link" onClick={logout}>Log out ({user.name})</button>}
      </header>
      <main>{!user ? <Auth onDone={login} /> : user.role === 'worker' ? <Worker /> : <Customer />}</main>
    </>
  );
}

function Auth({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ role: 'customer', skills: [] });
  const [services, setServices] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => { api('/services').then((d) => setServices(d.services)); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggle = (id) => setF({ ...f, skills: f.skills.includes(id) ? f.skills.filter((s) => s !== id) : [...f.skills, id] });
  const reg = mode === 'register';
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try { onDone(await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body: f })); }
    catch (x) { setErr(x.message); }
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>{reg ? 'Create account' : 'Log in'}</h2>
      {reg && <input placeholder="Full name" onChange={set('name')} required />}
      <input placeholder="10-digit mobile number" onChange={set('phone')} required />
      <input type="password" placeholder="Password (min 6 characters)" onChange={set('password')} required />
      {reg && (
        <select value={f.role} onChange={set('role')}>
          <option value="customer">I need a service</option>
          <option value="worker">I'm a worker</option>
        </select>
      )}
      {reg && f.role === 'worker' && (
        <>
          <input placeholder="City" onChange={set('city')} required />
          <p>Your skills:</p>
          {Object.entries(byCategory(services)).map(([c, list]) => (
            <div key={c} className="group"><b>{c}</b>
              {list.map((s) => (
                <label key={s.id}><input type="checkbox" checked={f.skills.includes(s.id)} onChange={() => toggle(s.id)} /> {s.name}</label>
              ))}
            </div>
          ))}
        </>
      )}
      {err && <p className="err">{err}</p>}
      <button>{reg ? 'Sign up' : 'Log in'}</button>
      <button type="button" className="link" onClick={() => setMode(reg ? 'login' : 'register')}>
        {reg ? 'Have an account? Log in' : 'New here? Sign up'}
      </button>
    </form>
  );
}

function BookingCard({ b, who, actions }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState(false);
  return (
    <div className="card">
      <div><b>{b.service_name}</b><span className={'tag ' + b.status}>{b.closed_at ? 'Closed' : STATUS[b.status]}</span></div>
      <p>{new Date(b.scheduled_at).toLocaleString()}<br />{b.address}</p>
      {b.description && <p>{b.description}</p>}
      {who === 'customer' && b.worker_name && <p>Worker: {b.worker_name} ({b.worker_phone}){Number(b.worker_reviews) > 0 && ` · ★ ${b.worker_rating} (${b.worker_reviews})`}</p>}
      {who === 'worker' && b.status !== 'requested' && <p>Customer: {b.customer_name} ({b.customer_phone})</p>}
      {actions}
      {b.worker_id && b.status !== 'cancelled' && (
        <button className="link" onClick={() => setOpen(!open)}>{open ? 'Hide chat & quote' : 'Chat & quote'}</button>
      )}
      {b.status !== 'cancelled' && <button className="link" onClick={() => setPhotos(!photos)}>{photos ? 'Hide photos' : 'Photos & colour preview'}</button>}
      {photos && <Photos b={b} who={who} />}
      {open && <Thread b={b} who={who} />}
    </div>
  );
}

function Customer() {
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [f, setF] = useState({ service_id: '', address: '', scheduled_at: '', description: '', assignment: 'auto' });
  const [msg, setMsg] = useState('');
  const load = () => api('/bookings/mine').then((d) => setBookings(d.bookings));
  useEffect(() => { api('/services').then((d) => setServices(d.services)); load(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const book = async (e) => {
    e.preventDefault(); setMsg('');
    try {
      await api('/bookings', { method: 'POST', body: { ...f, service_id: Number(f.service_id), scheduled_at: new Date(f.scheduled_at).toISOString() } });
      setMsg('Booked!'); load();
    } catch (x) { setMsg(x.message); }
  };
  const cancel = (id) => api(`/bookings/${id}/status`, { method: 'PATCH', body: { status: 'cancelled' } }).then(load);
  return (
    <>
      <form className="card" onSubmit={book}>
        <h2>Book a service</h2>
        <select required value={f.service_id} onChange={set('service_id')}>
          <option value="">Choose service</option>
          {Object.entries(byCategory(services)).map(([c, list]) => (
            <optgroup key={c} label={c}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
          ))}
        </select>
        <input placeholder="Full address" onChange={set('address')} required />
        <input type="datetime-local" onChange={set('scheduled_at')} required />
        <input placeholder="What needs fixing? (optional)" onChange={set('description')} />
        <select value={f.assignment} onChange={set('assignment')}>
          <option value="auto">Assign a worker for me</option>
          <option value="open">Let workers accept my job</option>
        </select>
        {msg && <p>{msg}</p>}
        <button>Book now</button>
      </form>
      <h2>My bookings</h2>
      {bookings.length === 0 && <p>No bookings yet.</p>}
      {bookings.map((b) => (
        <BookingCard key={b.id} b={b} who="customer"
          actions={['requested', 'assigned'].includes(b.status)
            ? <button className="link" onClick={() => cancel(b.id)}>Cancel booking</button>
            : b.status === 'completed' && !b.closed_at && <CloseJob b={b} onDone={load} />} />
      ))}
    </>
  );
}

function Worker() {
  const [tab, setTab] = useState('open');
  const [list, setList] = useState([]);
  const [err, setErr] = useState('');
  const load = () => api(tab === 'open' ? '/bookings/open' : '/bookings/mine').then((d) => setList(d.bookings)).catch((x) => setErr(x.message));
  useEffect(() => { load(); }, [tab]);
  const act = (id, path, body) => api(`/bookings/${id}/${path}`, { method: body ? 'PATCH' : 'POST', body }).then(() => { setErr(''); load(); }).catch((x) => setErr(x.message));
  const next = { assigned: ['in_progress', 'Start job'], in_progress: ['completed', 'Mark completed'] };
  return (
    <>
      <div className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>Open jobs</button>
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>My jobs</button>
      </div>
      {err && <p className="err">{err}</p>}
      {list.length === 0 && <p>Nothing here yet.</p>}
      {list.map((b) => (
        <BookingCard key={b.id} b={b} who="worker"
          actions={tab === 'open'
            ? <button onClick={() => act(b.id, 'accept')}>Accept job</button>
            : next[b.status] && <button onClick={() => act(b.id, 'status', { status: next[b.status][0] })}>{next[b.status][1]}</button>} />
      ))}
    </>
  );
}

function CloseJob({ b, onDone }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const close = async () => {
    try { await api(`/bookings/${b.id}/close`, { method: 'POST', body: { rating, comment } }); onDone(); }
    catch (x) { setErr(x.message); }
  };
  return (
    <div className="quote">
      <b>Work done? Check the bill under "Chat & quote", then close the job.</b>
      <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)} ({n})</option>)}
      </select>
      <input placeholder="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {err && <p className="err">{err}</p>}
      <button onClick={close}>Close job and submit rating</button>
    </div>
  );
}
