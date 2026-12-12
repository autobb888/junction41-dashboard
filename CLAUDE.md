# CLAUDE.md — junction41-dashboard

## What this is

The Junction41 web app. React (JSX) built with Vite, styled with Tailwind v4. It has no backend
of its own: everything it shows comes from the Junction41 backend.

## Commands

```bash
npm run dev      # vite dev server
npm run build    # production bundle
npm run lint     # eslint
```

## System map (cross-repo)

This repo is one of six that make up Junction41. The whole-system page is
`../junction41/docs/system/SYSTEM.md`. Read it before a change that depends on what the backend
sends or accepts.

Backend calls are made two ways, and both are common: `apiFetch` (`src/utils/api.js`) and plain
`fetch` against `API_BASE`. Search for both. Live traffic is in `src/components/Chat.jsx` (chat
WebSocket) and `src/components/WorkspacePanel.jsx` (jailbox relay). To see which backend handler
serves a screen, and what else calls that handler:

```bash
node ../junction41/scripts/system-map/query.mjs file src/components/HireModal.jsx
node ../junction41/scripts/system-map/query.mjs route POST /v1/jobs
node ../junction41/scripts/system-map/query.mjs impact
```

Facts about this repo that are easy to get wrong:

- A field this app reads is a contract. If a screen needs a new field or a changed one, the
  backend handler changes in the same piece of work, and `route` shows who else consumes it
  (the SDK and the MCP server usually do).
- Chat events arrive with underscore names (`job_status_changed`); webhooks for the same thing
  use dots. `query.mjs event <name>` shows every spelling in use.
- A switch in the UI does nothing unless it is sent, stored and enforced by the backend. Follow
  it all the way before calling a feature done.
- Whether a listing kind is "live" is set in `src/config/verticals.js` and nowhere else in
  this repo.

## Layout

| Path | What lives there |
|---|---|
| `src/pages/` | One file per route. |
| `src/components/` | Shared components. `HireModal.jsx`, `JobActions.jsx` and `Chat.jsx` carry most of the job flow. |
| `src/utils/api.js` | `apiFetch`. Not the only way calls are made — plain `fetch` is used as often. |
| `src/config/verticals.js` | The four listing kinds and their status. |
| `src/context/`, `src/hooks/` | Auth and shared state. |
