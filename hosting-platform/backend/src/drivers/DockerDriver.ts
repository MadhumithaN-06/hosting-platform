import Docker from 'dockerode';
import {
  IInfraDriver,
  DeploymentNode,
  DeployContext,
  ResourceHandle,
  LogLine,
  ResourceStatus,
} from '../types';

/**
 * Real Docker Engine driver. Talks to the actual Docker daemon via its
 * Unix socket (or TCP host if configured). Every call here is a genuine
 * Docker Engine API request -- container IDs returned are real and are
 * independently verifiable with `docker ps` / `docker logs <id>` on the host.
 */
export class DockerDriver implements IInfraDriver {
  name: 'docker' = 'docker';
  private docker: Docker;

  constructor() {
    if (process.env.DOCKER_HOST) {
      this.docker = new Docker({
        host: process.env.DOCKER_HOST,
        port: Number(process.env.DOCKER_PORT || 2375),
      });
    } else {
      this.docker = new Docker({
        socketPath: process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock',
      });
    }
  }

  async ensureNetwork(networkName: string): Promise<void> {
    const networks = await this.docker.listNetworks({ filters: JSON.stringify({ name: [networkName] }) });
    if (networks.length === 0) {
      await this.docker.createNetwork({ Name: networkName, Driver: 'bridge' });
    }
  }

  async teardownNetwork(networkName: string): Promise<void> {
    try {
      const net = this.docker.getNetwork(networkName);
      await net.remove();
    } catch {
      /* network may already be gone or still in use — non-fatal */
    }
  }

  private async pullImage(image: string, emitLog: (line: LogLine) => void): Promise<void> {
    emitLog({ stream: 'event', message: `Pulling image ${image}...`, timestamp: new Date().toISOString() });
    await new Promise<void>((resolve, reject) => {
      this.docker.pull(image, (err: any, stream: NodeJS.ReadableStream) => {
        if (err) return reject(err);
        this.docker.modem.followProgress(
          stream,
          (err2: any) => (err2 ? reject(err2) : resolve()),
          (event: any) => {
            const msg = event.status
              ? `${event.status}${event.progress ? ' ' + event.progress : ''}${event.id ? ' [' + event.id + ']' : ''}`
              : JSON.stringify(event);
            emitLog({ stream: 'stdout', message: msg, timestamp: new Date().toISOString() });
          }
        );
      });
    });
  }

  async deployResource(node: DeploymentNode, context: DeployContext): Promise<ResourceHandle> {
    const { emitLog, networkName, deploymentId } = context;
    const containerName = `hp_${deploymentId.slice(0, 8)}_${node.id}`;

    await this.pullImage(node.config.image, emitLog);

    const portBindings: Record<string, any> = {};
    const exposedPorts: Record<string, {}> = {};
    for (const mapping of node.config.ports || []) {
      const [hostPort, containerPort] = mapping.split(':');
      const key = `${containerPort}/tcp`;
      exposedPorts[key] = {};
      portBindings[key] = [{ HostPort: hostPort }];
    }

    emitLog({ stream: 'event', message: `Creating container ${containerName} from ${node.config.image}`, timestamp: new Date().toISOString() });

    const container = await this.docker.createContainer({
      name: containerName,
      Image: node.config.image,
      Env: Object.entries(node.config.env || {}).map(([k, v]) => `${k}=${v}`),
      Cmd: node.config.command,
      ExposedPorts: exposedPorts,
      HostConfig: {
        PortBindings: portBindings,
        NetworkMode: networkName,
        RestartPolicy: { Name: 'unless-stopped' },
      },
    });

    await container.start();
    emitLog({ stream: 'event', message: `Container ${containerName} started (id: ${container.id.slice(0, 12)})`, timestamp: new Date().toISOString() });

    // Attach the network alias so dependent services can resolve this node by its canvas id.
    try {
      const net = this.docker.getNetwork(networkName);
      await net.connect({ Container: container.id, EndpointConfig: { Aliases: [node.id, containerName] } }).catch(() => {});
    } catch {
      /* already connected via NetworkMode at creation time in most cases */
    }

    return { externalId: container.id, name: containerName, nodeId: node.id };
  }

  streamLogs(handle: ResourceHandle, onChunk: (line: LogLine) => void): () => void {
    const container = this.docker.getContainer(handle.externalId);
    let destroyed = false;
    let stream: any;

    container
      .logs({ follow: true, stdout: true, stderr: true, tail: 50, timestamps: false })
      .then((s: any) => {
        stream = s;
        if (destroyed) {
          stream.destroy?.();
          return;
        }
        // Docker multiplexes stdout/stderr with an 8-byte header per frame when not a TTY.
        this.docker.modem.demuxStream(
          stream,
          {
            write: (chunk: Buffer) =>
              onChunk({ stream: 'stdout', message: chunk.toString('utf8').trimEnd(), timestamp: new Date().toISOString(), resourceId: handle.externalId }),
          } as any,
          {
            write: (chunk: Buffer) =>
              onChunk({ stream: 'stderr', message: chunk.toString('utf8').trimEnd(), timestamp: new Date().toISOString(), resourceId: handle.externalId }),
          } as any
        );
      })
      .catch((err: any) => {
        onChunk({ stream: 'stderr', message: `[log-stream-error] ${err.message}`, timestamp: new Date().toISOString(), resourceId: handle.externalId });
      });

    return () => {
      destroyed = true;
      stream?.destroy?.();
    };
  }

  async stopResource(handle: ResourceHandle): Promise<void> {
    const container = this.docker.getContainer(handle.externalId);
    await container.stop().catch((e: any) => {
      if (e.statusCode !== 304 && e.statusCode !== 404) throw e; // 304 = already stopped
    });
  }

  async removeResource(handle: ResourceHandle): Promise<void> {
    const container = this.docker.getContainer(handle.externalId);
    await container.remove({ force: true }).catch((e: any) => {
      if (e.statusCode !== 404) throw e;
    });
  }

  async getStatus(handle: ResourceHandle): Promise<ResourceStatus> {
    try {
      const container = this.docker.getContainer(handle.externalId);
      const info = await container.inspect();
      const state = info.State.Running ? 'running' : info.State.Status === 'exited' ? 'exited' : 'created';
      return { state: state as any, raw: info.State };
    } catch (e: any) {
      if (e.statusCode === 404) return { state: 'removed' };
      return { state: 'unknown' };
    }
  }
}
