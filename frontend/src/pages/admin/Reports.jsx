import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { CHART, fmtDateTime, lpa, pct } from '../../lib/format';
import { Card, ErrorBox, Loading, PageHeader, Person, useToast } from '../../components/ui';

const axis = { fontSize: 12, fill: '#6a7080' };

export default function Reports() {
  const [batch, setBatch] = useState('');
  const { data: batches } = useFetch('/admin/batches');
  const { data, loading, error, reload } = useFetch('/reports', { params: batch ? { batch } : {} });
  const toast = useToast();

  const refresh = async () => {
    try { await api.post('/reports/refresh'); toast.success('Summary refreshed'); reload(); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const print = () => window.print();

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  return (
    <>
      <PageHeader title="Reports" subtitle="Batch, department and recruiter-wise placement statistics."
        actions={<>
          <select className="input" style={{ width: 150 }} value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">All batches</option>{batches?.map((b) => <option key={b} value={b}>Batch {b}</option>)}</select>
          <button className="btn" onClick={refresh}><RefreshCw /> Refresh summary</button>
          <button className="btn" onClick={print}>Print</button>
        </>} />

      <Card title="Batch summary" pad={false}>
        <table className="table"><thead><tr><th>Batch</th><th className="num">Students</th><th className="num">Placed</th><th className="num">Placement %</th><th className="num">Offers</th><th className="num">Highest</th><th className="num">Average (accepted)</th><th>Refreshed</th></tr></thead>
          <tbody>{data.batches.map((b) => (
            <tr key={b.batch_year}><td className="strong">{b.batch_year}</td><td className="num">{b.students}</td><td className="num">{b.placed}</td><td className="num strong">{pct(b.placement_pct)}</td>
              <td className="num">{b.total_offers}</td><td className="num">{lpa(b.highest_ctc)}</td><td className="num">{lpa(b.avg_ctc)}</td><td className="small muted">{fmtDateTime(b.refreshed_at)}</td></tr>
          ))}</tbody></table>
      </Card>

      <div className="grid g2 mt">
        <Card title="Placed vs unplaced by department">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.departments.map((d) => ({ ...d, label: batch ? d.dept_code : `${d.dept_code} '${String(d.batch_year).slice(2)}` }))} margin={{ left: -18 }}>
              <CartesianGrid vertical={false} stroke="#eee9df" />
              <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval={0} angle={batch ? 0 : -30} textAnchor={batch ? 'middle' : 'end'} height={batch ? 30 : 50} />
              <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip cursor={{ fill: '#f5f3ee' }} /><Legend />
              <Bar dataKey="placed" stackId="a" fill={CHART[2]} name="Placed" />
              <Bar dataKey="unplaced" stackId="a" fill="#e4dfd3" name="Unplaced" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Department detail" pad={false}>
          <div className="table-wrap"><table className="table"><thead><tr><th>Dept</th><th>Batch</th><th className="num">Placed %</th><th className="num">Avg</th><th className="num">Median</th><th className="num">Max</th></tr></thead>
            <tbody>{data.departments.map((d) => (
              <tr key={d.dept_code + d.batch_year}><td className="strong">{d.dept_code}</td><td>{d.batch_year}</td><td className="num">{pct(d.placement_pct)}</td>
                <td className="num">{lpa(d.avg_ctc)}</td><td className="num">{lpa(d.median_ctc)}</td><td className="num">{lpa(d.max_ctc)}</td></tr>
            ))}</tbody></table></div>
        </Card>
      </div>

      <div className="grid g2 mt">
        <Card title="Company-wise hiring" pad={false}>
          <div className="table-wrap"><table className="table"><thead><tr><th>Company</th><th className="num">Drives</th><th className="num">Applications</th><th className="num">Selected</th><th className="num">Joined</th><th className="num">Top CTC</th></tr></thead>
            <tbody>{data.companies.map((c) => (
              <tr key={c.company_id}><td className="strong">{c.company_name}<div className="tiny muted">{c.industry}</div></td><td className="num">{c.drives}</td><td className="num">{c.applications}</td>
                <td className="num">{c.selected}</td><td className="num strong">{c.joined}</td><td className="num">{lpa(c.highest_ctc)}</td></tr>
            ))}</tbody></table></div>
        </Card>
        <div className="stack">
          <Card title="Department toppers" pad={false}>
            <table className="table"><tbody>{data.toppers.map((t) => (
              <tr key={t.student_id}><td><Person name={t.full_name} sub={`${t.roll_no} · ${t.dept_code} ${t.batch_year}`} /></td><td className="num strong">{t.cgpa}</td><td className="num small muted">top {100 - t.percentile}%</td></tr>
            ))}</tbody></table>
          </Card>
          <Card title="Needs attention" sub="unplaced students" pad={false}>
            <table className="table"><thead><tr><th>Student</th><th className="num">CGPA</th><th className="num">Applied</th><th className="num">Certs</th></tr></thead>
              <tbody>{data.unplaced.slice(0, 10).map((s) => (
                <tr key={s.student_id}><td><Person name={s.full_name} sub={`${s.roll_no} · ${s.dept_code}`} /></td><td className="num">{s.cgpa}</td><td className="num">{s.total_applications}</td><td className="num">{s.certifications}</td></tr>
              ))}</tbody></table>
          </Card>
        </div>
      </div>
    </>
  );
}
