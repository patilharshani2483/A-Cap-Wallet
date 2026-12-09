# AMERIGAM CAP Wallet

React + Vite frontend with an Express API and JSON-file storage. This project keeps the supplied AMERIGAM wallet UI and uses Razorpay Checkout for the Buy CAP flow.

## Requirements

- Node.js 18 or newer
- npm
- Razorpay TEST API keys for checkout testing

## Run locally

1. Extract this ZIP and open the `amerigam-cap-wallet` folder in VS Code.
2. Open a terminal in that folder and run:

   ```bash
   npm install
   ```

3. Copy `server/.env.example` to `server/.env`.
4. Set a long random `JWT_SECRET`, and add your Razorpay TEST `KEY_ID` and `KEY_SECRET` in `server/.env`.
5. Start the frontend and API together:

   ```bash
   npm run dev
   ```

6. Open <http://localhost:5173>. The API health check is <http://localhost:5000/api/health>.

The local JSON database is created at `server/data.json` on first run. If you already have a `server/data.json` from your previous project, copy it into this folder before starting the server. Do not overwrite or delete your only copy.

## Environment variables

See `server/.env.example`:

- `PORT`: Express API port (default 5000)
- `JWT_SECRET`: secret used to sign login tokens; use a unique long random value
- `CLIENT_ORIGIN`: comma-separated allowed frontend origins
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`: keep these on the server only
- `DATA_DIR`: optional directory for JSON database storage; useful for a mounted persistent disk

The frontend reads `VITE_API_URL`. Locally it defaults to `http://localhost:5000/api`.

## Razorpay testing

The Buy CAP page creates an order on the backend, opens Razorpay Checkout, verifies the Checkout signature on the backend, then checks the payment with Razorpay before crediting CAP. The legacy demo-purchase API route is disabled when `NODE_ENV=production`. Use TEST keys and test payment methods while developing. Never put `RAZORPAY_KEY_SECRET` in a `VITE_` variable or frontend code.

This code is a prototype, not approval to issue a regulated stored-value wallet. Do not accept real customer funds until Razorpay has approved the exact business model and required compliance checks are complete. Before a real-money launch, implement and test signed webhooks, reconciliation, support/refund handling, rate limits, audit logging, and concurrency-safe transactional storage. The JSON file store is not a production-grade ledger and is not safe for concurrent multi-instance financial transactions.

## Deploy frontend to Vercel

1. Push this project to GitHub.
2. Import the repository into Vercel.
3. Set Framework Preset to **Vite**, Root Directory to the repository root, Build Command to `npm run build`, and Output Directory to `dist`.
4. Add `VITE_API_URL` with your deployed backend URL ending in `/api`, for example `https://your-api.onrender.com/api`.
5. Deploy or redeploy after setting the environment variable.

`vercel.json` configures the Vite build output and SPA fallback. It does not host the Express API.

## Deploy frontend and Express API together on Vercel

1. Push this project to GitHub.
2. Import the repository into Vercel.
3. Add these Vercel environment variables:
   - `JWT_SECRET`: a unique long random value
   - `NODE_ENV=production`
   - `CLIENT_ORIGIN=https://your-project.vercel.app`
   - `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` for TEST checkout
4. Keep `VITE_API_URL` empty so the frontend uses the same deployment's `/api` routes.
5. Deploy the project.
6. Check `https://your-project.vercel.app/api/health`.

The included JSON-file store is only suitable for a live demo. Vercel serverless functions have ephemeral storage, so registrations and transactions can disappear on a cold start or deployment. For a real persistent wallet, replace `server/store.js` with PostgreSQL, Turso, MongoDB, or another external database before launch.

## Deploy API to Render

1. Create a Render **Web Service** from the same Git repository, using the repository root.
2. Build Command: `npm ci`
3. Start Command: `npm start`
4. Health Check Path: `/api/health`
5. Add environment variables: `NODE_ENV=production`, a unique `JWT_SECRET`, `CLIENT_ORIGIN` set to your exact Vercel origin, and Razorpay keys (TEST keys until approved for LIVE).
6. For JSON data to survive redeploys/restarts, attach a Render Persistent Disk and set `DATA_DIR=/var/data` (or the disk's actual mount path). Persistent disks require a paid Render service. Without a persistent disk, the filesystem may be ephemeral and account/transaction data can be lost.
7. Set Vercel's `VITE_API_URL` to the Render API URL plus `/api`.

## Important data notes

- `server/data.json` is intentionally not included in this ZIP because it may contain private account data. Copy your existing file separately and keep a backup.
- Never commit `.env`, API secrets, or customer data to GitHub.
- A single JSON file is suitable only for local testing or a controlled prototype. It is not a reliable production wallet ledger.
