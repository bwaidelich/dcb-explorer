# DCB Explorer

Look into any event store that offers the [DCB HTTP API](https://github.com/dcb-events/dcb-http-api), itself or through a gateway.

> **Early stage.** So far it lists events, shows their details and follows new ones. Queries, favorites and dashboards come next.

The explorer is a static web page without a backend. The browser talks to the event store directly, and only reads.

## Try it

Needs Node.js 22 or later.

```bash
git clone --recurse-submodules https://github.com/bwaidelich/dcb-explorer
cd dcb-explorer
npm ci
npm run setup-spec
npm run memory-server   # an event store with sample events
npm run dev             # in a second terminal
```

Open http://localhost:5173 and connect to `http://127.0.0.1:8080`.

## Connect to your own store

The server has to allow the page the explorer is opened from:

- **Gateways** such as the one for UmaDB: `--allow-origin http://localhost:5173`
- **[PHP server](https://github.com/bwaidelich/dcb-eventstore-http-server)** for MySQL, MariaDB, PostgreSQL and SQLite: `allowedOrigins: ['http://localhost:5173']`

If the server requires a token, the explorer keeps it for the browser tab only.

If the explorer itself is served via https, Chrome and Firefox ask for permission before it may reach a store on your own machine or network. Safari is expected to block such a store unless it has https, too.

## Development

| Command | |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Client and live updates, against the memory server of the specification |
| `npm run test:e2e` | The built page in a browser. Needs `npx playwright install chromium` once |
| `npm run build` | Static files in `dist`, which work below any path |
| `npm run generate-api` | Types from the specification in `spec`, after that submodule was updated |

- `src/api`: client of the DCB HTTP API
- `src/feed`: the list of events, live updates, event data
- `src/ui`: components and styles

Positions are opaque in the DCB HTTP API. The explorer never parses, orders or calculates with them.

## License

[MIT](LICENSE)
