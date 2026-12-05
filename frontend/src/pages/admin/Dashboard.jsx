import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Briefcase, Building2, GraduationCap, IndianRupee, ShieldCheck, Trophy } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { CHART, daysLeft, fmtDate, lpa, pct, timeAgo, title } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Stat } from '../../components/ui';

const axis = { fontSize: 12, fill: '#6a7080' };

export default function AdminDashboard() {
  const [batch, setBatch] = useState('');
  const { data: batches } = useFetch('/admin/batches');
  const { data, loading, error } = useFetch('/admin/dashboard', { params: batch ? { batch } : {} });
  const { data: activity } = useFetch('/admin/activity');

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const k = data.kpi;
  const pending = (data.pending.STUDENT || 0) + (data.pending.ALUMNI || 0);

  return (
    <>
      <PageHeader title="Placement overview" subtitle={`Batch ${data.batch}`}
        actions={<select className="input" style={{ width: 150 }} value={batch || data.batch} onChange={(e) => setBatch(e.target.value)}>
          {batches?.map((b) => <option key={b} value={b}>Batch {b}</option>)}
        </select>} />

      {pending > 0 && (
        <div className="alert warn mb"><ShieldCheck />
          <span><b>{pending} account{pending > 1 ? 's' : ''}</b> waiting for verification ({data.pending.STUDENT || 0} students, {data.pending.ALUMNI || 0} alumni). <Link to="/app/verifications">Review now →</Link></span>
        </div>
      )}

      <div className="grid g4">
        <Stat icon={GraduationCap} label="Students placed" value={`${k.placed}`} unit={`/ ${k.students}`} hint={`${pct(k.placement_pct)} of the batch`} />
        <Stat icon={Trophy} label="Offers made" value={k.offers} hint={`${k.recruiters} recruiters visited`} />
        <Stat icon={IndianRupee} label="Highest package" value={k.highest_ctc ?? '—'} unit="LPA" hint={`Median ${lpa(k.median_ctc)} · Avg ${lpa(k.avg_ctc)}`} />
        <Stat icon={Briefcase} label="Open drives" value={k.open_drives} hint="accepting applications now" />
      </div>

      <div className="grid g-2-1 mt">
        <Card title="Placement % by department">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.departments} margin={{ left: -18, right: 8 }}>
              <CartesianGrid vertical={false} stroke="#eee9df" />
              <XAxis dataKey="dept_code" tick={axis} axisLine={false} tickLine={false} />
              <YAxis tick={axis} axisLine={false} tickLine={false} unit="%" domain={[0, 100]} />
              <Tooltip formatter={(v, n) => (n === 'placement_pct' ? `${v}%` : v)} labelFormatter={(l) => `Department ${l}`} cursor={{ fill: '#f5f3ee' }} />
              <Bar dataKey="placement_pct" name="Placed %" radius={[6, 6, 0, 0]} maxBarSize={44}>
                {data.departments.map((d, i) => <Cell key={d.dept_code} fill={i === 0 ? CHART[1] : CHART[0]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Package distribution" sub="accepted offers">
          {data.ctcBands.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.ctcBands} layout="vertical" margin={{ left: 10, right: 16 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="band" tick={axis} axisLine={false} tickLine={false} width={80} />
                <Tooltip cursor={{ fill: '#f5f3ee' }} />
                <Bar dataKey="offers" fill={CHART[2]} radius={[0, 6, 6, 0]} maxBarSize={26} label={{ position: 'right', fontSize: 12, fill: '#2b3657' }} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty title="No accepted offers yet" />}
        </Card>
      </div>

      <div className="grid g3 mt">
        <Card title="Offers per month">
          {data.monthly.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data.monthly} margin={{ left: -24 }}>
                <CartesianGrid vertical={false} stroke="#eee9df" />
                <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f5f3ee' }} />
                <Bar dataKey="offers" fill={CHART[0]} radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty title="No offers yet" />}
        </Card>
        <Card title="Top recruiters" pad={false}>
          <table className="table"><thead><tr><th>Company</th><th className="num">Offers</th><th className="num">CTC</th></tr></thead>
            <tbody>{data.companies.map((c) => (
              <tr key={c.company_name}><td className="strong">{c.company_name}</td><td className="num">{c.offers}</td><td className="num">{lpa(c.ctc)}</td></tr>
            ))}</tbody></table>
        </Card>
        <Card title="Upcoming & live drives" pad={false} actions={<Link className="btn sm" to="/app/drives">All drives</Link>}>
          {data.upcoming.length ? data.upcoming.map((d) => (
            <Link key={d.drive_id} to={`/app/drives/${d.drive_id}`} className="list-item" style={{ padding: '12px 20px', color: 'inherit', textDecoration: 'none' }}>
              <div className="dot-ico"><Building2 /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="strong" style={{ color: 'var(--ink)' }}>{d.company_name}</b>
                <div className="small muted">{d.job_title} · {d.applicants} applicants</div>
              </div>
              <div className="right"><Badge value={d.status} /><div className="tiny muted mt-sm">{d.status === 'OPEN' ? daysLeft(d.apply_deadline) : fmtDate(d.drive_date)}</div></div>
            </Link>
          )) : <Empty title="No live drives" />}
        </Card>
      </div>

      <Card className="mt" title="Recent activity" pad={false}>
        {activity?.length ? (
          <table className="table"><tbody>{activity.slice(0, 8).map((a, i) => (
            <tr key={i}><td><Badge value={a.actor?.role} /></td><td>{a.actor?.email}</td><td className="strong">{title(a.action)}</td>
              <td className="muted">{a.entity}{a.entityId ? ` #${a.entityId}` : ''}</td><td className="right muted small">{timeAgo(a.at)}</td></tr>
          ))}</tbody></table>
        ) : <Empty title="No recent activity" />}
      </Card>
    </>
  );
}
