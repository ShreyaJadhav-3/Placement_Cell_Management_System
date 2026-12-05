import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Handshake, MessageSquare } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { Avatar, Badge, Empty, ErrorBox, Loading, PageHeader } from '../../components/ui';

export default function Mentors() {
  const [q, setQ] = useState('');
  const { data, loading, error } = useFetch('/alumni', { params: q ? { q } : {} });
  const nav = useNavigate();
  return (
    <>
      <PageHeader title="Alumni mentors" subtitle="Seniors who volunteered to guide the current batch." />
      <input className="input mb" style={{ maxWidth: 320 }} placeholder="Search by name or company" value={q} onChange={(e) => setQ(e.target.value)} />
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={Handshake} title="No alumni found" /> : (
        <div className="grid g3">
          {data.map((a) => (
            <div key={a.alumni_id} className="card card-pad stack" style={{ gap: 10 }}>
              <div className="row"><Avatar name={a.full_name} size={44} /><div style={{ flex: 1 }}><h3>{a.full_name}</h3><div className="small muted">{a.dept_code} · {a.passout_year}</div></div>
                {a.open_to_mentor ? <Badge color="green">Mentoring</Badge> : <Badge color="gray">Busy</Badge>}</div>
              <div><b style={{ color: 'var(--ink)' }}>{a.designation}</b><div className="small muted">{a.current_company} · {a.experience_years} yrs{a.city ? ` · ${a.city}` : ''}</div></div>
              {a.bio && <p className="small" style={{ color: 'var(--ink-2)' }}>{a.bio}</p>}
              <div className="row" style={{ marginTop: 'auto' }}>
                <button className="btn sm primary" disabled={!a.open_to_mentor} onClick={() => nav(`/app/messages?to=${a.alumni_id}`)}><MessageSquare /> Message</button>
                {a.linkedin_url && <a className="btn sm" href={a.linkedin_url} target="_blank" rel="noreferrer">LinkedIn</a>}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
