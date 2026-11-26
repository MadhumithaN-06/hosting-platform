export type NodeType = 'server' | 'database' | 'service';

export interface DeploymentNodeConfig {
  image: string;
  ports?: string[];       // ["8080:80"]
  env?: Record<string, string>;
  volume?: string;        // named volume for persistence
  command?: string[];
}

export interface DeploymentNode {
  id: string;             // canvas node id, e.g. "n1"
  type: NodeType;
  label: string;
  config: DeploymentNodeConfig;
  position?: { x: number; y: number };
}

export interface DeploymentEdge {
  source: string;
  target: string;
  relation: 'depends_on' | 'connects_to';
}

export interface DeploymentSpecJSON {
  nodes: DeploymentNode[];
  edges: DeploymentEdge[];
}

export interface ResourceHandle {
  externalId: string;     // real docker container id / k8s pod name
  name: string;
  nodeId: string;
}

export type LogStream = 'stdout' | 'stderr' | 'event';

export interface LogLine {
  stream: LogStream;
  message: string;
  timestamp: string;
  resourceId?: string;
}

export interface DeployContext {
  deploymentId: string;
  networkName: string;
  emitLog: (line: LogLine) => void;
  /** resolves a node id to the hostname/container name it was deployed as,
   *  so dependent services can reach it (e.g. DB_HOST=n2 -> actual container name) */
  resolveHostname: (nodeId: string) => string | undefined;
}

export interface ResourceStatus {
  state: 'running' | 'exited' | 'created' | 'removed' | 'unknown';
  raw?: any;
}

/** The core abstraction: Docker today, Kubernetes/Minikube tomorrow,
 *  without touching orchestrator, API, DB schema, or frontend. */
export interface IInfraDriver {
  name: 'docker' | 'kubernetes';
  ensureNetwork(networkName: string): Promise<void>;
  deployResource(node: DeploymentNode, context: DeployContext): Promise<ResourceHandle>;
  streamLogs(handle: ResourceHandle, onChunk: (line: LogLine) => void): () => void; // returns cancel fn
  stopResource(handle: ResourceHandle): Promise<void>;
  removeResource(handle: ResourceHandle): Promise<void>;
  getStatus(handle: ResourceHandle): Promise<ResourceStatus>;
  teardownNetwork(networkName: string): Promise<void>;
}
