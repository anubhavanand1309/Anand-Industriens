import { useEffect, useRef, useState } from 'react';
import { api } from './api';

// Shrinks a picked image to a small JPEG so it uploads fast
const toJpeg = (file, max = 900) => new Promise((ok, no) => {
  const img = new Image(); const url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.75));
  };
  img.onerror = () => no(new Error('Could not read that image'));
  img.src = url;
});

const CEILINGS = ['No change', 'Plain', 'POP false ceiling', 'Gypsum false ceiling', 'Wooden panel ceiling', 'Cove lighting ceiling'];

export default function Photos({ b, who }) {
  const [list, setList] = useState([]);
  const [paint, setPaint] = useState(null); // data URL being painted
  const [err, setErr] = useState('');
  const base = `/bookings/${b.id}/photos`;
  const load = () => api(base).then((d) => setList(d.photos)).catch((x) => setErr(x.message));
  useEffect(() => { load(); }, [b.id]);
  const post = (data, kind, note) => api(base, { method: 'POST', body: { data, kind, note } }).then(() => { setErr(''); setPaint(null); load(); }).catch((x) => setErr(x.message));
  const pick = async (e, asPaint) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const data = await toJpeg(f); asPaint ? setPaint(data) : post(data, 'photo', ''); } catch (x) { setErr(x.message); }
  };
  const canAdd = b.status !== 'cancelled' && (who === 'customer' || b.worker_id);
  return (
    <div className="thread">
      <div className="grid">
        {list.length === 0 && <p>No pictures yet.</p>}
        {list.map((p) => (
          <figure key={p.id}><img src={p.data} alt="" /><figcaption>{p.kind === 'preview' ? 'Preview: ' : ''}{p.note}</figcaption></figure>
        ))}
      </div>
      {canAdd && !paint && (
        <div className="row">
          <label className="btn">Add photo<input type="file" accept="image/*" hidden onChange={(e) => pick(e, false)} /></label>
          {who === 'customer' && <label className="btn">Try colours on a room photo<input type="file" accept="image/*" hidden onChange={(e) => pick(e, true)} /></label>}
        </div>
      )}
      {err && <p className="err">{err}</p>}
      {paint && <Painter src={paint} onSave={(d, note) => post(d, 'preview', note)} onCancel={() => setPaint(null)} />}
    </div>
  );
}

// Paint over walls with a colour (multiply blend) to preview a colour. Not AI: you paint it yourself.
function Painter({ src, onSave, onCancel }) {
  const ref = useRef();
  const [color, setColor] = useState('#e8c39e');
  const [size, setSize] = useState(28);
  const [ceiling, setCeiling] = useState(CEILINGS[0]);
  const reset = () => {
    const img = new Image();
    img.onload = () => { const c = ref.current; c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); };
    img.src = src;
  };
  useEffect(reset, [src]);
  const dab = (e) => {
    if (e.type === 'pointermove' && e.buttons !== 1) return;
    const c = ref.current, r = c.getBoundingClientRect(), g = c.getContext('2d');
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55; g.fillStyle = color;
    g.beginPath(); g.arc((e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height, size, 0, 7); g.fill();
  };
  return (
    <div className="quote">
      <b>Drag over the walls to paint them</b>
      <canvas ref={ref} onPointerDown={dab} onPointerMove={dab} style={{ width: '100%', touchAction: 'none', borderRadius: 8 }} />
      <div className="row">
        <label>Wall colour <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
        <label>Brush <input type="range" min="10" max="70" value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
        <button type="button" className="link" onClick={reset}>Clear</button>
      </div>
      <select value={ceiling} onChange={(e) => setCeiling(e.target.value)}>{CEILINGS.map((c) => <option key={c}>{c}</option>)}</select>
      <div className="row">
        <button onClick={() => onSave(ref.current.toDataURL('image/jpeg', 0.75), `Wall colour ${color}, ceiling: ${ceiling}`)}>Save preview for the worker</button>
        <button className="link" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
