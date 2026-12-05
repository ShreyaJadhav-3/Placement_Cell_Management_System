import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { Card, ErrorBox, Field, Loading, PageHeader, useForm, useToast } from '../../components/ui';

export default function Settings() {
  const { data, loading } = useFetch('/admin/policy');
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const toast = useToast();
  const admin = useForm({ designation: 'Placement Coordinator' });
  const [aErr, setAErr] = useState('');
  useEffect(() => { if (data) setP(data); }, [data]);

  const save = async () => {
    setErr('');
    try { setP((await api.put('/admin/policy', p)).data); toast.success('Placement policy saved'); } catch (e) { setErr(errMsg(e)); }
  };
  const addAdmin = async () => {
    setAErr('');
    try { await api.post('/admin/admins', admin.values); toast.success('TnP account created'); admin.setValues({ designation: 'Placement Coordinator' }); } catch (e) { setAErr(errMsg(e)); }
  };

  if (loading || !p) return <Loading />;
  return (
    <>
      <PageHeader title="Placement policy" subtitle="Rules applied automatically when students apply to drives." />
      <div className="grid g2">
        <Card title="Dream-company rule">
          <div className="form-grid">
            <Field label="Dream threshold (LPA)" help="Placed students may apply only to drives at or above this CTC"><input className="input" type="number" step="0.5" value={p.dream_ctc_lpa} onChange={(e) => setP({ ...p, dream_ctc_lpa: e.target.value })} /></Field>
            <Field label="Upgrade factor" help="New CTC must be ≥ factor × current accepted CTC"><input className="input" type="number" step="0.05" value={p.upgrade_factor} onChange={(e) => setP({ ...p, upgrade_factor: e.target.value })} /></Field>
            <Field label="Max active applications" help="APPLIED + SHORTLISTED + IN_PROCESS at a time"><input className="input" type="number" value={p.max_active_apps} onChange={(e) => setP({ ...p, max_active_apps: e.target.value })} /></Field>
            <Field label="Academic year"><input className="input" value={p.academic_year} onChange={(e) => setP({ ...p, academic_year: e.target.value })} /></Field>
          </div>
          <div className="mt"><ErrorBox error={err} /></div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={save}>Save policy</button></div>
        </Card>
        <Card title="Add TnP staff account">
          <div className="form-grid">
            <Field label="Full name"><input className="input" {...admin.bind('full_name')} /></Field>
            <Field label="Designation"><input className="input" {...admin.bind('designation')} /></Field>
            <Field label="Email"><input className="input" type="email" {...admin.bind('email')} /></Field>
            <Field label="Temporary password"><input className="input" type="password" {...admin.bind('password')} /></Field>
          </div>
          <div className="mt"><ErrorBox error={aErr} /></div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={addAdmin}><UserPlus /> Create account</button></div>
        </Card>
      </div>
    </>
  );
}
