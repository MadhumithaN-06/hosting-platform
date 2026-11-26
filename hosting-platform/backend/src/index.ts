import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';

import './db'; // ensures schema is created on boot
import { requestsRouter } from './routes/requests';
import { deploymentsRouter } from './routes/deployments';
import { catalogRouter } from './routes/catalog';
import { emailRouter, startImapPolling } from './routes/email';

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: process.env.CORS_ORIGIN || 'http://localhost:5173' },
});

// Clients join a room per deployment to receive only that deployment's live logs.
io.on('connection', (socket) => {
  socket.on('subscribe', (deploymentId: string) => {
    socket.join(`deployment:${deploymentId}`);
  });
  socket.on('unsubscribe', (deploymentId: string) => {
    socket.leave(`deployment:${deploymentId}`);
  });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, driver: process.env.INFRA_DRIVER || 'docker' }));
app.use('/api/requests', requestsRouter());
app.use('/api', deploymentsRouter(io));
app.use('/api/catalog', catalogRouter());
app.use('/api', emailRouter(io));

const PORT = Number(process.env.PORT || 4000);
server.listen(PORT, () => {
  console.log(`Hosting platform backend listening on :${PORT}`);
  console.log(`Active infra driver: ${process.env.INFRA_DRIVER || 'docker'}`);
  startImapPolling(io);
});
