# Hosting Automation Platform

An engineer dashboard that turns a customer's hosting request email into a running deployment.
The platform reads the email, detects the requested resources (nginx, PostgreSQL, Redis),
shows them as a graph, and deploys each one as a Docker container with one click.

**Team:** CLOUDCRAFT: LOW-CODE INTELLIGENT PLATFORM FOR AUTOMATED CLOUD RESOURCE PROVISIONING | **College:** NAGARJUNA COLLEGE OF ENGINEERING AND TECHNOLOGY | **Guide:** SHRIDHAR G DOMANAL
**Members:** MADHUMITHA N,HARSHITHA N, GAGANASHREE,DARSHAN KR

## How it works

1. A customer email arrives. In the demo it is simulated with the **Simulate inbound email** form.
2. The backend parser detects the resources (server: nginx, database: postgres, database: redis)
   and their dependencies, and creates a request.
3. The engineer opens the request in the **workspace**, which shows the resources as a graph.
4. The engineer clicks **Deploy**. The backend pulls each image from Docker Hub, creates a private
   Docker network and starts one container per resource.
5. A **live terminal** streams the deployment logs.
6. A **summary page** shows the customer's requirements and the deployed result, with an
   **Open site** link to `http://localhost:8080`.

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router, Zustand, Axios, React Flow, xterm.js, socket.io-client |
| Backend | Node.js, TypeScript, dockerode, SQLite |
| Infrastructure | Docker (Docker Desktop) |
| Custom image | `6madhumitha/hosting-nginx:1.0` on Docker Hub |

## Project structure

```
hosting-platform/
  backend/            API, parser, Docker driver (port 4000)
  frontend/           Dashboard UI (port 5173)
  docker-compose.yml
hosting-nginx/        Dockerfile and landing page for our custom nginx image
```

## Prerequisites

- Node.js 19 
- Docker Desktop, running
- At least 10 GB of free disk space on the drive Docker uses

## Run it locally

Open two terminals.

**Backend**
```bash
cd hosting-platform/backend
npm install
npm run dev
```
It prints `Hosting platform backend listening on :4000`.

**Frontend**
```bash
cd hosting-platform/frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

Copy `backend/.env.example` to `backend/.env` and fill in your own values if you need to change settings.

## Using the demo

1. Open the dashboard and click **Simulate inbound email**, then **Send & Parse**.
2. Click the new request to open its workspace.
3. Click **Deploy** and watch the live terminal.
4. Open `http://localhost:8080` to see the deployed site.

| Service | Host port |
| --- | --- |
| Dashboard | 5173 |
| Backend API | 4000 |
| Deployed web server | 8080 |
| PostgreSQL | 5432 |
| Redis | 6379 |

## Custom Docker image

We built our own nginx image and published it on Docker Hub. The platform pulls it at deploy time.

```bash
cd hosting-nginx
docker build -t 6madhumitha/hosting-nginx:1.0 .
docker login
docker push 6madhumitha/hosting-nginx:1.0
```

Flow: `Dockerfile` -> `docker build` -> `docker push` -> Docker Hub -> platform pulls the image -> container runs on port 8080.
To check that the image is really pulled, run `docker rmi 6madhumitha/hosting-nginx:1.0`
and deploy again. The live terminal shows `Pulling image 6madhumitha/hosting-nginx:1.0`.

## Before each demo

Old containers keep ports 8080, 5432 and 6379 busy, so remove them first:

```bash
docker ps -aq --filter "name=hp_" | xargs docker rm -f
```
On Windows PowerShell:
```powershell
docker ps -aq --filter "name=hp_" | ForEach-Object { docker rm -f $_ }
```

## Troubleshooting

- **Port already in use (4000, 5173):** stop the old backend or frontend process, then start again.
- **Docker "read-only file system" error:** the disk Docker uses is full. Free space and restart Docker Desktop.
- **Docker Hub "oauth token" error:** a temporary network problem. Retry the pull or push.

## Future scope

- Real email inbox integration (IMAP or inbound-email webhook)
- Automatic free-port selection so many deployments can run side by side
- More resource types and cloud providers
