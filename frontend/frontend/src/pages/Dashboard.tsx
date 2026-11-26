import { useEffect, useState } from 'react';
import { RequestsAPI, RequestItem, EmailAPI } from '../api/client';
import { getSocket } from '../api/socket';
import RequestCard from '../components/RequestCard';

export default function Dashboard() {
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [showSimulate, setShowSimulate] = useState(false);
  const [form, setForm] = useState({
    from: 'customer@example.com',
    subject: 'Need hosting for my app',
    body: 'Hi, I need a server running nginx with a postgres database behind it, and redis for caching. Around 2GB RAM should be fine.',
  });

  const load = () => RequestsAPI.list().then(setRequests);

  useEffect(() => {
    load();
    const socket = getSocket();
    const onNew = () => load();
    socket.on('new-request', onNew);
    return () => {
      socket.off('new-request', onNew);
    };
  }, []);

  const submitSimulate = async () => {
    await EmailAPI.simulate(form.from, form.subject, form.body);
    setShowSimulate(false);
    load();
  };

  return (
    <div className="dashboard">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ margin: 0 }}>Incoming Requests</h2>
          <p style={{ color: 'var(--text-dim)', fontSize: 13, marginTop: 4 }}>
            Auto-created from customer emails. Click a request to open the deployment workspace.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowSimulate((s) => !s)}>
          {showSimulate ? 'Cancel' : '+ Simulate Inbound Email'}
        </button>
      </div>

      {showSimulate && (
        <div className="card" style={{ marginTop: 16, maxWidth: 560 }}>
          <div style={{ marginBottom: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--text-dim)' }}>From</label>
            <input
              style={inputStyle}
              value={form.from}
              onChange={(e) => setForm({ ...form, from: e.target.value })}
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--text-dim)' }}>Subject</label>
            <input
              style={inputStyle}
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
            />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 12, color: 'var(--text-dim)' }}>Body (requirements)</label>
            <textarea
              style={{ ...inputStyle, height: 90 }}
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </div>
          <button className="btn-primary" onClick={submitSimulate}>
            Send &amp; Parse
          </button>
          <p style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 8 }}>
            In production this same pipeline runs off a real IMAP inbox or an inbound-email
            webhook (SendGrid / Mailgun) — see backend/.env.example.
          </p>
        </div>
      )}

      {requests.length === 0 ? (
        <div className="empty-state">No requests yet. Simulate an inbound email to get started.</div>
      ) : (
        <div className="request-grid">
          {requests.map((r) => (
            <RequestCard key={r.id} request={r} />
          ))}
        </div>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  marginTop: 4,
  padding: '8px 10px',
  background: 'var(--panel-2)',
  border: '1px solid var(--border)',
  borderRadius: 6,
  color: 'var(--text)',
  fontSize: 13,
  fontFamily: 'inherit',
};
