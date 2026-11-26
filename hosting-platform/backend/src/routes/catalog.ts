import { Router } from 'express';

const CATALOG = [
  { type: 'server', label: 'Nginx', image: '6madhumitha/hosting-nginx:1.0', defaultPorts: ['8080:80'] },
  { type: 'server', label: 'Apache', image: 'httpd:latest', defaultPorts: ['8081:80'] },
  { type: 'service', label: 'Node.js', image: 'node:20-alpine', defaultPorts: ['3000:3000'] },
  { type: 'service', label: 'Python', image: 'python:3.12-slim', defaultPorts: ['8000:8000'] },
  { type: 'service', label: 'WordPress', image: 'wordpress:latest', defaultPorts: ['8082:80'] },
  { type: 'database', label: 'PostgreSQL', image: 'postgres:16-alpine', defaultPorts: ['5432:5432'] },
  { type: 'database', label: 'MySQL', image: 'mysql:8', defaultPorts: ['3306:3306'] },
  { type: 'database', label: 'MongoDB', image: 'mongo:7', defaultPorts: ['27017:27017'] },
  { type: 'database', label: 'Redis', image: 'redis:7-alpine', defaultPorts: ['6379:6379'] },
];

export function catalogRouter() {
  const router = Router();
  router.get('/', (_req, res) => res.json(CATALOG));
  return router;
}
