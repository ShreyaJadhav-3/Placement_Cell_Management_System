import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessagesSquare, Plus, Send } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { fmtDateTime, timeAgo } from '../../lib/format';
import { Avatar, Empty, Loading, Modal, PageHeader, useToast } from '../../components/ui';

export default function Messages() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const convs = useFetch('/messages/conversations');
  const [other, setOther] = useState(params.get('to') ? Number(params.get('to')) : null);
  const [thread, setThread] = useState(null);
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const contacts = useFetch(picking ? '/messages/contacts' : null);
  const endRef = useRef(null);
  const toast = useToast();

  const loadThread = async (id) => {
    try { setThread((await api.get(`/messages/with/${id}`)).data); } catch (e) { toast.error(errMsg(e)); }
  };

  useEffect(() => { if (other) { loadThread(other); setParams({}, { replace: true }); } }, [other]);  // eslint-disable-line
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [thread]);
  useEffect(() => {
    if (!other) return undefined;
    const t = setInterval(() => { loadThread(other); convs.reload(); }, 15000);   // light polling
    return () => clearInterval(t);
  }, [other]);  // eslint-disable-line

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await api.post('/messages', { to: other, text });
      setText(''); loadThread(other); convs.reload();
    } catch (err) { toast.error(errMsg(err)); }
  };

  if (convs.error?.includes('not available')) return <><PageHeader title="Messages" /><div className="alert warn">{convs.error}</div></>;

  return (
    <>
      <PageHeader title="Messages" subtitle={user.role === 'STUDENT' ? 'Ask alumni for guidance — referrals, preparation, company culture.' : 'Guide students from your department.'}
        actions={<button className="btn primary" onClick={() => setPicking(true)}><Plus /> New conversation</button>} />
      <div className="card chat">
        <div className="chat-list">
          {convs.loading ? <Loading /> : !convs.data?.length ? <Empty icon={MessagesSquare} title="No conversations">Start one with “New conversation”.</Empty> : convs.data.map((c) => (
            <div key={c.conversationId} className={`chat-item ${other === c.other.userId ? 'on' : ''}`} onClick={() => setOther(c.other.userId)}>
              <Avatar name={c.other.name} />
              <div className="meta"><b>{c.other.name}</b><span>{c.lastText}</span></div>
              <div className="right"><div className="tiny muted">{timeAgo(c.lastAt)}</div>{c.unread > 0 && <span className="nav-badge" style={{ marginTop: 4, display: 'inline-block' }}>{c.unread}</span>}</div>
            </div>
          ))}
        </div>
        <div className="chat-pane">
          {!other ? <div className="loading"><Empty icon={MessagesSquare} title="Pick a conversation" /></div> : !thread ? <Loading /> : <>
            <div className="card-head"><Avatar name={thread.user?.name} /><h3>{thread.user?.name} <span className="sub">· {thread.user?.subtitle}</span></h3></div>
            <div className="chat-msgs">
              {thread.messages.length === 0 && <Empty title="Say hello 👋">Introduce yourself and ask a specific question.</Empty>}
              {thread.messages.map((m) => (
                <div key={m._id} className={`bubble ${m.from.userId === user.id ? 'me' : ''}`}>{m.text}<time>{fmtDateTime(m.createdAt)}{m.from.userId === user.id && m.readAt ? ' · seen' : ''}</time></div>
              ))}
              <div ref={endRef} />
            </div>
            <form className="chat-input" onSubmit={send}>
              <input className="input" placeholder="Write a message…" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
              <button className="btn primary"><Send /> Send</button>
            </form>
          </>}
        </div>
      </div>
      <Modal open={picking} onClose={() => setPicking(false)} title={user.role === 'STUDENT' ? 'Message an alumnus' : 'Message a student'}>
        {contacts.loading ? <Loading /> : !contacts.data?.length ? <Empty title="Nobody available" /> : (
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {contacts.data.map((c) => (
              <div key={c.user_id} className="chat-item" onClick={() => { setOther(c.user_id); setPicking(false); }}>
                <Avatar name={c.name} /><div className="meta"><b>{c.name}</b><span>{c.subtitle}</span></div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
