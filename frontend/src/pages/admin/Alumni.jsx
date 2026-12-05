import { useState } from 'react';
import { Users } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Person } from '../../components/ui';

export default function AdminAlumni() {
  const { data, loading, error } = useFetch('/admin/alumni');
  const [q, setQ] = useState('');
  const list = (data || []).filter((a) => !q || `${a.full_name} ${a.current_company} ${a.dept_code}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Alumni" subtitle="Alumni registered with the placement cell." />
      <Card pad={false}>
        <div className="toolbar"><input className="input" placeholder="Search name, company, branch" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {loading ? <Loading /> : error ? <div className="card-body"><ErrorBox error={error} /></div> : !list.length ? <Empty icon={Users} title="No alumni" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Alumnus</th><th>Branch · Year</th><th>Works at</th><th className="num">Experience</th><th>Mentoring</th><th>Account</th></tr></thead>
            <tbody>{list.map((a) => (
              <tr key={a.alumni_id}>
                <td><Person name={a.full_name} sub={a.email} /></td>
                <td>{a.dept_code} · {a.passout_year}</td>
                <td><b>{a.current_company}</b><div className="small muted">{a.designation}{a.city ? ` · ${a.city}` : ''}</div></td>
                <td className="num">{a.experience_years} yrs</td>
                <td>{a.open_to_mentor ? <Badge color="green">Open</Badge> : <Badge color="gray">Not now</Badge>}</td>
                <td><Badge value={a.account_status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
