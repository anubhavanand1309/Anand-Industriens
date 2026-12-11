import { useEffect, useState } from 'react';
import { api } from './api';

const KINDS = { labour: 'Labour', material: 'Materials', transport: 'Transport' };
const money = (n) => '₹' + Number(n).toLocaleString('en-IN');

export default function Thread({ b, who }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [quote, setQuote] = useState(null);
  const [err, setErr] = useState('');
  const base = `/bookings/${b.id}`;

  const load = () => {
    api(base + '/messages').then((d) => setMsgs(d.messages)).catch((x) => setErr(x.message));
    api(base + '/quote').then((d) => setQuote(d.quote)).catch(() => {});
  };
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [b.id]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try { await api(base + '/messages', { method: 'POST', body: { body: text } }); setText(''); load(); }
    catch (x) { setErr(x.message); }
  };
  const act = (path) => api(`${base}/quote/${path}`, { method: 'POST' }).then(() => { setErr(''); load(); }).catch((x) => setErr(x.message));

  return (
    <div className="thread">
      <div className="msgs">
        {msgs.length === 0 && <p>No messages yet. Share arrival time, availability, room size.</p>}
        {msgs.map((m) => <p key={m.id} className={m.mine ? 'me' : 'them'}><small>{m.sender_name}</small><br />{m.body}</p>)}
      </div>
      <form className="row" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" />
        <button>Send</button>
      </form>
      {err && <p className="err">{err}</p>}
      {quote && <QuoteView quote={quote} who={who} act={act} />}
      {who === 'worker' && quote?.status !== 'approved' && !['completed', 'cancelled'].includes(b.status) && (
        <QuoteForm key={quote?.status} base={base} quote={quote} onSaved={load} />
      )}
    </div>
  );
}

function QuoteView({ quote, who, act }) {
  const t = quote.totals;
  return (
    <div className="quote">
      <b>Quote: {quote.status}</b>
      {quote.items.map((i) => <p key={i.id}>{KINDS[i.kind]}: {i.description}, {Number(i.quantity)} × {money(i.unit_price)}</p>)}
      <p>Labour {money(t.labour)} · Materials {money(t.material)} · Transport {money(t.transport)}</p>
      <p><b>Total {money(t.total)}</b></p>
      <p>Advance {quote.advance_percent}% = {money(quote.advance_amount)} ({quote.advance_paid ? 'received' : 'not received yet'})</p>
      {quote.deadline && <p>Finish by {quote.deadline}. If the worker finishes late: {Number(quote.late_penalty_percent)}% of the labour charge per day is deducted (max 20%).</p>}
      {quote.bill && (
        <div className="bill">
          <b>Final bill</b>
          {quote.bill.late_days > 0 && <p>Worker was {quote.bill.late_days} day(s) late: −{money(quote.bill.late_deduction)}</p>}
          <p>Total after adjustments {money(quote.bill.final_total)} · Advance paid {money(quote.bill.advance)}</p>
          <p>Balance {money(quote.bill.balance)}{quote.bill.interest > 0 && ` + late interest ${money(quote.bill.interest)} (${quote.bill.overdue_days} days overdue)`}</p>
          <p><b>{quote.bill.paid ? 'Paid in full' : `Payable now ${money(quote.bill.payable)}`}</b></p>
          {!quote.bill.paid && <small>Balance is due within {quote.bill.grace_days} days of completion, then {quote.bill.interest_per_month}% per month interest applies.</small>}
          {who === 'worker' && !quote.bill.paid && <button onClick={() => act('confirm-balance')}>Confirm final payment received</button>}
        </div>
      )}
      {who === 'customer' && quote.status === 'proposed' && (
        <div className="row"><button onClick={() => act('approve')}>Approve</button><button className="link" onClick={() => act('reject')}>Reject</button></div>
      )}
      {who === 'customer' && quote.status === 'approved' && !quote.advance_paid && <p>Pay the advance to the worker (UPI or cash). They will confirm it here.</p>}
      {who === 'worker' && quote.status === 'approved' && !quote.advance_paid && <button onClick={() => act('confirm-advance')}>Confirm advance received</button>}
    </div>
  );
}

function QuoteForm({ base, quote, onSaved }) {
  const blank = { kind: 'material', description: '', quantity: 1, unit_price: '' };
  const [items, setItems] = useState(quote?.items?.length ? quote.items.map(({ kind, description, quantity, unit_price }) => ({ kind, description, quantity, unit_price })) : [blank]);
  const [deadline, setDeadline] = useState(quote?.deadline || '');
  const [pct, setPct] = useState(quote?.advance_percent ?? 50);
  const [late, setLate] = useState(quote?.late_penalty_percent ?? 2);
  const [err, setErr] = useState('');
  const set = (i, k) => (e) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: e.target.value } : it)));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api(base + '/quote', { method: 'PUT', body: { items: items.map((i) => ({ ...i, quantity: Number(i.quantity), unit_price: Number(i.unit_price) })), deadline: deadline || null, advance_percent: Number(pct), late_penalty_percent: Number(late) } });
      onSaved();
    } catch (x) { setErr(x.message); }
  };
  return (
    <form className="quote" onSubmit={save}>
      <b>{quote ? 'Edit quote' : 'Write quote after inspection'}</b>
      {items.map((it, i) => (
        <div className="row" key={i}>
          <select value={it.kind} onChange={set(i, 'kind')}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input placeholder="Item or work" value={it.description} onChange={set(i, 'description')} required />
          <input type="number" min="0.01" step="any" value={it.quantity} onChange={set(i, 'quantity')} required style={{ width: 70 }} />
          <input type="number" min="0" step="any" placeholder="₹ each" value={it.unit_price} onChange={set(i, 'unit_price')} required style={{ width: 90 }} />
        </div>
      ))}
      <button type="button" className="link" onClick={() => setItems([...items, blank])}>+ Add item</button>
      <label>Finish by <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <label>Advance % <input type="number" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} style={{ width: 70 }} /></label>
      <label>Late penalty % of labour per day <input type="number" min="0" max="10" step="any" value={late} onChange={(e) => setLate(e.target.value)} style={{ width: 70 }} /></label>
      {err && <p className="err">{err}</p>}
      <button>Send quote to customer</button>
    </form>
  );
}
