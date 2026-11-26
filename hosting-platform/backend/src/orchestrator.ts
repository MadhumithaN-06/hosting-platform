import { v4 as uuid } from 'uuid';
import { Server as SocketIOServer } from 'socket.io';
import db from './db';
import { getDriver } from './drivers/driverFactory';
import { DeploymentSpecJSON, DeploymentNode, LogLine, ResourceHandle } from './types';

/** Kahn's algorithm topological sort so dependencies (e.g. DB) deploy before dependents. */
function topoSort(nodes: DeploymentNode[], edges: { source: string; target: string }[]): DeploymentNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map(nodes.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));

  // edge source depends_on target => target must deploy first => target -> source
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    adj.get(e.target)!.push(e.source);
    inDegree.set(e.source, (inDegree.get(e.source) || 0) + 1);
  }

  const queue: string[] = nodes.filter((n) => (inDegree.get(n.id) || 0) === 0).map((n) => n.id);
  const ordered: DeploymentNode[] = [];
  const seen = new Set<string>();

  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    ordered.push(byId.get(id)!);
    for (const next of adj.get(id) || []) {
      inDegree.set(next, (inDegree.get(next) || 0) - 1);
      if ((inDegree.get(next) || 0) <= 0) queue.push(next);
    }
  }
  // Append any nodes not reached (cycle safety net) so nothing silently drops.
  for (const n of nodes) if (!seen.has(n.id)) ordered.push(n);
  return ordered;
}

export function persistLog(deploymentId: string, line: LogLine) {
  db.prepare(
    `INSERT INTO deployment_logs (deployment_id, resource_id, stream, message, timestamp) VALUES (?, ?, ?, ?, ?)`
  ).run(deploymentId, line.resourceId || null, line.stream, line.message, line.timestamp);
}

export async function runDeployment(deploymentId: string, io: SocketIOServer) {
  const room = `deployment:${deploymentId}`;
  const deployment = db.prepare(`SELECT * FROM deployments WHERE id = ?`).get(deploymentId) as any;
  const spec = db.prepare(`SELECT * FROM deployment_specs WHERE id = ?`).get(deployment.spec_id) as any;
  const specJson: DeploymentSpecJSON = { nodes: JSON.parse(spec.nodes), edges: JSON.parse(spec.edges) };
  const driver = getDriver(deployment.driver);

  const emitLog = (line: LogLine) => {
    persistLog(deploymentId, line);
    io.to(room).emit('log', line);
  };

  const setStatus = (status: string, error?: string) => {
    db.prepare(`UPDATE deployments SET status = ?, error_message = ? WHERE id = ?`).run(status, error || null, deploymentId);
    io.to(room).emit('status', { status, error });
  };

  try {
    setStatus('RUNNING');
    db.prepare(`UPDATE deployments SET started_at = datetime('now') WHERE id = ?`).run(deploymentId);

    const networkName = deployment.network_name || `hp-net-${deploymentId.slice(0, 8)}`;
    db.prepare(`UPDATE deployments SET network_name = ? WHERE id = ?`).run(networkName, deploymentId);

    emitLog({ stream: 'event', message: `Preparing network ${networkName}`, timestamp: new Date().toISOString() });
    await driver.ensureNetwork(networkName);

    const order = topoSort(specJson.nodes, specJson.edges as any);
    const nodeIdToHandle = new Map<string, ResourceHandle>();

    for (const node of order) {
      emitLog({ stream: 'event', message: `--- Deploying node "${node.label}" (${node.type}) ---`, timestamp: new Date().toISOString() });

      const handle = await driver.deployResource(node, {
        deploymentId,
        networkName,
        emitLog,
        resolveHostname: (nodeId) => nodeIdToHandle.get(nodeId)?.name,
      });
      nodeIdToHandle.set(node.id, handle);

      const resourceId = uuid();
      db.prepare(
        `INSERT INTO deployment_resources (id, deployment_id, node_id, resource_type, external_id, name, image, status, ports, env)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'RUNNING', ?, ?)`
      ).run(
        resourceId,
        deploymentId,
        node.id,
        'container',
        handle.externalId,
        handle.name,
        node.config.image,
        JSON.stringify(node.config.ports || []),
        JSON.stringify(node.config.env || {})
      );

      // Attach live log stream for this resource, forwarded into the same deployment room.
      driver.streamLogs(handle, (line) => emitLog({ ...line, resourceId }));
    }

    setStatus('DEPLOYED');
    db.prepare(`UPDATE deployments SET finished_at = datetime('now') WHERE id = ?`).run(deploymentId);
    emitLog({ stream: 'event', message: `Deployment complete. ${order.length} resource(s) running.`, timestamp: new Date().toISOString() });
  } catch (err: any) {
    emitLog({ stream: 'stderr', message: `Deployment failed: ${err.message}`, timestamp: new Date().toISOString() });
    setStatus('FAILED', err.message);
  }
}

export async function stopDeployment(deploymentId: string, io: SocketIOServer) {
  const room = `deployment:${deploymentId}`;
  const driver = getDriver();
  const resources = db.prepare(`SELECT * FROM deployment_resources WHERE deployment_id = ? AND status != 'REMOVED'`).all(deploymentId) as any[];

  db.prepare(`UPDATE deployments SET status = 'STOPPING' WHERE id = ?`).run(deploymentId);
  io.to(room).emit('status', { status: 'STOPPING' });

  for (const r of resources) {
    io.to(room).emit('log', { stream: 'event', message: `Stopping ${r.name}...`, timestamp: new Date().toISOString() });
    await driver.stopResource({ externalId: r.external_id, name: r.name, nodeId: r.node_id });
    db.prepare(`UPDATE deployment_resources SET status = 'STOPPED' WHERE id = ?`).run(r.id);
  }

  db.prepare(`UPDATE deployments SET status = 'STOPPED' WHERE id = ?`).run(deploymentId);
  io.to(room).emit('status', { status: 'STOPPED' });
}

export async function removeDeployment(deploymentId: string, io: SocketIOServer) {
  const room = `deployment:${deploymentId}`;
  const driver = getDriver();
  const deployment = db.prepare(`SELECT * FROM deployments WHERE id = ?`).get(deploymentId) as any;
  const resources = db.prepare(`SELECT * FROM deployment_resources WHERE deployment_id = ? AND status != 'REMOVED'`).all(deploymentId) as any[];

  for (const r of resources) {
    io.to(room).emit('log', { stream: 'event', message: `Removing ${r.name}...`, timestamp: new Date().toISOString() });
    await driver.stopResource({ externalId: r.external_id, name: r.name, nodeId: r.node_id }).catch(() => {});
    await driver.removeResource({ externalId: r.external_id, name: r.name, nodeId: r.node_id });
    db.prepare(`UPDATE deployment_resources SET status = 'REMOVED' WHERE id = ?`).run(r.id);
  }

  if (deployment?.network_name) {
    await driver.teardownNetwork(deployment.network_name).catch(() => {});
  }

  db.prepare(`UPDATE deployments SET status = 'REMOVED' WHERE id = ?`).run(deploymentId);
  io.to(room).emit('status', { status: 'REMOVED' });
  io.to(room).emit('log', { stream: 'event', message: 'All resources removed.', timestamp: new Date().toISOString() });
}
