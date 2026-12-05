import { useState } from 'react';
import { Plus, ScrollText, ThumbsUp, Trash2, X } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { timeAgo, title } from '../../lib/format';
import { Avatar, Badge, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useToast } from '../../components/ui';

const ROUND_TYPES = ['APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR'];

function ShareForm({ onClose, onSaved }) {
  const [v, setV] = useState({ company: '', role: '', year: new Date().getFullYear(), verdict: 'SELECTED', difficulty: 3, title: '', tips: '', tags: '',
    rounds: [{ name: 'Online test', type: 'CODING', questions: '' }] });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  const setR = (i, k, val) => setV((s) => ({ ...s, rounds: s.rounds.map((r, j) => (j === i ? { ...r, [k]: val } : r)) }));
  const save = async () => {
    try {
      await api.post('/experiences', {
        ...v, tags: v.tags.split(',').map((t) => t.trim()).filter(Boolean),
        rounds: v.rounds.map((r) => ({ name: r.name, type: r.type, questions: r.questions.split('\n').map((q) => q.trim()).filter(Boolean) })),
      });
      onSaved();
    } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <Modal open wide onClose={onClose} title="Share an interview experience" footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Publish</button></>}>
      <div className="form-grid">
        <Field label="Headline" full><input className="input" value={v.title} onChange={set('title')} placeholder="e.g. Barclays Graduate Developer — DSA + SQL heavy" /></Field>
        <Field label="Company"><input className="input" value={v.company} onChange={set('company')} /></Field>
        <Field label="Role"><input className="input" value={v.role} onChange={set('role')} /></Field>
        <Field label="Year"><input className="input" type="number" value={v.year} onChange={set('year')} /></Field>
        <Field label="Outcome"><select className="input" value={v.verdict} onChange={set('verdict')}><option value="SELECTED">Selected</option><option value="REJECTED">Not selected</option></select></Field>
        <Field label="Difficulty (1–5)"><input className="input" type="number" min="1" max="5" value={v.difficulty} onChange={set('difficulty')} /></Field>
        <Field label="Tags" help="comma separated: dsa, sql, system-design"><input className="input" value={v.tags} onChange={set('tags')} /></Field>
        <Field label="Rounds" full>
          <div className="stack" style={{ gap: 10 }}>
            {v.rounds.map((r, i) => (
              <div key={i} className="card card-pad" style={{ background: 'var(--surface-2)', padding: 12 }}>
                <div className="row mb">
                  <input className="input" value={r.name} onChange={(e) => setR(i, 'name', e.target.value)} placeholder="Round name" />
                  <select className="input" style={{ width: 180 }} value={r.type} onChange={(e) => setR(i, 'type', e.target.value)}>{ROUND_TYPES.map((t) => <option key={t} value={t}>{title(t)}</option>)}</select>
                  <button className="btn ghost icon-btn" disabled={v.rounds.length === 1} onClick={() => setV((s) => ({ ...s, rounds: s.rounds.filter((_, j) => j !== i) }))}><X /></button>
                </div>
                <textarea className="input" style={{ minHeight: 70 }} value={r.questions} onChange={(e) => setR(i, 'questions', e.target.value)} placeholder="One question per line" />
              </div>
            ))}
            <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setV((s) => ({ ...s, rounds: [...s.rounds, { name: '', type: 'TECHNICAL', questions: '' }] }))}><Plus /> Add round</button>
          </div>
        </Field>
        <Field label="Tips for juniors" full><textarea className="input" value={v.tips} onChange={set('tips')} /></Field>
      </div>
      <div className="mt"><ErrorBox error={err} /></div>
    </Modal>
  );
}

export default function Experiences() {
  const { user } = useAuth();
  const [filter, setFilter] = useState({ q: '', company: '', tag: '' });
  const [q, setQ] = useState('');
  const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const { data, loading, error, reload } = useFetch('/experiences', { params });
  const stats = useFetch('/experiences/stats');
  const [sharing, setSharing] = useState(false);
  const [open, setOpen] = useState(null);
  const toast = useToast();

  const upvote = async (e, x) => { e.stopPropagation(); await api.post(`/experiences/${x._id}/upvote`); reload(); };
  const remove = async (x) => { if (confirm('Delete this experience?')) { try { await api.delete(`/experiences/${x._id}`); setOpen(null); reload(); stats.reload(); } catch (e) { toast.error(errMsg(e)); } } };

  if (error?.includes('not available')) {
    return <><PageHeader title="Interview experiences" /><div className="alert warn">{error}</div></>;
  }

  return (
    <>
      <PageHeader title="Interview experiences" subtitle="Questions and tips shared by seniors who have been through the process."
        actions={user.role !== 'ADMIN' && <button className="btn primary" onClick={() => setSharing(true)}><Plus /> Share yours</button>} />
      <div className="grid g-2-1">
        <div className="stack">
          <form className="row" onSubmit={(e) => { e.preventDefault(); setFilter((f) => ({ ...f, q })); }}>
            <input className="input" placeholder="Search questions, topics or companies" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn">Search</button>
            {(filter.q || filter.company || filter.tag) && <button type="button" className="btn ghost" onClick={() => { setQ(''); setFilter({ q: '', company: '', tag: '' }); }}>Clear</button>}
          </form>
          {(filter.company || filter.tag) && <div className="row small">Filtered by {filter.company && <Badge color="indigo">{filter.company}</Badge>} {filter.tag && <Badge color="amber">#{filter.tag}</Badge>}</div>}
          {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={ScrollText} title="No experiences match" /> : data.map((x) => (
            <div key={x._id} className="card card-pad stack" style={{ gap: 8, cursor: 'pointer' }} onClick={() => setOpen(x)}>
              <div className="row between"><div className="row"><Badge color="indigo">{x.company}</Badge><span className="small muted">{x.role} · {x.year}</span></div><Badge value={x.verdict} /></div>
              <h3>{x.title}</h3>
              <div className="small muted">{x.rounds.length} rounds · difficulty {'●'.repeat(x.difficulty)}{'○'.repeat(5 - x.difficulty)}</div>
              <div className="row between">
                <div className="row wrap" style={{ gap: 6 }}>{x.tags.map((t) => <span key={t} className="chip">#{t}</span>)}</div>
                <button className={`btn sm ${x.upvoted ? 'accent' : ''}`} onClick={(e) => upvote(e, x)}><ThumbsUp /> {x.upvoteCount}</button>
              </div>
              <div className="row small muted"><Avatar name={x.author?.name} size={22} /> {x.author?.name} · {title(x.author?.role || '')} · {x.author?.dept} · {timeAgo(x.createdAt)}</div>
            </div>
          ))}
        </div>
        <div className="stack">
          <Card title="By company" pad={false}>
            {stats.data?.byCompany?.length ? (
              <table className="table"><thead><tr><th>Company</th><th className="num">Posts</th><th className="num">Avg diff.</th></tr></thead>
                <tbody>{stats.data.byCompany.map((c) => (
                  <tr key={c.company} className="clickable" onClick={() => setFilter((f) => ({ ...f, company: c.company }))}><td className="strong">{c.company}</td><td className="num">{c.experiences}</td><td className="num">{c.avgDifficulty}</td></tr>
                ))}</tbody></table>
            ) : <Empty title="No data" />}
          </Card>
          <Card title="Popular topics">
            <div className="row wrap" style={{ gap: 6 }}>{stats.data?.tags?.map((t) => (
              <button key={t.tag} className={`chip ${filter.tag === t.tag ? 'on' : ''}`} onClick={() => setFilter((f) => ({ ...f, tag: f.tag === t.tag ? '' : t.tag }))}>#{t.tag} · {t.count}</button>
            ))}</div>
          </Card>
        </div>
      </div>

      <Modal open={!!open} onClose={() => setOpen(null)} wide title={open?.title}
        footer={open && (open.author?.userId === user.id || user.role === 'ADMIN') && <button className="btn danger" onClick={() => remove(open)}><Trash2 /> Delete</button>}>
        {open && <div className="stack">
          <div className="row"><Badge color="indigo">{open.company}</Badge><span className="small muted">{open.role} · {open.year}</span><Badge value={open.verdict} /></div>
          {open.rounds.map((r, i) => (
            <div key={i}><h3>Round {i + 1}: {r.name} <span className="small muted">· {title(r.type)}{r.durationMins ? ` · ${r.durationMins} min` : ''}</span></h3>
              <ul style={{ margin: '6px 0 0', paddingLeft: 20, color: 'var(--ink-2)' }}>{r.questions.map((q, j) => <li key={j}>{q}</li>)}</ul></div>
          ))}
          {open.tips && <div className="alert info"><b>Tip:</b>&nbsp;{open.tips}</div>}
        </div>}
      </Modal>
      {sharing && <ShareForm onClose={() => setSharing(false)} onSaved={() => { setSharing(false); reload(); stats.reload(); toast.success('Thanks for sharing!'); }} />}
    </>
  );
}
