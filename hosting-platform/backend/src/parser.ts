import { DeploymentNode, DeploymentEdge, DeploymentSpecJSON } from './types';

/**
 * Rule-based extraction of hosting requirements from a free-text email body.
 * This is deliberately deterministic and dependency-free so it works without
 * any external API. A more advanced LLM-based fallback (Anthropic) can be
 * layered in for ambiguous emails -- see parseWithLLM() below.
 */

const IMAGE_KEYWORDS: Record<string, { image: string; type: 'server' | 'database' | 'service'; ports?: string[] }> = {
  nginx: { image: '6madhumitha/hosting-nginx:1.0', type: 'server', ports: ['8080:80'] },
  apache: { image: 'httpd:latest', type: 'server', ports: ['8081:80'] },
  'node.js': { image: 'node:20-alpine', type: 'service' },
  nodejs: { image: 'node:20-alpine', type: 'service' },
  node: { image: 'node:20-alpine', type: 'service' },
  python: { image: 'python:3.12-slim', type: 'service' },
  postgres: { image: 'postgres:16-alpine', type: 'database', ports: ['5432:5432'] },
  postgresql: { image: 'postgres:16-alpine', type: 'database', ports: ['5432:5432'] },
  mysql: { image: 'mysql:8', type: 'database', ports: ['3306:3306'] },
  mongodb: { image: 'mongo:7', type: 'database', ports: ['27017:27017'] },
  mongo: { image: 'mongo:7', type: 'database', ports: ['27017:27017'] },
  redis: { image: 'redis:7-alpine', type: 'database', ports: ['6379:6379'] },
  wordpress: { image: 'wordpress:latest', type: 'service', ports: ['8082:80'] },
};

export function parseRequirementsFromEmail(bodyText: string): DeploymentSpecJSON {
  const text = bodyText.toLowerCase();
  const nodes: DeploymentNode[] = [];
  const edges: DeploymentEdge[] = [];

  let counter = 1;
  let dbNode: DeploymentNode | undefined;
  let serverNode: DeploymentNode | undefined;

  for (const [keyword, def] of Object.entries(IMAGE_KEYWORDS)) {
    if (text.includes(keyword)) {
      const id = `n${counter++}`;
      const node: DeploymentNode = {
        id,
        type: def.type,
        label: keyword,
        config: {
          image: def.image,
          ports: def.ports,
          env: def.type === 'database' ? defaultEnvForImage(def.image) : {},
        },
        position: { x: 100 + nodes.length * 220, y: 120 },
      };
      nodes.push(node);
      if (def.type === 'database' && !dbNode) dbNode = node;
      if (def.type === 'server' && !serverNode) serverNode = node;
    }
  }

  // If nothing recognized, fall back to a generic nginx placeholder
  // so the engineer always has something to start editing on the canvas.
  if (nodes.length === 0) {
    nodes.push({
      id: 'n1',
      type: 'server',
      label: 'nginx (default suggestion)',
      config: { image: '6madhumitha/hosting-nginx:1.0', ports: ['8080:80'], env: {} },
      position: { x: 100, y: 120 },
    });
  }

  // Naive dependency wiring: service/server nodes depend on the database, if present.
  if (dbNode) {
    for (const n of nodes) {
      if (n.id !== dbNode.id && (n.type === 'service' || n.type === 'server')) {
        edges.push({ source: n.id, target: dbNode.id, relation: 'depends_on' });
        n.config.env = { ...n.config.env, DB_HOST: dbNode.id };
      }
    }
  }

  return { nodes, edges };
}

function defaultEnvForImage(image: string): Record<string, string> {
  if (image.startsWith('postgres')) return { POSTGRES_PASSWORD: 'changeme', POSTGRES_DB: 'appdb' };
  if (image.startsWith('mysql')) return { MYSQL_ROOT_PASSWORD: 'changeme', MYSQL_DATABASE: 'appdb' };
  if (image.startsWith('mongo')) return {};
  return {};
}

/**
 * Optional LLM-based fallback for unstructured / ambiguous requirement emails.
 * Wired to the Anthropic API. Only used if ANTHROPIC_API_KEY is set and the
 * rule-based parser found nothing meaningful.
 */
export async function parseWithLLM(bodyText: string): Promise<DeploymentSpecJSON | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const systemPrompt = `Extract hosting requirements from the customer email into strict JSON matching this TypeScript type:
{ nodes: { id: string; type: "server"|"database"|"service"; label: string; config: { image: string; ports?: string[]; env?: Record<string,string> } }[]; edges: { source: string; target: string; relation: "depends_on"|"connects_to" }[] }
Respond with ONLY the JSON object, no prose, no markdown fences.`;

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: 'user', content: bodyText }],
    }),
  });

  if (!resp.ok) return null;
  const data: any = await resp.json();
  const text = data.content?.find((c: any) => c.type === 'text')?.text;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
