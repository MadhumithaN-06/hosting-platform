
import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { Server as SocketIOServer } from 'socket.io';
import db from '../db';
import { runDeployment, stopDeployment, removeDeployment } from '../orchestrator';

export function deploymentsRouter(io: SocketIOServer) {
  const router = Router();

  // Start a deployment for a request's latest or specified spec.
  router.post('/requests/:id/deploy', async (req, res) => {
    const requestId = req.params.id;
    const { specId, driver } = req.body as {
      specId?: string;
      driver?: string;
    };

    try {
      const request = db
        .prepare('SELECT id FROM requests WHERE id = ?')
        .get(requestId);

      if (!request) {
        return res.status(404).json({ error: 'Request not found.' });
      }

      const spec = specId
        ? db.prepare('SELECT * FROM deployment_specs WHERE id = ? AND request_id = ?')
            .get(specId, requestId)
        : db.prepare(
            'SELECT * FROM deployment_specs WHERE request_id = ? ORDER BY version DESC LIMIT 1'
          ).get(requestId);

      if (!spec) {
        return res.status(400).json({
          error: 'No deployment spec found for this request. Save the canvas first.',
        });
      }

      const deploymentId = uuid();
      const selectedDriver = driver || process.env.INFRA_DRIVER || 'docker';

      db.prepare(`
        INSERT INTO deployments (id, request_id, spec_id, driver, status)
        VALUES (?, ?, ?, ?, 'PENDING')
      `).run(deploymentId, requestId, (spec as any).id, selectedDriver);

      db.prepare(`
        UPDATE requests
        SET status = 'DEPLOYING', updated_at = datetime('now')
        WHERE id = ?
      `).run(requestId);

      // Return the deployment ID immediately.
      res.status(202).json({ deploymentId });

      // Run deployment in the background and record any failure.
      void runDeployment(deploymentId, io)
        .then(() => {
          const deployment = db
            .prepare('SELECT status FROM deployments WHERE id = ?')
            .get(deploymentId) as { status: string } | undefined;

          const status =
            deployment?.status === 'DEPLOYED' ? 'DEPLOYED' : 'FAILED';

          db.prepare(`
            UPDATE requests
            SET status = ?, updated_at = datetime('now')
            WHERE id = ?
          `).run(status, requestId);
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);

          console.error(`[Deployment ${deploymentId}] Failed:`, error);

          try {
            db.prepare(`
              UPDATE deployments
              SET status = 'FAILED',
                  error_message = ?,
                  finished_at = datetime('now')
              WHERE id = ?
            `).run(message, deploymentId);

            db.prepare(`
              UPDATE requests
              SET status = 'FAILED', updated_at = datetime('now')
              WHERE id = ?
            `).run(requestId);
          } catch (dbError) {
            console.error(
              `[Deployment ${deploymentId}] Could not save failure:`,
              dbError
            );
          }
        });
    } catch (error: unknown) {
      console.error(`[Deploy request ${requestId}] Failed:`, error);

      const message =
        error instanceof Error ? error.message : 'Internal server error';

      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  // Get deployment details.
  router.get('/deployments/:id', (req, res) => {
    const row = db
      .prepare('SELECT * FROM deployments WHERE id = ?')
      .get(req.params.id);

    if (!row) {
      return res.status(404).json({ error: 'Deployment not found.' });
    }

    res.json(row);
  });

  // Get resources belonging to a deployment.
  router.get('/deployments/:id/resources', (req, res) => {
    const rows = db
      .prepare(`
        SELECT * FROM deployment_resources
        WHERE deployment_id = ?
        ORDER BY created_at ASC
      `)
      .all(req.params.id);

    res.json(
      rows.map((resource: any) => ({
        ...resource,
        ports: JSON.parse(resource.ports || '[]'),
        env: JSON.parse(resource.env || '{}'),
      }))
    );
  });

  // Get deployment logs.
  router.get('/deployments/:id/logs', (req, res) => {
    const rows = db
      .prepare(`
        SELECT * FROM deployment_logs
        WHERE deployment_id = ?
        ORDER BY id ASC
      `)
      .all(req.params.id);

    res.json(rows);
  });

  // Stop a deployment.
  router.post('/deployments/:id/stop', (req, res) => {
    const deployment = db
      .prepare('SELECT id FROM deployments WHERE id = ?')
      .get(req.params.id);

    if (!deployment) {
      return res.status(404).json({ error: 'Deployment not found.' });
    }

    res.status(202).json({ ok: true });

    stopDeployment(req.params.id, io).catch((error: unknown) => {
      console.error(`[Stop deployment ${req.params.id}] Failed:`, error);
    });
  });

  // Remove a deployment.
  router.post('/deployments/:id/remove', (req, res) => {
    const deployment = db
      .prepare('SELECT id FROM deployments WHERE id = ?')
      .get(req.params.id);

    if (!deployment) {
      return res.status(404).json({ error: 'Deployment not found.' });
    }

    res.status(202).json({ ok: true });

    removeDeployment(req.params.id, io).catch((error: unknown) => {
      console.error(`[Remove deployment ${req.params.id}] Failed:`, error);
    });
  });

  return router;
}
