# Tank War

A 2D multiplayer artillery tank game for the browser, from 1v1 to 5v5. Bots fill empty seats.

## Play with friends

1. Open the site, enter your name and press **Create a room**.
2. Press **Copy link** and send it. Friends who open the link join the room straight away.
3. Or tell friends the room code: they type it and press **Join room**.
4. The host picks the map and team size, then presses **Start battle**.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000. Players on the same network can use the second address it prints.

## Deploy to Vercel

1. In Vercel, choose **Add New > Project** and import this repository. Keep the default settings and deploy.
2. In the project, open **Storage**, create a **Redis** database and connect it to the project. It must add a `REDIS_URL` (or `KV_URL`) environment variable.
3. Redeploy so the game picks up the variable.

Vercel can run several copies of the room server. Redis lets those copies share rooms. Without it, two friends who land on different copies will not see each other.

`regions` in `vercel.json` sets where the room server runs. It is `sin1` (Singapore); pick the [region](https://vercel.com/docs/regions) closest to the players.

## Files

| File | Purpose |
|---|---|
| `public/index.html` | The whole game |
| `lib/relay.js` | Room server: passes player state between browsers |
| `api/ws.js` | Runs the room server on Vercel |
| `local-server.js` | Runs the game and room server on one computer |
