import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, BookOpen, Briefcase, GraduationCap, Handshake, ShieldCheck } from 'lucide-react';
import { useFetch } from '../../lib/useFetch';
import { lpa, pct } from '../../lib/format';
import CompanyLogo from '../../components/CompanyLogo';
import logo from '../../logo.svg';

const features = [
  [Briefcase, 'Placement drives', 'Browse open drives, check eligibility instantly and apply in one click.'],
  [GraduationCap, 'Track every round', 'Follow your application from shortlist to final selection, round by round.'],
  [ShieldCheck, 'Verified profiles', 'Student and alumni accounts are verified by the placement cell before activation.'],
  [BookOpen, 'Training programs', 'Aptitude, technical and soft-skill programs with attendance and certificates.'],
  [Handshake, 'Alumni mentorship', 'Connect with seniors for guidance and read their interview experiences.'],
  [BarChart3, 'Placement reports', 'Department-wise statistics, packages and recruiter insights for the TnP office.'],
];

export default function Landing() {
  const { data } = useFetch('/public/stats');
  const latest = data?.batches?.find((b) => b.placement_pct > 60) || data?.batches?.[0];
  const current = data?.batches?.[0];
  return (
    <div className="public">
      <nav className="pub-nav">
        <div className="brand"><img src={logo} alt="" /><div><b>PlaceIQ</b><small>Training & Placement Cell</small></div></div>
        <span style={{ flex: 1 }} />
        <Link className="btn ghost" to="/register">Register</Link>
        <Link className="btn primary" to="/login">Log in <ArrowRight /></Link>
      </nav>

      <header className="hero">
        <div>
          <h1>Every drive, round and offer — <em>in one place.</em></h1>
          <p className="lead">The Training & Placement Cell portal for students, alumni and the placement office.</p>
          <div className="row wrap">
            <Link className="btn accent lg" to="/login">Open the portal <ArrowRight /></Link>
            <Link className="btn lg" to="/register">New student or alumni? Register</Link>
          </div>
        </div>
        <div className="hero-card">
          <div className="muted small">Batch {latest?.batch_year ?? '—'} placement rate</div>
          <div className="big">{latest ? pct(latest.placement_pct) : '—'}</div>
          <div className="grid g2 mt" style={{ position: 'relative', zIndex: 1 }}>
            <div><div className="muted small">Highest package</div><div style={{ color: '#fff', fontSize: 20, fontWeight: 650 }}>{lpa(latest?.highest_ctc)}</div></div>
            <div><div className="muted small">Offers made</div><div style={{ color: '#fff', fontSize: 20, fontWeight: 650 }}>{latest?.total_offers ?? '—'}</div></div>
            <div><div className="muted small">Current batch placed</div><div style={{ color: '#fff', fontSize: 20, fontWeight: 650 }}>{current ? `${current.placed} / ${current.students}` : '—'}</div></div>
            <div><div className="muted small">Recruiters</div><div style={{ color: '#fff', fontSize: 20, fontWeight: 650 }}>{data?.recruiters?.length ?? '—'}</div></div>
          </div>
        </div>
      </header>

      {data?.recruiters?.length > 0 && (
        <section className="pub-section">
          <h2 className="section-title">Our recruiters</h2>
          <div className="recruiters">
            {data.recruiters.map((r) => (
              <div key={r.name} className="recruiter">
                <CompanyLogo name={r.name} website={r.website} size={40} />
                <span>{r.name}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="pub-section">
        <h2 className="section-title">What you can do</h2>
        <div className="grid g3">
          {features.map(([Icon, t, d]) => (
            <div key={t} className="card feature"><div className="dot-ico"><Icon /></div><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <footer className="pub-footer">
        <div className="pub-section row between wrap">
          <span>© {new Date().getFullYear()} Training & Placement Cell. All rights reserved.</span>
          <span className="row" style={{ gap: 18 }}><Link to="/login">Log in</Link><Link to="/register">Register</Link></span>
        </div>
      </footer>
    </div>
  );
}
