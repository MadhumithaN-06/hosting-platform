import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RequestsAPI, DeploymentsAPI, RequestItem } from '../api/client';

export default function DeploymentSummary() {
  const { requestId, deploymentId } = useParams<{ requestId: string; deploymentId: string }>();
  const [request, setRequest] = useState<RequestItem | null>(null);
  const [nodes, setNodes] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId || !deploymentId) return;
    Promise.all([
      RequestsAPI.get(requestId),
      RequestsAPI.getSpec(requestId),
      DeploymentsAPI.get(deploymentId),
      DeploymentsAPI.resources(deploymentId),
    ])
      .then(([req, spec, dep, res]) => {
        setRequest(req);
        setNodes(spec.nodes || []);
        setStatus(dep.status);
        setResources(res);
      })
      .catch((e: any) => setError(e.message || 'Could not load the deployment summary.'));
  }, [requestId, deploymentId]);

  if (error) return <div className="empty-state">{error}</div>;
  if (!request) return <div className="empty-state">Loading summary...</div>;

  // Find the web server (nginx) and build the link to the live site
  const webNode = nodes.find((n) => n.type === 'server' && n.config?.ports?.length);
  const hostPort = webNode ? String(webNode.config.ports[0]).split(':')[0] : '8080';
  const siteUrl = `http://localhost:${hostPort}`;

  const portsFor = (r: any) => {
    const match = nodes.find((n) => n.config?.image === r.image);
    return match?.config?.ports?.length ? match.config.ports.join(', ') : '';
  };

  const body = (request as any).body as string | undefined;

  const card: React.CSSProperties = {
    background: 'var(--panel, #171923)',
    border: '1px solid var(--border, #303342)',
    borderRadius: 12,
    padding: 24,
  };

  return (
    <div style={{ padding: 32 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: 0 }}>Deployment Summary</h2>
          <div style={{ color: 'var(--text-dim)', fontSize: 13, marginTop: 4 }}>
            Customer requirements and what was deployed for them.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to={`/workspace/${requestId}`}>
            <button className="btn-secondary">Back to workspace</button>
          </Link>
          <Link to="/">
            <button className="btn-secondary">All requests</button>
          </Link>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 24 }}>
        {/* LEFT: what the customer asked for */}
        <div style={card}>
          <h3 style={{ marginTop: 0 }}>Customer Requirements</h3>

          <div className="section-title">From</div>
          <div style={{ marginBottom: 16 }}>{request.customer_email}</div>

          <div className="section-title">Subject</div>
          <div style={{ marginBottom: 16 }}>{request.title}</div>

          {body && (
            <>
              <div className="section-title">Requirements</div>
              <div
                style={{
                  padding: 14,
                  background: 'var(--input, #202331)',
                  borderRadius: 8,
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.5,
                  marginBottom: 16,
                }}
              >
                {body}
              </div>
            </>
          )}

          <div className="section-title">Detected from the email ({nodes.length})</div>
          {nodes.map((n) => (
            <div key={n.id} style={{ padding: '6px 0' }}>
              {n.type}: {n.label}
            </div>
          ))}
        </div>

        {/* RIGHT: what was deployed */}
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ marginTop: 0 }}>Deployed Result</h3>
            <span className={`status-pill status-${status}`}>{status}</span>
          </div>

          <div className="section-title">Services</div>
          <div className="resource-list" style={{ marginBottom: 20 }}>
            {resources.length === 0 && (
              <p style={{ color: 'var(--text-dim)', fontSize: 12 }}>No resources found.</p>
            )}
            {resources.map((r) => (
              <div key={r.id} className="resource-row">
                <div>
                  <div className="name">{r.name}</div>
                  <div className="meta">
                    {r.image}
                    {portsFor(r) ? ` - ports ${portsFor(r)}` : ''}
                  </div>
                </div>
                <span className={`status-pill status-${r.status === 'RUNNING' ? 'DEPLOYED' : r.status}`}>
                  {r.status}
                </span>
              </div>
            ))}
          </div>

          <div className="section-title">Live site</div>
          <div style={{ marginBottom: 12, fontFamily: 'monospace' }}>{siteUrl}</div>
          <a href={siteUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            <button className="btn-primary">Open site</button>
          </a>
        </div>
      </div>
    </div>
  );
}
