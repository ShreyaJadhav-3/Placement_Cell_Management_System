import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, CalendarClock, ClipboardCheck, Trophy, UserCircle } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { fmtDate, fmtDateTime, lpa, title } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Progress, Stat } from '../../components/ui';

export default function StudentDashboard() {
  const { data, loading, error } = useFetch('/students/me/dashboard');
  const notices = useFetch('/notices');
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const p = data.profile;
  const pending = data.offers.filter((o) => o.status === 'PENDING');
  const accepted = data.offers.find((o) => o.status === 'ACCEPTED');

  return (
    <>
      <PageHeader title={`Hello, ${p.first_name}`} subtitle={`${p.roll_no} · ${p.dept_name} · Batch ${p.batch_year}`}
        actions={<Link className="btn accent" to="/app/drives">Browse drives <ArrowRight /></Link>} />

      {pending.length > 0 && (
        <div className="alert success mb"><Trophy /><span>You have <b>{pending.length} offer{pending.length > 1 ? 's' : ''}</b> waiting for your response — {pending.map((o) => `${o.company_name} (${lpa(o.ctc_lpa)}, reply by ${fmtDate(o.respond_by)})`).join(', ')}. <Link to="/app/offers">Respond →</Link></span></div>
      )}

      <div className="grid g4">
        <Stat icon={Briefcase} label="Drives you can apply to" value={data.drives.can_apply} hint={`${data.drives.open_total} open drives right now`} />
        <Stat icon={ClipboardCheck} label="Active applications" value={data.applications.active} hint={`${data.applications.total} total · ${data.applications.rejected} not selected`} />
        <Stat icon={Trophy} label="Placement status" value={accepted ? 'Placed' : title(p.placement_status)} hint={accepted ? `${accepted.company_name} · ${lpa(accepted.ctc_lpa)}` : 'Keep applying!'} />
        <Stat icon={UserCircle} label="CGPA" value={p.cgpa} hint={`${p.active_backlogs} active backlogs`} />
      </div>

      <div className="grid g-2-1 mt">
        <Card title="Your next rounds" pad={false} actions={<Link className="btn sm" to="/app/applications">All applications</Link>}>
          {data.upcoming.length ? data.upcoming.map((u, i) => (
            <div key={i} className="list-item" style={{ padding: '12px 20px' }}>
              <div className="dot-ico accent"><CalendarClock /></div>
              <div style={{ flex: 1 }}><b>{u.company_name}</b> <span className="muted">· {u.job_title}</span>
                <div className="small muted">Round {u.round_no}: {u.round_name} ({title(u.round_type)}){u.venue ? ` · ${u.venue}` : ''}</div></div>
              <div className="small right">{u.scheduled_at ? fmtDateTime(u.scheduled_at) : 'Date TBA'}</div>
            </div>
          )) : <Empty icon={CalendarClock} title="No upcoming rounds">Apply to open drives to get started.</Empty>}
        </Card>
        <Card title="Profile strength">
          <div className="row between mb"><span className="value" style={{ fontFamily: 'var(--display)', fontSize: 30, fontWeight: 600 }}>{data.completeness}%</span><Badge value={p.placement_status} /></div>
          <Progress value={data.completeness} color={data.completeness === 100 ? 'green' : 'accent'} />
          <ul className="small muted" style={{ paddingLeft: 18, marginTop: 14, lineHeight: 1.9 }}>
            <li>{p.resume_url ? '✓' : '○'} Resume link</li>
            <li>{p.linkedin_url ? '✓' : '○'} LinkedIn profile</li>
            <li>{p.skills ? '✓' : '○'} Skills ({p.skills ? p.skills.split(',').length : 0})</li>
            <li>{p.phone && p.city ? '✓' : '○'} Contact & address</li>
          </ul>
          <Link className="btn sm mt" to="/app/profile">Update profile</Link>
        </Card>
      </div>

      <Card className="mt" title="Latest notices" pad={false} actions={<Link className="btn sm" to="/app/notices">All notices</Link>}>
        {notices.data?.length ? notices.data.slice(0, 4).map((n) => (
          <div key={n.notice_id} className="list-item" style={{ padding: '12px 20px' }}>
            <div style={{ flex: 1 }}><b>{n.title}</b> {n.is_pinned && <Badge color="amber">Pinned</Badge>}<div className="small muted" style={{ marginTop: 2 }}>{n.body}</div></div>
            <div className="tiny muted nowrap">{fmtDate(n.posted_at)}</div>
          </div>
        )) : <Empty title="No notices" />}
      </Card>
    </>
  );
}
