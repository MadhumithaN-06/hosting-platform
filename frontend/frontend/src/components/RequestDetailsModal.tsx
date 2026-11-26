import { useEffect, useState } from 'react';
import { RequestsAPI, RequestItem } from '../api/client';

interface RequestDetailsModalProps {
  requestId: string;
  onClose: () => void;
}

export default function RequestDetailsModal({
  requestId,
  onClose,
}: RequestDetailsModalProps) {
  const [request, setRequest] = useState<RequestItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    RequestsAPI.get(requestId)
      .then((data) => {
        setRequest(data);
        setLoading(false);
      })
      .catch((err: any) => {
        setError(err.message || 'Failed to load request details.');
        setLoading(false);
      });
  }, [requestId]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 'min(700px, 95vw)',
          maxHeight: '85vh',
          overflowY: 'auto',
          background: 'var(--panel, #171923)',
          border: '1px solid var(--border, #303342)',
          borderRadius: 12,
          padding: 24,
          color: 'var(--text, #fff)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
          }}
        >
          <h2 style={{ margin: 0 }}>Request Details</h2>

          <button
            onClick={onClose}
            className="btn-secondary"
          >
            Close
          </button>
        </div>

        {loading && (
          <div className="empty-state">
            Loading request details...
          </div>
        )}

        {error && (
          <div style={{ color: '#ff6b6b' }}>
            {error}
          </div>
        )}

        {!loading && !error && request && (
          <div>
            <div style={{ marginBottom: 18 }}>
              <div className="section-title">Title</div>
              <div>{request.title}</div>
            </div>

            {'from' in request && (
              <div style={{ marginBottom: 18 }}>
                <div className="section-title">From</div>
                <div>{(request as any).from}</div>
              </div>
            )}

            {'sender' in request && (
              <div style={{ marginBottom: 18 }}>
                <div className="section-title">Sender</div>
                <div>{(request as any).sender}</div>
              </div>
            )}

            {'subject' in request && (
              <div style={{ marginBottom: 18 }}>
                <div className="section-title">Subject</div>
                <div>{(request as any).subject}</div>
              </div>
            )}

            {'body' in request && (
              <div style={{ marginBottom: 18 }}>
                <div className="section-title">Requirements</div>

                <div
                  style={{
                    padding: 14,
                    background: 'var(--input, #202331)',
                    borderRadius: 8,
                    whiteSpace: 'pre-wrap',
                    lineHeight: 1.5,
                  }}
                >
                  {(request as any).body}
                </div>
              </div>
            )}

            <div>
              <div className="section-title">Request ID</div>
              <div
                style={{
                  fontFamily: 'monospace',
                  fontSize: 12,
                  color: 'var(--text-dim)',
                }}
              >
                {requestId}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}