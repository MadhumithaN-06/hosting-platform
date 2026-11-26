# Hosting Automation Platform

A low-code/no-code platform that turns a customer's hosting-requirements
email into a real, running Docker deployment — through a drag-and-drop
engineer workspace with a live terminal.

**Pipeline:** customer email → parser auto-creates a request → engineer
opens it in a drag-and-drop canvas → clicks **Deploy** → backend runs real
`dockerode` calls against the Docker Engine → live logs stream into the UI
over WebSocket → engineer can **Stop** / **Remove** the containers.

The platform is built so Docker can be swapped for Kubernetes/Minikube later
by adding one new class (`KubernetesDriver`) — see `backend/src/drivers/`.

---

## 1. Prerequisites

- Node.js 18+
- **Docker Desktop / Docker Engine running locally** (this is what actually gets deployed to)
- npm

## 2. Run it (local dev, no Docker Compose needed for the app itself)

### Backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

The backend needs access to your local Docker socket
(`/var/run/docker.sock` on macOS/Linux — Docker Desktop exposes this
automatically; on Windows use Docker Desktop's WSL2 backend or set
`DOCKER_HOST`/`DOCKER_PORT` in `.env` to a TCP endpoint).

Runs on `http://localhost:4000`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:5173`.

Open it, click **"+ Simulate Inbound Email"**, submit a requirements email
(e.g. "I need nginx with a postgres database and redis caching"), and the
parser will auto-create a Request. Click the request card to open the
drag-and-drop workspace, adjust the canvas, and click **Deploy**. Watch the
terminal panel — those are genuine `docker pull` / `docker create` /
`docker start` logs. Verify independently at any time with:

```bash
docker ps
docker logs <container_id>
```

## 3. Run it fully containerized (optional)

```bash
docker compose up --build
```

This runs the platform's own backend/frontend in containers. The backend
container is given the host's `/var/run/docker.sock`, so it still issues
real Docker commands against your host's Docker Engine (sibling-container
pattern) — it does not run Docker-in-Docker.

## 4. Real email ingestion (optional)

By default, email ingestion happens via the **"Simulate Inbound Email"**
button, which hits `POST /api/webhooks/inbound-email` — the exact same
endpoint a provider webhook (SendGrid/Mailgun Inbound Parse) would call.

To connect a real inbox instead, fill in `IMAP_HOST`, `IMAP_USER`,
`IMAP_PASSWORD` in `backend/.env` — the backend will poll the inbox on an
interval (`IMAP_POLL_INTERVAL_MS`) and ingest unseen messages automatically.

## 5. Project layout

```
hosting-platform/
├── backend/                  # Express + TypeScript + Socket.IO + dockerode
│   └── src/
│       ├── index.ts          # entry point, wires routes + WS
│       ├── db.ts             # SQLite schema
│       ├── parser.ts         # email -> DeploymentSpec (rule-based + LLM fallback)
│       ├── orchestrator.ts   # topological deploy order, driver coordination
│       ├── types.ts          # IInfraDriver contract (the extensibility seam)
│       ├── drivers/
│       │   ├── driverFactory.ts
│       │   ├── DockerDriver.ts       # REAL docker engine calls (dockerode)
│       │   └── KubernetesDriver.ts   # stub implementing same interface
│       └── routes/
│           ├── requests.ts
│           ├── deployments.ts
│           ├── catalog.ts
│           └── email.ts
├── frontend/                 # React + TypeScript + React Flow + xterm.js
│   └── src/
│       ├── pages/Dashboard.tsx     # request list + simulate email
│       ├── pages/Workspace.tsx     # canvas + deploy + terminal + resources
│       ├── components/canvas/      # drag-and-drop editor
│       └── components/terminal/    # live log terminal (xterm.js + socket.io)
└── docker-compose.yml
```

## 6. Switching to Kubernetes later

1. `cd backend && npm install @kubernetes/client-node`
2. Implement the methods in `src/drivers/KubernetesDriver.ts` (each has a
   docstring describing exactly what K8s API call replaces it — e.g.
   `deployResource` becomes an `AppsV1Api` Deployment+Service apply against
   your Minikube context).
3. Set `INFRA_DRIVER=kubernetes` in `.env`, or pass `"driver": "kubernetes"`
   in the `POST /api/requests/:id/deploy` body to choose it per-deployment.

No changes are required to the orchestrator, REST API, database schema, or
frontend — they all operate on the driver-agnostic `IInfraDriver` interface
and the generic `deployment_resources` table.

## 7. Key API endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/webhooks/inbound-email` | Ingest an email (`{from, subject, body}`), auto-creates a Request |
| GET | `/api/requests` | List requests |
| GET | `/api/requests/:id/spec` | Get canvas graph (nodes/edges) |
| POST | `/api/requests/:id/spec` | Save canvas graph |
| POST | `/api/requests/:id/deploy` | Trigger real deployment |
| GET | `/api/deployments/:id/resources` | List deployed containers |
| POST | `/api/deployments/:id/stop` | Stop containers |
| POST | `/api/deployments/:id/remove` | Remove containers + network |
| WS | `deployment:<id>` room, events `log` / `status` | Live terminal stream |
