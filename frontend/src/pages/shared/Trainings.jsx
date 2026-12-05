import { useState } from 'react';
import { Award, BookOpen, Plus, Users } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { fmtDate, title } from '../../lib/format';
import { Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Person, Progress, useForm, useToast } from '../../components/ui';

function NewTraining({ onClose, onSaved }) {
  const f = useForm({ training_type: 'TECHNICAL', total_sessions: 10, capacity: 60 });
  const [err, setErr] = useState('');
  const save = async () => { try { await api.post('/trainings', f.values); onSaved(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <Modal open onClose={onClose} title="New training program" footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Create</button></>}>
      <div className="form-grid">
        <Field label="Title" full><input className="input" {...f.bind('title')} /></Field>
        <Field label="Type"><select className="input" {...f.bind('training_type')}>{['APTITUDE', 'TECHNICAL', 'SOFT_SKILLS', 'MOCK_INTERVIEW'].map((t) => <option key={t} value={t}>{title(t)}</option>)}</select></Field>
        <Field label="Trainer"><input className="input" {...f.bind('trainer')} /></Field>
        <Field label="Start"><input className="input" type="date" {...f.bind('start_date')} /></Field>
        <Field label="End"><input className="input" type="date" {...f.bind('end_date')} /></Field>
        <Field label="Sessions"><input className="input" type="number" {...f.bind('total_sessions')} /></Field>
        <Field label="Seats"><input className="input" type="number" {...f.bind('capacity')} /></Field>
        <Field label="Description" full><textarea className="input" {...f.bind('description')} /></Field>
      </div>
      <div className="mt"><ErrorBox error={err} /></div>
    </Modal>
  );
}

function Enrollments({ training, onClose }) {
  const { data, loading, reload } = useFetch(`/trainings/${training.training_id}/enrollments`);
  const [edits, setEdits] = useState({});
  const toast = useToast();
  const save = async (e) => {
    const v = edits[e.student_id];
    try {
      const r = await api.patch(`/trainings/${training.training_id}/enrollments/${e.student_id}`, { sessions_attended: v?.sessions_attended ?? e.sessions_attended, final_score: v?.final_score ?? e.final_score });
      toast.success(r.data.certified ? 'Saved — certified (≥75% attendance & ≥60 score)' : 'Saved');
      setEdits((s) => ({ ...s, [e.student_id]: undefined })); reload();
    } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <Modal open wide onClose={onClose} title={`${training.title} · enrollments`}>
      {loading ? <Loading /> : !data.length ? <Empty title="No enrollments yet" /> : (
        <div className="result-table" style={{ maxHeight: 520 }}><table className="table">
          <thead><tr><th>Student</th><th style={{ width: 130 }}>Attended / {training.total_sessions}</th><th style={{ width: 110 }}>Score</th><th>Certified</th><th /></tr></thead>
          <tbody>{data.map((e) => (
            <tr key={e.student_id}>
              <td><Person name={e.full_name} sub={`${e.roll_no} · ${e.dept_code}`} /></td>
              <td><input className="input" type="number" min="0" value={edits[e.student_id]?.sessions_attended ?? e.sessions_attended} onChange={(x) => setEdits((s) => ({ ...s, [e.student_id]: { ...s[e.student_id], sessions_attended: x.target.value } }))} /></td>
              <td><input className="input" type="number" min="0" max="100" value={edits[e.student_id]?.final_score ?? e.final_score ?? ''} onChange={(x) => setEdits((s) => ({ ...s, [e.student_id]: { ...s[e.student_id], final_score: x.target.value } }))} /></td>
              <td>{e.certified ? <Badge color="green">Certified</Badge> : <Badge color="gray">No</Badge>}</td>
              <td><button className="btn sm" disabled={!edits[e.student_id]} onClick={() => save(e)}>Save</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Modal>
  );
}

export default function Trainings() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const { data, loading, error, reload } = useFetch('/trainings');
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState(null);
  const toast = useToast();

  const enroll = async (t) => {
    try { await api.post(`/trainings/${t.training_id}/enroll`); toast.success(`Enrolled in ${t.title}`); reload(); }
    catch (e) { toast.error(errMsg(e)); reload(); }
  };

  return (
    <>
      <PageHeader title="Training programs" subtitle={isAdmin ? 'Aptitude, technical and soft-skill programs with attendance and certification.' : 'Aptitude, technical and soft-skill programs run by the placement cell.'}
        actions={isAdmin && <button className="btn primary" onClick={() => setCreating(true)}><Plus /> New program</button>} />
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={BookOpen} title="No programs yet" /> : (
        <div className="grid g3">
          {data.map((t) => {
            const full = t.enrolled >= t.capacity;
            return (
              <div key={t.training_id} className="card card-pad stack" style={{ gap: 10 }}>
                <div className="row between"><Badge color="indigo">{title(t.training_type)}</Badge><Badge value={t.phase} /></div>
                <div><h3>{t.title}</h3><div className="small muted">{t.trainer} · {fmtDate(t.start_date)} – {fmtDate(t.end_date)} · {t.total_sessions} sessions</div></div>
                {t.description && <p className="small" style={{ color: 'var(--ink-2)' }}>{t.description}</p>}
                <div>
                  <div className="row between small mb" style={{ marginBottom: 6 }}><span className="row" style={{ gap: 4 }}><Users size={14} /> {t.enrolled} / {t.capacity} seats</span>{isAdmin && <span className="muted">{t.certified_count} certified</span>}</div>
                  <Progress value={(t.enrolled / t.capacity) * 100} color={full ? 'accent' : ''} />
                </div>
                {!isAdmin && t.is_enrolled && (
                  <div className="alert success small" style={{ padding: '8px 10px' }}>
                    {t.my_certified ? <><Award /> Certified · score {t.my_score}</> : <>Enrolled · attended {t.my_sessions}/{t.total_sessions}{t.my_score != null ? ` · score ${t.my_score}` : ''}</>}
                  </div>
                )}
                <div className="row" style={{ marginTop: 'auto' }}>
                  {isAdmin ? <button className="btn sm" onClick={() => setViewing(t)}>Attendance & scores</button>
                    : !t.is_enrolled && t.phase !== 'COMPLETED' && <button className="btn sm primary" disabled={full} onClick={() => enroll(t)}>{full ? 'Full' : t.capacity - t.enrolled === 1 ? 'Grab the last seat' : 'Enroll'}</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {creating && <NewTraining onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
      {viewing && <Enrollments training={viewing} onClose={() => { setViewing(null); reload(); }} />}
    </>
  );
}
