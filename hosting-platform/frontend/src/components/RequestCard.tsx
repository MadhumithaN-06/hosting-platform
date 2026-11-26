import { useNavigate } from 'react-router-dom';
import { RequestItem } from '../api/client';

export default function RequestCard({ request }: { request: RequestItem }) {
  const navigate = useNavigate();
  const nodeCount = request.parsed_summary?.nodes?.length ?? 0;

  return (
    <div className="card" onClick={() => navigate(`/workspace/${request.id}`)}>
      <span className={`status-pill status-${request.status}`}>{request.status.replace('_', ' ')}</span>
      <h3 style={{ marginTop: 10 }}>{request.title}</h3>
      <p>From: {request.customer_email}</p>
      <p>{nodeCount} resource{nodeCount === 1 ? '' : 's'} detected from email</p>
      <p>{new Date(request.created_at).toLocaleString()}</p>
    </div>
  );
}
