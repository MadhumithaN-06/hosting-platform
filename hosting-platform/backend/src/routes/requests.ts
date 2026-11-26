import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import db from '../db';
import { DeploymentSpecJSON } from '../types';

export function requestsRouter() {
  const router = Router();

  router.get('/', (req, res) => {
    const status = req.query.status as string | undefined;
    const rows = status
      ? db.prepare(`SELECT * FROM requests WHERE status = ? ORDER BY created_at DESC`).all(status)
      : db.prepare(`SELECT * FROM requests ORDER BY created_at DESC`).all();
    res.json(rows.map(hydrate));
  });

  router.get('/:id', (req, res) => {
    const row = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Request not found' });
    res.json(hydrate(row));
  });

  router.patch('/:id/status', (req, res) => {
    const { status } = req.body;
    db.prepare(`UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, req.params.id);
    res.json({ ok: true });
  });

  router.patch('/:id/assign', (req, res) => {
    const { engineerId } = req.body;
    db.prepare(`UPDATE requests SET assigned_engineer_id = ?, status = 'IN_REVIEW', updated_at = datetime('now') WHERE id = ?`).run(
      engineerId,
      req.params.id
    );
    res.json({ ok: true });
  });

  // Get latest deployment spec (canvas graph) for a request; auto-creates
  // version 1 from parsed_summary the first time it's opened.
  router.get('/:id/spec', (req, res) => {
    const request = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(req.params.id) as any;
    if (!request) return res.status(404).json({ error: 'Request not found' });

    let spec = db
      .prepare(`SELECT * FROM deployment_specs WHERE request_id = ? ORDER BY version DESC LIMIT 1`)
      .get(req.params.id) as any;

    if (!spec) {
      const parsed: DeploymentSpecJSON = request.parsed_summary
        ? JSON.parse(request.parsed_summary)
        : { nodes: [], edges: [] };
      const id = uuid();
      db.prepare(
        `INSERT INTO deployment_specs (id, request_id, version, nodes, edges) VALUES (?, ?, 1, ?, ?)`
      ).run(id, req.params.id, JSON.stringify(parsed.nodes), JSON.stringify(parsed.edges));
      spec = db.prepare(`SELECT * FROM deployment_specs WHERE id = ?`).get(id);
    }

    res.json({ ...spec, nodes: JSON.parse(spec.nodes), edges: JSON.parse(spec.edges) });
  });

  // Save a new version of the canvas graph.
  router.post('/:id/spec', (req, res) => {
    const { nodes, edges } = req.body as DeploymentSpecJSON;
    const latest = db
      .prepare(`SELECT version FROM deployment_specs WHERE request_id = ? ORDER BY version DESC LIMIT 1`)
      .get(req.params.id) as any;
    const version = (latest?.version || 0) + 1;
    const id = uuid();
    db.prepare(
      `INSERT INTO deployment_specs (id, request_id, version, nodes, edges) VALUES (?, ?, ?, ?, ?)`
    ).run(id, req.params.id, version, JSON.stringify(nodes), JSON.stringify(edges));
    res.json({ id, version });
  });

  router.get('/:id/deployments', (req, res) => {
    const rows = db.prepare(`SELECT * FROM deployments WHERE request_id = ? ORDER BY started_at DESC`).all(req.params.id);
    res.json(rows);
  });

  return router;
}

function hydrate(row: any) {
  return { ...row, parsed_summary: row.parsed_summary ? JSON.parse(row.parsed_summary) : null };
}
