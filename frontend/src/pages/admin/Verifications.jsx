import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { timeAgo } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Person, useToast } from '../../components/ui';

export default function Verifications() {
  const { data, loading, error, reload } = useFetch('/admin/accounts/pending');
  const toast = useToast();
  const act = async (u, status) => {
    try {
      await api.patch(`/admin/accounts/${u.user_id}/status`, { status });
      toast.success(`${u.full_name} ${status === 'ACTIVE' ? 'verified' : 'blocked'}`);
      reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="Account verification" subtitle="Review new student and alumni registrations before they can log in." />
      <Card pad={false}>
        {loading ? <Loading /> : error ? <div className="card-body"><ErrorBox error={error} /></div> : data.length === 0 ? <Empty icon={ShieldCheck} title="All caught up">No accounts are waiting for verification.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Person</th><th>Type</th><th>Details</th><th>Registered</th><th /></tr></thead>
            <tbody>{data.map((u) => (
              <tr key={u.user_id}>
                <td><Person name={u.full_name} sub={u.email} /></td>
                <td><Badge value={u.role} /></td>
                <td className="small">{u.role === 'STUDENT'
                  ? <>{u.roll_no} · {u.dept_code} · batch {u.batch_year}<div className="muted">CGPA {u.cgpa} · {u.active_backlogs} backlogs</div></>
                  : <>{u.dept_code} · {u.passout_year}<div className="muted">{u.designation} at {u.current_company}</div></>}</td>
                <td className="small muted">{timeAgo(u.created_at)}</td>
                <td className="right nowrap">
                  <button className="btn sm success" onClick={() => act(u, 'ACTIVE')}><CheckCircle2 /> Verify</button>{' '}
                  <button className="btn sm danger" onClick={() => act(u, 'BLOCKED')}><XCircle /> Reject</button>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
