# Tech Lab

Tech Lab is a full-stack application built to explore, experiment with, and integrate modern web technologies. It consists of an Angular frontend, a Node.js and Express backend, and a dedicated DataFlowHub microservice for asynchronous processing.

## 🚀 Architecture & Tech Stack

### Frontend (`/frontend`)
- **Framework:** Angular 17
- **Real-time:** Socket.io-client
- **Cloud & Auth:** Firebase, AWS SDK (S3, DynamoDB), AWS Cognito
- **State/Reactivity:** RxJS

### Backend (`/backend`)
- **Framework:** Node.js with Express & TypeScript
- **Database/Caching:** PostgreSQL, Redis (via ioredis)
- **Queues:** BullMQ
- **API:** GraphQL & REST
- **Real-time:** Socket.io
- **Cloud Integration:** AWS Lambda, S3, DynamoDB, Cognito (via Jose for JWT)
- **Notifications:** Web-push

### DataFlowHub (`/dataflow-hub`)
- **Purpose:** Background worker and processing service
- **Tech:** Node.js, Express, BullMQ, Redis, PostgreSQL

### Infrastructure
- **Containerization:** Docker & Docker Compose
- **Local Services:** Redis, PostgreSQL

---

## 🛠 Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- [Docker](https://www.docker.com/) and Docker Compose
- [Angular CLI](https://angular.io/cli) (`npm install -g @angular/cli`)

---

## ⚙️ Environment Setup

Before starting the application, you need to set up the environment variables for each service.

1. **Frontend:**
   Copy the example environment file and fill in your AWS/Firebase credentials:
   ```bash
   cp frontend/src/environments/env.example.ts frontend/src/environments/environment.ts
   ```

2. **Backend:**
   Copy the example `.env` file and configure your local/cloud secrets:
   ```bash
   cp backend/.env.example backend/.env
   ```

3. **DataFlowHub:**
   Ensure you configure the environment variables for the DataFlow service located in `dataflow-hub/.env`.

---

## 🚦 Running Locally

The easiest way to run the backend services (Backend, DataFlowHub, Redis, and PostgreSQL) is using Docker Compose.

### 1. Start Backend Services
From the root directory, run:
```bash
docker compose up --build
```
This will start:
- Backend API on `http://localhost:3000`
- DataFlowHub API on `http://localhost:3100`
- PostgreSQL on port `5432`
- Redis on port `6379`

### 2. Start the Frontend
In a new terminal window, navigate to the frontend directory and start the Angular development server:
```bash
cd frontend
npm install
npm start
```
The frontend will be available at `http://localhost:4200`.

---

## 📁 Project Structure

```
tech-lab/
├── backend/               # Primary Express backend API
├── dataflow-hub/          # Asynchronous processing service and workers
├── frontend/              # Angular 17 web application
├── docs/                  # Project documentation (testing, deploy, Inventory Hub)
├── docker-compose.yml     # Local orchestration for backend services
└── README.md
```

## 📝 Scripts & Commands

### Frontend
- `npm start` - Starts the development server.
- `npm run build` - Builds the app for production.

### Backend
- `npm run dev` - Starts the backend in development mode with auto-reload (ts-node-dev).
- `npm run build` - Compiles TypeScript to JavaScript.
- `npm start` - Runs the compiled production build.

### Tests
Run these in the repo root. All commands, and how to watch the tests in a browser: [docs/TESTING.md](docs/TESTING.md).
- `npm test` - Unit tests of everything, no Docker needed.
- `npm run test:integration` - Backend services with throwaway databases.
- `npm run test:ui` - Browser tests with a fake backend.
- `npm run test:watch` - The same browser tests, in a window you can follow.
- `npm run test:e2e` - Everything together, with your real login.

---

## 🛡 License

All rights reserved
