import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000';

export const api = axios.create({ baseURL: `${API_BASE}/api` });

export interface RequestItem {
  id: string;
  customer_email: string;
  title: string;
  status: string;
  parsed_summary: { nodes: any[]; edges: any[] } | null;
  created_at: string;
}

export interface CatalogItem {
  type: 'server' | 'service' | 'database';
  label: string;
  image: string;
  defaultPorts: string[];
}

export const RequestsAPI = {
  list: (status?: string) => api.get<RequestItem[]>('/requests', { params: { status } }).then((r) => r.data),
  get: (id: string) => api.get<RequestItem>(`/requests/${id}`).then((r) => r.data),
  getSpec: (id: string) => api.get(`/requests/${id}/spec`).then((r) => r.data),
  saveSpec: (id: string, nodes: any[], edges: any[]) => api.post(`/requests/${id}/spec`, { nodes, edges }).then((r) => r.data),
  deployments: (id: string) => api.get(`/requests/${id}/deployments`).then((r) => r.data),
};

export const DeploymentsAPI = {
  deploy: (requestId: string, specId?: string, driver?: string) =>
    api.post(`/requests/${requestId}/deploy`, { specId, driver }).then((r) => r.data),
  get: (id: string) => api.get(`/deployments/${id}`).then((r) => r.data),
  resources: (id: string) => api.get(`/deployments/${id}/resources`).then((r) => r.data),
  logs: (id: string) => api.get(`/deployments/${id}/logs`).then((r) => r.data),
  stop: (id: string) => api.post(`/deployments/${id}/stop`).then((r) => r.data),
  remove: (id: string) => api.post(`/deployments/${id}/remove`).then((r) => r.data),
};

export const CatalogAPI = {
  list: () => api.get<CatalogItem[]>('/catalog').then((r) => r.data),
};

export const EmailAPI = {
  simulate: (from: string, subject: string, body: string) =>
    api.post('/webhooks/inbound-email', { from, subject, body }).then((r) => r.data),
};
