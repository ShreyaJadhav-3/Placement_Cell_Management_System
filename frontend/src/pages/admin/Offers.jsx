import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { fmtDate, lpa } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Person, Seg, Stat } from '../../components/ui';

export default function AdminOffers() {
  const [status, setStatus] = useState('');
  const [batch, setBatch] = useState('');
  const { data: batches } = useFetch('/admin/batches');
  const { data, loading, error } = useFetch('/applications/offers', { params: { ...(status && { status }), ...(batch && { batch }) } });
  const all = data || [];
  const accepted = all.filter((o) => o.status === 'ACCEPTED');
  return (
    <>
      <PageHeader title="Offers" subtitle="Offers issued to students across all drives." />
      <div className="grid g4 mb">
        <Stat label="Offers in view" value={all.length} />
        <Stat label="Accepted" value={accepted.length} />
        <Stat label="Awaiting response" value={all.filter((o) => o.status === 'PENDING').length} />
        <Stat label="Highest accepted" value={accepted.length ? Math.max(...accepted.map((o) => o.ctc_lpa)) : '—'} unit="LPA" />
      </div>
      <Card pad={false}>
        <div className="toolbar">
          <Seg value={status} onChange={setStatus} options={[['', 'All'], ['PENDING', 'Pending'], ['ACCEPTED', 'Accepted'], ['DECLINED', 'Declined'], ['REVOKED', 'Revoked']]} />
          <select className="input" value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">All batches</option>{batches?.map((b) => <option key={b} value={b}>{b}</option>)}</select>
        </div>
        {loading ? <Loading /> : error ? <div className="card-body"><ErrorBox error={error} /></div> : !all.length ? <Empty icon={Trophy} title="No offers" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Student</th><th>Company</th><th className="num">CTC</th><th>Offered</th><th>Respond by</th><th>Joining</th><th>Status</th></tr></thead>
            <tbody>{all.map((o) => (
              <tr key={o.offer_id}>
                <td><Person name={o.full_name} sub={`${o.roll_no} · ${o.dept_code} · ${o.batch_year}`} /></td>
                <td><b>{o.company_name}</b><div className="small muted">{o.job_title}</div></td>
                <td className="num strong nowrap">{lpa(o.ctc_lpa)}</td>
                <td className="small">{fmtDate(o.offer_date)}</td><td className="small">{fmtDate(o.respond_by)}</td><td className="small">{fmtDate(o.joining_date)}</td>
                <td><Badge value={o.status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
