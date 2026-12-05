import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { ErrorBox, Field, Seg, useForm } from '../../components/ui';
import { AuthSide } from './Login';

const thisYear = new Date().getFullYear();

export default function Register() {
  const [params] = useSearchParams();
  const [kind, setKind] = useState(params.get('as') === 'alumni' ? 'alumni' : 'student');
  const { data: depts } = useFetch('/public/departments');
  const f = useForm({ gender: 'MALE', batch_year: thisYear + 1, passout_year: thisYear - 2, entry: '12TH', experience_years: 1 });
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const v = { ...f.values };
      if (kind === 'student') {
        if (v.entry === '12TH') delete v.diploma_percent; else delete v.twelfth_percent;
        delete v.entry;
      }
      const r = await api.post(`/auth/register/${kind}`, v);
      setDone(r.data.message);
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="auth-wrap">
        <AuthSide heading="Almost there." text="The TnP office checks every registration against college records before activating it." />
        <div className="auth-main"><div className="auth-box center">
          <CheckCircle2 size={44} color="var(--success)" />
          <h1 className="mt">Registration received</h1>
          <p className="muted mt-sm">{done}</p>
          <Link className="btn primary mt" to="/login">Back to login</Link>
        </div></div>
      </div>
    );
  }

  const deptSelect = (
    <select className="input" {...f.bind('dept_id')} required>
      <option value="">Select department</option>
      {depts?.map((d) => <option key={d.dept_id} value={d.dept_id}>{d.dept_name}</option>)}
    </select>
  );

  return (
    <div className="auth-wrap">
      <AuthSide heading="Join your college's placement portal." text="Students register once and apply to every eligible drive. Alumni register to mentor juniors and share interview experiences." />
      <div className="auth-main">
        <form className="auth-box wide" onSubmit={submit}>
          <h1>Create account</h1>
          <div className="row mt mb"><Seg value={kind} onChange={setKind} options={[['student', 'I am a student'], ['alumni', 'I am an alumnus']]} /></div>
          <div className="form-grid">
            {kind === 'student' ? <>
              <Field label="First name"><input className="input" {...f.bind('first_name')} required /></Field>
              <Field label="Last name"><input className="input" {...f.bind('last_name')} required /></Field>
              <Field label="Roll number" help="As printed on your college ID"><input className="input" {...f.bind('roll_no')} required /></Field>
              <Field label="Department">{deptSelect}</Field>
              <Field label="Passing-out year"><input className="input" type="number" {...f.bind('batch_year')} required /></Field>
              <Field label="Gender"><select className="input" {...f.bind('gender')}><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></select></Field>
              <Field label="Date of birth"><input className="input" type="date" {...f.bind('dob')} required /></Field>
              <Field label="Mobile"><input className="input" inputMode="numeric" maxLength={10} {...f.bind('phone')} required /></Field>
              <Field label="Current CGPA"><input className="input" type="number" step="0.01" min="0" max="10" {...f.bind('cgpa')} required /></Field>
              <Field label="10th %"><input className="input" type="number" step="0.01" min="0" max="100" {...f.bind('tenth_percent')} required /></Field>
              <Field label="Admission through"><select className="input" {...f.bind('entry')}><option value="12TH">12th (HSC)</option><option value="DIPLOMA">Diploma (lateral entry)</option></select></Field>
              {f.values.entry === '12TH'
                ? <Field label="12th %"><input className="input" type="number" step="0.01" {...f.bind('twelfth_percent')} required /></Field>
                : <Field label="Diploma %"><input className="input" type="number" step="0.01" {...f.bind('diploma_percent')} required /></Field>}
            </> : <>
              <Field label="Full name" full><input className="input" {...f.bind('full_name')} required /></Field>
              <Field label="Department">{deptSelect}</Field>
              <Field label="Passing-out year"><input className="input" type="number" {...f.bind('passout_year')} required /></Field>
              <Field label="Current company"><input className="input" {...f.bind('current_company')} required /></Field>
              <Field label="Designation"><input className="input" {...f.bind('designation')} required /></Field>
              <Field label="Experience (years)"><input className="input" type="number" step="0.5" {...f.bind('experience_years')} /></Field>
              <Field label="City"><input className="input" {...f.bind('city')} /></Field>
              <Field label="LinkedIn URL" full><input className="input" type="url" {...f.bind('linkedin_url')} /></Field>
            </>}
            <Field label="Email"><input className="input" type="email" {...f.bind('email')} required /></Field>
            <Field label="Password" help="At least 8 characters"><input className="input" type="password" minLength={8} {...f.bind('password')} required /></Field>
          </div>
          <div className="mt"><ErrorBox error={error} /></div>
          <div className="row between mt">
            <span className="small muted">Already registered? <Link to="/login">Log in</Link></span>
            <button className="btn primary lg" disabled={busy}>{busy ? 'Submitting…' : 'Submit for verification'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
