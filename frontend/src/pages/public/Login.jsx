import { useState } from 'react';

const readLoggedOut = () => {
  try { const v = sessionStorage.getItem('pcms_loggedout'); sessionStorage.removeItem('pcms_loggedout'); return !!v; } catch { return false; }
};
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Building2, GraduationCap, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { errMsg } from '../../lib/api';
import { ErrorBox, Field } from '../../components/ui';
import logo from '../../logo.svg';

const ROLES = [
  ['STUDENT', 'Student', GraduationCap, 'student@college.edu'],
  ['ADMIN', 'TnP Admin', Building2, 'admin@college.edu'],
  ['ALUMNI', 'Alumni', Users, 'alumni@college.edu'],
];

export function AuthSide({ heading, text }) {
  return (
    <div className="auth-side">
      <Link to="/" className="brand" style={{ padding: 0 }}><img src={logo} alt="" /><div><b>PlaceIQ</b><small>Training & Placement Cell</small></div></Link>
      <div style={{ position: 'relative', zIndex: 1 }}>
        <h2>{heading}</h2>
        <p style={{ marginTop: 12, maxWidth: 420 }}>{text}</p>
      </div>
      <div className="small" style={{ color: '#7d87a6' }}>Training & Placement Cell</div>
    </div>
  );
}

export default function Login() {
  const [role, setRole] = useState('STUDENT');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [loggedOut] = useState(readLoggedOut);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await login(email, password, role);
      nav('/app');
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  const fillDemo = () => { setEmail(ROLES.find((r) => r[0] === role)[3]); setPassword('password123'); };

  return (
    <div className="auth-wrap">
      <AuthSide heading="One portal for the whole placement season." text="Drives, applications, interview rounds, offers, trainings and alumni mentorship." />
      <div className="auth-main">
        <form className="auth-box" onSubmit={submit}>
          <h1>Log in</h1>
          <p className="muted mt-sm">Choose how you are signing in.</p>
          {params.get('expired') && <div className="alert warn mt">Your session expired. Please log in again.</div>}
          {loggedOut && <div className="alert success mt">You have been logged out.</div>}
          <div className="role-tabs" role="radiogroup">
            {ROLES.map(([id, label, Icon]) => (
              <button type="button" key={id} role="radio" aria-checked={role === id} className={`role-tab ${role === id ? 'on' : ''}`} onClick={() => setRole(id)}>
                <Icon />{label}
              </button>
            ))}
          </div>
          <div className="stack">
            <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
            <ErrorBox error={error} />
            <button className="btn primary lg" disabled={busy}>{busy ? 'Signing in…' : <>Log in as {ROLES.find((r) => r[0] === role)[1]} <ArrowRight /></>}</button>
          </div>
          {role !== 'ADMIN' && <p className="small muted mt">New here? <Link to={`/register?as=${role.toLowerCase()}`}>Create a {role === 'ALUMNI' ? 'alumni' : 'student'} account</Link></p>}
          {role === 'ADMIN' && <p className="small muted mt">TnP accounts are created by the placement office, not by self-registration.</p>}
          <div className="demo-creds">Demo: <b>{ROLES.find((r) => r[0] === role)[3]}</b> / <b>password123</b> · <button type="button" onClick={fillDemo}>fill in</button></div>
        </form>
      </div>
    </div>
  );
}
