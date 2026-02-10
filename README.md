# MVP Lead Management API

Backend API for lead management. Deploy to Vercel.

## Environment Variables

- `MONGODB_URI` – MongoDB connection string
- `JWT_SECRET` – Secret for JWT signing
- `MANAGER_TOKEN` – Admin login token (manager role)
- `CALL_MANAGER_TOKEN` – Admin login token (call_manager role)
- `NODE_ENV` – Set to `production` in Vercel

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env with your values
npm start
```

Uses `vercel dev` for local serverless emulation.

## Deploy to Vercel

1. Connect the repository to Vercel
2. Set environment variables in the Vercel dashboard
3. Deploy

## API Endpoints

- `GET /api/health` – Health check (`{ "status": "ok" }`)
- `POST /api/leads` – Submit lead (public)
- `POST /api/admin/login` – Admin login
- `GET /api/admin/leads` – List new leads (auth)
- `POST /api/admin/leads` – Add lead (manager only)
- `POST /api/admin/leads/:id/done` – Mark done (auth)
- `POST /api/admin/leads/:id/not` – Archive (auth)
- `GET /api/admin/done-calls` – Archive list (auth)
- `GET /api/admin/archive/export` – Excel export (auth)
- `POST /api/admin/leads/:id/comment` – Update comment (auth)
- `GET /api/admin/analytics/priorities` – Analytics (manager only)
- `GET /api/admin/leads/poll` – Poll for new leads (auth)
