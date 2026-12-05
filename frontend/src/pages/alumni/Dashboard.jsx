import { Link } from 'react-router-dom';
import { MessagesSquare, ScrollText } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { lpa, pct } from '../../lib/format';
import { Badge, Card, ErrorBox, Loading, PageHeader, Progress } from '../../components/ui';

export default function AlumniDashboard() {
  const { data, loading, error } = useFetch('/alumni/me/dashboard');
  const unread = useFetch('/messages/unread-count');
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const p = data.profile;
  return (
    <>
      <PageHeader title={`Welcome back, ${p.full_name.split(' ')[0]}`} subtitle={`${p.designation} at ${p.current_company} · ${p.dept_name}, class of ${p.passout_year}`} />
      <div className="grid g3">
        <Card>
          <div className="row"><div className="dot-ico"><MessagesSquare /></div><div><h3>Student messages</h3><div className="small muted">{unread.data ? `${unread.data.unread} unread` : 'Open your inbox'}</div></div></div>
          <Link className="btn sm primary mt" to="/app/messages">Open messages</Link>
        </Card>
        <Card>
          <div className="row"><div className="dot-ico accent"><ScrollText /></div><div><h3>Share your interview story</h3><div className="small muted">Juniors read these before every drive.</div></div></div>
          <Link className="btn sm mt" to="/app/experiences">Write an experience</Link>
        </Card>
        <Card>
          <div className="row between"><h3>Mentoring</h3>{p.open_to_mentor ? <Badge color="green">Open</Badge> : <Badge color="gray">Paused</Badge>}</div>
          <p className="small muted mt-sm">Students can message you only while mentoring is open.</p>
          <Link className="btn sm mt" to="/app/profile">Change in profile</Link>
        </Card>
      </div>
      <div className="grid g2 mt">
        <Card title={`How ${p.dept_code} is doing`} pad={false}>
          <table className="table"><thead><tr><th>Batch</th><th>Placed</th><th style={{ width: '40%' }} /><th className="num">Top CTC</th></tr></thead>
            <tbody>{data.department.map((d) => (
              <tr key={d.batch_year}><td className="strong">{d.batch_year}</td><td>{d.placed}/{d.total_students} · {pct(d.placement_pct)}</td><td><Progress value={d.placement_pct} color="green" /></td><td className="num">{lpa(d.max_ctc)}</td></tr>
            ))}</tbody></table>
        </Card>
        <Card title="Top recruiters on campus" pad={false}>
          <table className="table"><thead><tr><th>Company</th><th className="num">Selected</th><th className="num">Top CTC</th></tr></thead>
            <tbody>{data.topRecruiters.map((c) => <tr key={c.company_name}><td className="strong">{c.company_name}</td><td className="num">{c.selected}</td><td className="num">{lpa(c.highest_ctc)}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </>
  );
}
