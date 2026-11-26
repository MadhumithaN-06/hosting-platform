import {
  IInfraDriver,
  DeploymentNode,
  DeployContext,
  ResourceHandle,
  LogLine,
  ResourceStatus,
} from '../types';

/**
 * Kubernetes / Minikube driver -- implements the exact same IInfraDriver
 * interface as DockerDriver, so the Orchestrator, REST API, DB schema, and
 * frontend require ZERO changes to use it. Swap by setting INFRA_DRIVER=kubernetes.
 *
 * This is scaffolded (not wired to a live cluster) to keep the base project
 * dependency-free. To make it live:
 *
 *   npm install @kubernetes/client-node
 *
 * Then implement each method against the Minikube context, e.g.:
 *   - deployResource() -> create a Deployment + Service manifest for the node,
 *     using node.config.image/ports/env, apply via AppsV1Api / CoreV1Api.
 *   - streamLogs() -> CoreV1Api.readNamespacedPodLog with follow=true (or
 *     the watch API for real-time streaming), piped into onChunk exactly
 *     like DockerDriver does with demuxStream.
 *   - stopResource() -> scale Deployment replicas to 0.
 *   - removeResource() -> delete Deployment + Service + PVC.
 *   - getStatus() -> read Pod phase from CoreV1Api.readNamespacedPodStatus.
 */
export class KubernetesDriver implements IInfraDriver {
  name: 'kubernetes' = 'kubernetes';

  async ensureNetwork(_networkName: string): Promise<void> {
    // K8s equivalent: ensure the target namespace exists.
    throw new Error('KubernetesDriver.ensureNetwork not implemented yet — see class docstring for wiring instructions.');
  }

  async deployResource(_node: DeploymentNode, _context: DeployContext): Promise<ResourceHandle> {
    throw new Error('KubernetesDriver.deployResource not implemented yet — build a Deployment+Service manifest from node.config and apply via @kubernetes/client-node.');
  }

  streamLogs(_handle: ResourceHandle, _onChunk: (line: LogLine) => void): () => void {
    throw new Error('KubernetesDriver.streamLogs not implemented yet — use CoreV1Api.readNamespacedPodLog({follow:true}).');
  }

  async stopResource(_handle: ResourceHandle): Promise<void> {
    throw new Error('KubernetesDriver.stopResource not implemented yet — scale replicas to 0.');
  }

  async removeResource(_handle: ResourceHandle): Promise<void> {
    throw new Error('KubernetesDriver.removeResource not implemented yet — delete Deployment/Service/PVC.');
  }

  async getStatus(_handle: ResourceHandle): Promise<ResourceStatus> {
    return { state: 'unknown' };
  }

  async teardownNetwork(_networkName: string): Promise<void> {
    throw new Error('KubernetesDriver.teardownNetwork not implemented yet — delete the namespace.');
  }
}
