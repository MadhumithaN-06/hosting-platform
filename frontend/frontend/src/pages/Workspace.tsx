import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import CanvasEditor, { CanvasEditorHandle } from '../components/canvas/CanvasEditor';
import LiveLogTerminal from '../components/terminal/LiveLogTerminal';
import RequestDetailsModal from '../components/RequestDetailsModal';
import { useToast } from '../components/Toast';
import { RequestsAPI, CatalogAPI, DeploymentsAPI, CatalogItem, RequestItem } from '../api/client';

export default function Workspace() {
  const { requestId } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const [request, setRequest] = useState<RequestItem | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [spec, setSpec] = useState<{ nodes: any[]; edges: any[] } | null>(null);
  const [graph, setGraph] = useState<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });
  const [deploymentId, setDeploymentId] = useState<string | null>(null);
  const [deployStatus, setDeployStatus] = useState<string>('IDLE');
  const [resources, setResources] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const canvasRef = useRef<CanvasEditorHandle>(null);
  const { showToast } = useToast();
  const prevStatusRef = useRef<string>('IDLE');

  useEffect(() => {
    if (!requestId) return;
    RequestsAPI.get(requestId).then(setRequest);
    CatalogAPI.list().then(setCatalog);
    RequestsAPI.getSpec(requestId).then((s) => {
      setSpec(s);
      setGraph({ nodes: s.nodes, edges: s.edges });
    });
  }, [requestId]);

  useEffect(() => {
    if ((deployStatus === 'DEPLOYED' || (resources.length > 0 && resources.every((r) => r.status === 'RUNNING'))) && deploymentId && requestId) {
    const t = setTimeout(() => navigate(`/summary/${requestId}/${deploymentId}`), 1500);
    return () => clearTimeout(t);
  }
}, [deployStatus, resources, deploymentId, requestId, navigate]);

  const handleGraphChange = useCallback((nodes: any[], edges: any[]) => {
    setGraph({ nodes, edges });
  }, []);

  const saveSpec = async () => {
    if (!requestId) return;
    setSaving(true);
    try {
      await RequestsAPI.saveSpec(requestId, graph.nodes, graph.edges);
      showToast('Draft saved.', 'success');
    } catch (e: any) {
      showToast(`Failed to save draft: ${e.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const deploy = async () => {
    if (!requestId) return;
    if (graph.nodes.length === 0) {
      showToast('Add at least one resource to the canvas before deploying.', 'error');
      return;
    }
    try {
      await RequestsAPI.saveSpec(requestId, graph.nodes, graph.edges);
      const { deploymentId: id } = await DeploymentsAPI.deploy(requestId);
      setDeploymentId(id);
      setDeployStatus('PENDING');
      prevStatusRef.current = 'PENDING';
      showToast('Deployment started — watch the live terminal.', 'info');
      pollResources(id);
    } catch (e: any) {
      showToast(`Failed to start deployment: ${e.message}`, 'error');
    }
  };

  const handleStatusChange = (status: string) => {
    setDeployStatus(status);
    if (status !== prevStatusRef.current) {
      if (status === 'DEPLOYED') showToast('Deployment succeeded — all resources running.', 'success');
      if (status === 'FAILED') showToast('Deployment failed — check the terminal for details.', 'error');
      if (status === 'STOPPED') showToast('Deployment stopped.', 'info');
      if (status === 'REMOVED') showToast('All resources removed.', 'info');
      prevStatusRef.current = status;
    }
  };

  const removeCartItem = (nodeId: string) => {
    canvasRef.current?.removeNode(nodeId);
  };

  
  const pollResources = (id: string) => {
    const interval = setInterval(async () => {
      try {
        const [res, dep] = await Promise.all([
          DeploymentsAPI.resources(id),
          DeploymentsAPI.get(id),
        ]);

        setResources(res);
        setDeployStatus(dep.status);

        if (['DEPLOYED', 'FAILED', 'STOPPED', 'REMOVED'].includes(dep.status)) {
          clearInterval(interval);
        }
      } catch (error) {
        console.error('Failed to refresh deployment details:', error);
        clearInterval(interval);
        showToast('Could not refresh deployment details. Check the backend error.', 'error');
      }
    }, 2000);
  };


  const stopDeployment = async () => {
    if (!deploymentId) return;
    try {
      await DeploymentsAPI.stop(deploymentId);
      showToast('Stopping deployment…', 'info');
    } catch (e: any) {
      showToast(`Failed to stop deployment: ${e.message}`, 'error');
    }
  };

  const removeDeployment = async () => {
    if (!deploymentId) return;
    try {
      await DeploymentsAPI.remove(deploymentId);
      showToast('Removing deployment…', 'info');
    } catch (e: any) {
      showToast(`Failed to remove deployment: ${e.message}`, 'error');
    }
  };

  if (!spec) return <div className="empty-state">Loading workspace…</div>;

  const isDeploying = deployStatus === 'PENDING' || deployStatus === 'RUNNING';
  const isDeployed = deployStatus === 'DEPLOYED';

  return (
    <div className="workspace">
      <div className="canvas-area">
        <CanvasEditor
          ref={canvasRef}
          catalog={catalog}
          initialNodes={spec.nodes}
          initialEdges={spec.edges}
          onGraphChange={handleGraphChange}
        />
        <div className="deploy-bar">
          <strong style={{ fontSize: 13 }}>{request?.title}</strong>
          <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>{graph.nodes.length} resource(s)</span>
          <button className="details-btn" onClick={() => setShowDetails(true)}>
            Details
          </button>
          <div style={{ flex: 1 }} />
           {deploymentId && (
             <button className="btn-secondary" onClick={() => 
           navigate(`/summary/${requestId}/${deploymentId}`)}>
              View Summary
             </button>
           )}
          <button className="btn-secondary" onClick={saveSpec} disabled={saving}>
            {saving ? 'Saving…' : 'Save Draft'}
          </button>
          {!isDeployed && !isDeploying && (
            <button className="btn-primary" onClick={deploy} disabled={graph.nodes.length === 0}>
              ▶ Deploy
            </button>
          )}
          {isDeploying && (
            <button className="btn-primary" disabled>
              Deploying…
            </button>
          )}
          {isDeployed && (
            <>
              <button className="btn-secondary" onClick={stopDeployment}>
                ⏸ Stop
              </button>
              <button className="btn-danger" onClick={removeDeployment}>
                ✕ Remove
              </button>
            </>
          )}
        </div>
      </div>

      <div className="side-panel">
        <div className="section-title">Resources To Deploy ({graph.nodes.length})</div>
        <div className="cart-list">
          {graph.nodes.length === 0 ? (
            <div className="cart-empty">Drag items from the palette onto the canvas to add them here.</div>
          ) : (
            graph.nodes.map((n: any) => (
              <div key={n.id} className="cart-row">
                <div>
                  <div className="name">{n.type}: {n.label}</div>
                  <div className="meta">
                    {n.config?.image} {n.config?.ports?.length ? `· ${n.config.ports.join(', ')}` : ''}
                  </div>
                </div>
                {!isDeploying && !isDeployed && (
                  <button className="cart-remove-btn" title="Remove from canvas" onClick={() => removeCartItem(n.id)}>
                    ✕
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="section-title">Live Deployment Terminal</div>
        <LiveLogTerminal deploymentId={deploymentId} onStatus={handleStatusChange} />

        <div className="section-title">Deployed Resources</div>
        <div className="resource-list">
          {resources.length === 0 && <p style={{ color: 'var(--text-dim)', fontSize: 12 }}>No resources yet.</p>}
          {resources.map((r) => (
            <div key={r.id} className="resource-row">
              <div>
                <div className="name">{r.name}</div>
                <div className="meta">{r.image} · {r.external_id?.slice(0, 12)}</div>
              </div>
              <span className={`status-pill status-${r.status === 'RUNNING' ? 'DEPLOYED' : r.status}`}>{r.status}</span>
            </div>
          ))}
        </div>
      </div>

      {showDetails && requestId && <RequestDetailsModal requestId={requestId} onClose={() => setShowDetails(false)} />}
    </div>
  );
}