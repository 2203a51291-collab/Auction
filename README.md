# IPL Auction Web App (Full Stack, Real-Time)

A multiplayer IPL-style auction application built from scratch with:

- Frontend: React (Vite) + Tailwind CSS + Zustand
- Backend: Node.js + Express + Socket.IO
- Storage: Supabase Postgres (via Supabase API)
- Auth: Supabase Auth (email/password and Google OAuth)

## Folder Structure

```text
Auction/
  backend/
    data/
      players.json
      players.sample.json
    scripts/
      excelToJson.js
      fetchPlayerImages.js
    src/
      auctionManager.js
      server.js
      utils.js
    .env.example
    package.json
  frontend/
    src/
      components/
        AuctionScreen.jsx
        LobbyScreen.jsx
        LoginScreen.jsx
        ResultsScreen.jsx
        TeamsPanel.jsx
        WaitingRoomScreen.jsx
      lib/
        socket.js
      store/
        useAuctionStore.js
      App.jsx
      index.css
      main.jsx
    .env.example
    index.html
    vite.config.js
    package.json
  README.md
```

## Features Implemented

- Supabase Auth login (email/password)
- Optional Google login via Supabase OAuth provider
- User profile extraction from Supabase session user
- User state persisted in localStorage + Zustand
- Create room / join room by Room ID
- Team name selection per user
- In-memory isolated rooms
- Host controls for purse, max players, role limits, shuffle
- Real-time bidding with Socket.IO
- Backend timer (10s), synchronized to all clients
- Bid validation:
  - insufficient purse
  - role limit exceeded
  - max players reached
- Auto-sell on timer end and next player progression
- Reconnection support (60 second window) by `userId`
- Room cleanup when all users are removed
- Results screen with bought players and remaining purse
- Optional sold sound effect in UI

## Socket.IO Events

Client -> Server:

- `createRoom`
- `joinRoom`
- `reconnectUser`
- `startAuction`
- `placeBid`

Server -> Client:

- `roomState`
- `timerUpdate`
- `playerSold`
- `nextPlayer`
- `auctionEnded`
- `userDisconnect`

## Supabase Setup

1. Create a Supabase project.
2. In Supabase SQL Editor, run [backend/supabase/schema.sql](backend/supabase/schema.sql).
3. Copy your project URL and keys.

Frontend env (frontend/.env):

```env
VITE_BACKEND_URL=http://localhost:4000
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Backend env (backend/.env):

```env
PORT=4000
FRONTEND_URL=http://localhost:5173
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

## Backend Setup

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

`backend/.env` example:

```env
PORT=4000
FRONTEND_URL=http://localhost:5173
```

## Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open: `http://localhost:5173`

## Dataset Pipeline (Excel -> JSON -> Images)

Place your Kaggle `.xlsx` file in `backend/data/` and run:

```bash
cd backend
npm run excel:to-json -- data/auction.xlsx data/players.json
npm run images:fetch -- data/players.json data/players.with-images.json
```

What scripts do:

- `excelToJson.js`
  - reads first sheet
  - maps flexible column names to required schema
  - writes cleaned player objects
- `fetchPlayerImages.js`
  - tries Wikipedia summary API first
  - fallback: Wikipedia search API -> summary API
  - fallback to default image URL if still missing

Final player shape:

```json
{
  "name": "Player Name",
  "role": "Batsman",
  "base_price": 10,
  "image": "https://..."
}
```

## Deployment

Frontend (Vercel):

- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Env vars:
  - `VITE_BACKEND_URL=https://your-render-backend.onrender.com`
  - `VITE_SUPABASE_URL=https://your-project-ref.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=...`

Backend (Render):

- Root directory: `backend`
- Build command: `npm install`
- Start command: `npm start`
- Env vars:
  - `PORT=4000`
  - `FRONTEND_URL=https://your-vercel-app.vercel.app`
  - `SUPABASE_URL=https://your-project-ref.supabase.co`
  - `SUPABASE_SERVICE_ROLE_KEY=...`

Render Web Service supports WebSockets, so Socket.IO works.

## Notes

- Active auctions are still kept in memory for real-time speed.
- Auction state and events are persisted to Supabase.
- Long-term cleanup removes old ended auctions automatically.

## One-Tunnel Friend Testing (No Deployment)

Use this when you want to test with friends using only one public URL.

1. Keep backend running on port 4000.
2. Keep frontend running on port 5173.
3. In `frontend/.env`, keep `VITE_BACKEND_URL=` empty.
4. Start one tunnel:

```bash
ngrok http 5173
```

5. Share the ngrok frontend URL with friends.
6. In Google OAuth Authorized JavaScript origins, add that ngrok origin.

Why this works:

- Frontend Socket.IO uses same-origin by default.
- Vite proxy forwards `/socket.io` traffic to `http://localhost:4000`.
- So only the frontend tunnel is required.
