import { IInfraDriver } from '../types';
import { DockerDriver } from './DockerDriver';
import { KubernetesDriver } from './KubernetesDriver';

let dockerInstance: DockerDriver | null = null;
let k8sInstance: KubernetesDriver | null = null;

/**
 * Resolves the active infrastructure driver by name. This is the single
 * seam that lets the platform run on Docker today and Kubernetes tomorrow
 * (or both simultaneously, per-deployment) without touching the orchestrator,
 * routes, DB schema, or frontend.
 */
export function getDriver(name?: string): IInfraDriver {
  const driverName = name || process.env.INFRA_DRIVER || 'docker';
  if (driverName === 'kubernetes') {
    if (!k8sInstance) k8sInstance = new KubernetesDriver();
    return k8sInstance;
  }
  if (!dockerInstance) dockerInstance = new DockerDriver();
  return dockerInstance;
}
