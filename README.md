# DCB Explorer

Look into any event store that offers the [DCB HTTP API](https://github.com/dcb-events/dcb-http-api), itself or through a gateway.

> **Early stage.** Events can be browsed and queried, and projections shown on a dashboard.

The explorer is a static web page without a backend. The browser talks to the event store directly, and only reads.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/dashboard-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/tour-dark.webp">
  <img src="docs/tour-light.webp" alt="A tour of the demo: a widget is written, shown as shares and moved, then the events of a course are filtered and one is opened">
</picture>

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

Or connect to nothing and choose **Open the demo**: made up events that live in the browser, with a dashboard. A new event appears every few seconds, and a reload starts over.

## Connect to your own store

The server has to allow the page the explorer is opened from:

- **Gateways** such as the one for UmaDB: `--allow-origin http://localhost:5173`
- **[PHP server](https://github.com/bwaidelich/dcb-eventstore-http-server)** for MySQL, MariaDB, PostgreSQL and SQLite: `allowedOrigins: ['http://localhost:5173']`

If the server requires a token, the explorer keeps it for the browser tab only.

If the explorer itself is served via https, Chrome and Firefox ask for permission before it may reach a store on your own machine or network. Safari is expected to block such a store unless it has https, too.

## Host it

`npm run build` writes the page to `dist`. Any web server can deliver these files, at the root of a domain or below a path such as `/dcb-explorer/`. The address has to end with a slash, and most servers redirect to it.

- **For everybody:** visitors enter the address of a store that their browser can reach, or open the demo. That store has to allow the origin of the page, such as `https://example.com`, without a path.
- **For your own store:** set its address in `config.json`, beside `index.html`. The explorer then connects without asking, and offers neither other stores nor the demo.

  ```json
  { "store": "https://events.example.com" }
  ```

  A path such as `"/api"` or `"../"` is relative to the page. If the explorer and the store share an origin, the store has to allow nothing. If the store requires a token, everybody is asked for it. `config.json` has no place for a token, because everybody who opens the page can read that file.

With SSH access to the server, this uploads the build and leaves a `config.json` there alone:

```bash
npm run build
rsync -a --delete --exclude config.json dist/ you@example.com:path/to/dcb-explorer/
```

`--delete` removes everything else in that directory, so give the explorer its own. Other pages of the same origin can read what the explorer keeps in the browser, so host it only next to pages you trust.

## In your own application

The explorer is also an HTML element, for example for the admin area of an application. It uses the login of that application and leaves its title, address and styles alone:

```html
<script type="module" src="/dcb-explorer/dcb-explorer.js"></script>
<dcb-explorer store="/admin/event-store"></dcb-explorer>
```

1. `npm run build:element` writes the files to `dist-element`. Deliver all of them together from your own application, here below `/dcb-explorer/`. A script that reads all events should not come from somebody else's server.
2. Offer the DCB HTTP API at a path that only the right people may open. For PHP, the [HTTP server](https://github.com/bwaidelich/dcb-eventstore-http-server#in-an-existing-application) does this in a route of your application, can keep events and fields back, and does not append unless you allow it.

**Your application decides who may see what**, see [Different users](#different-users). The explorer shows whatever it gets at `store`.

| Attribute | |
| --- | --- |
| `store` | The path or address of the DCB HTTP API |
| `view` | `dashboard` or `events` shows only this view, without the header. Without it there are both |
| `query` | What the events are filtered by at first, [as text](#queries): `#customer:4711`. It can be changed there, so it is no restriction |
| `user` | Any text that stands for the signed-in user and their role, such as `4711:support`. What the browser keeps belongs to it |
| `dashboard` | The path or address of a dashboard for everybody, a file from **Export** on the dashboard |
| `widgets` | `own`, the default, lets users add widgets, which only they see. With `view` they can only look at `dashboard` |
| `theme` | `light`, the default, `dark`, or `auto` for the setting of the system |

The events of one customer, on their page:

```html
<dcb-explorer store="/admin/event-store" view="events" query="#customer:4711"></dcb-explorer>
```

Colors and the font can be set in your styles:

```css
dcb-explorer {
  --dcb-accent: #7c3aed;
  --dcb-background: transparent;
  --dcb-font: Inter;
}
```

- **Login:** the browser sends the cookies of your application, as long as `store` is on the same origin. Answer with the status `401` when a session has ended, not with a redirect to a login on another origin. The explorer then says so.
- **Several stores or tenants:** give each its own path, and change `store`. The explorer then connects to the other one.
- **Content Security Policy:** `script-src`, `style-src`, `font-src` and `connect-src` need `'self'`, and nothing else.
- **New events:** a server that cannot stream is asked every 3 seconds, while the page is visible.
- **Widgets** that users add are kept in their browser.

### Different users

Set the attributes from the role of the user:

```html
<dcb-explorer store="/admin/event-store" view="dashboard" user="4711:support"
              dashboard="/admin/dashboard.json" widgets="view"></dcb-explorer>
```

- **Events** have to be kept back by the server. Widgets are computed in the browser from the events at `store`, so whoever sees a dashboard can also read those events. `view` and `widgets` only decide what is offered, and protect nothing. The [HTTP server for PHP](https://github.com/bwaidelich/dcb-eventstore-http-server#keeping-events-or-parts-of-them-back) can hide or redact them.
- **`user`** has to change when somebody else signs in, or when the same person may see something else. The explorer then connects again, and nobody finds the values, queries or widgets of others in the page. Use an id, no name. Without `user`, the values of widgets are computed again after every reload.
- **The dashboard for everybody:** put the widgets together in the explorer, press **Export**, and deliver the file from your application. Its widgets come first, and changing them means replacing the file.
- **Numbers** can differ between users, because a widget only knows the events that its user may see. If they should not, redact fields instead of hiding events.

<details>
<summary>React and Next.js</summary>

Put the files into `public/dcb-explorer`. For TypeScript, declare the element once:

```ts
// dcb-explorer.d.ts
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'dcb-explorer': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        store: string;
        view?: 'dashboard' | 'events';
        query?: string;
        user?: string;
        dashboard?: string;
        widgets?: 'view' | 'own';
        theme?: 'light' | 'dark' | 'auto';
      };
    }
  }
}
```

```tsx
import Script from 'next/script';

export default function EventStorePage() {
  return (
    <>
      <Script type="module" src="/dcb-explorer/dcb-explorer.js" />
      <dcb-explorer store="/api/admin/event-store" />
    </>
  );
}
```

If the API is reached through a route of Next.js, that route has to check the session and pass on the method, the body, the `Content-Type` and the status. Only `/`, `/head`, `/read` and `/events/…` are needed.

</details>

<details>
<summary>Vue</summary>

Vue has to know that this is not one of its components, in `vite.config.js`:

```js
vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === 'dcb-explorer' } } })
```

With Vuetify, add this option to the `vue()` that is there already. Then:

```vue
<script setup>
const url = '/dcb-explorer/dcb-explorer.js';
import(/* @vite-ignore */ url);
defineProps(['tenant']);
</script>

<template>
  <dcb-explorer :store="`/admin/${tenant}/event-store`" />
</template>
```

</details>

## Queries

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/events-dark.png">
  <img src="docs/events-light.png" alt="The events of the demo, newest first, with the details of a selected one">
</picture>

- Items are combined with OR. An event matches an item if it has one of its types and all of its tags.
- **+ Filter** builds a query with one item. **Advanced** takes several as text and suggests names while you type:

  ```
  CourseDefined | CourseArchived #course:c1
  or #student:s1
  ```

  `|` stands between types, `#` before a tag, `or` between items. Names with spaces or one of these characters are quoted: `#"room:B 12"`. This notation belongs to the explorer. For everything else, copy the query as JSON of the DCB HTTP API, or as PHP for [wwwision/dcb-eventstore](https://github.com/bwaidelich/dcb-eventstore).
- The DCB HTTP API has no list of types and tags. The explorer suggests those of the events it has read, and anything else can be typed. The import also takes a model of the [DCB Playground](https://dcb.events/playground/) (`.dcb.json`) for its event types and tags.
- The API cannot count either. **Count all** reads every matching event.
- Saved queries are kept in the browser, for each store address. **Import and export…** in their menu carries them elsewhere, and also takes a query as JSON.

## Dashboard

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <img src="docs/dashboard-light.png" alt="The dashboard of the demo: widgets with numbers, charts, a list and a table">
</picture>

A widget shows the value of a projection, written in the [DCB notation](https://dcb.events/notation/), version 11.0:

```
projection CourseCapacity (tag courseId: CourseId): integer = 0 {
  on CourseDefined => set event.data.capacity
}
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/widget-dark.png">
  <img src="docs/widget-light.png" alt="A new widget: the source of a projection, the displays that fit it, and a preview" width="720">
</picture>

- An `untagged projection` has one value for the whole store. A projection with a `tag` parameter has one for each tag, here for each course.
- With several projections in the source, the last one is shown. The others are there for a `derived projection` to read. Projections of a `group` work the same.
- A handler can depend on the event: `on MoneyTransferred { if event.data.to == accountId => increment event.data.amount }`.
- `sum(Seats(courseId, *))` and the other functions over an open tag need the events they read to be declared in the source, for example `event SeatsReserved { tag courseId: CourseId, tag studentId: StudentId, seats: integer }`.
- A property can lie within others at any depth: `event.data.contract.tenant.name`. This is an addition of the explorer, the notation itself allows one level, `event.data.contract.type`, and no names such as `__type`. If no event has a property, the widget says so, and where it found one of that name.
- **Show as** offers the displays that fit the type of the projection, for example a number, a trend, a table, shares or the raw JSON. The preview uses the first 1,000 events. A record that is declared with `record Course { … }` gets a column or line for each field.
- A line chart has at most 200 points, so a short peak in a long history can be missing. **Change per day**, the time axis and the age of values need a store that says when it recorded an event (`recordedAt`).
- Widgets can be moved by dragging their title, or with the button that appears on hover: drag it, or press the arrow keys. On touch devices **⋯** shows the buttons.
- The explorer reads every event of the types once and then follows the store. Opened again, it reads only what is new.
- How `CourseId` is written as a tag, such as `course:c1`, is learned from the first matching event. `@tagSchema` in the notation sets it.
- Event types with spaces or dots in their name cannot be written in the notation. The notation has no projections with JavaScript any more, and the explorer runs no foreign code.

## What the browser keeps

For each store address, and for each `user` of [your own application](#different-users):

- Saved queries and the projections of the dashboard
- Event types and the beginnings of tags such as `course:`
- The current values of the widgets, and some earlier ones for their history. **They can contain personal data**, because they hold the values of tags and whatever the projections take from events. For a store with a token, or with a `user`, they are kept for the browser tab only, and removed once the store refuses access or somebody else signs in. For a store on the origin of the page without either, they are not kept, because the explorer cannot tell who is signed in.

Events themselves are not kept. Forgetting a store removes the values of its widgets.

## Development

| Command | |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Client, live updates and dashboard, against the memory server of the specification |
| `npm run test:e2e` | The built page and element in a browser. Needs `npx playwright install chromium` once |
| `npm run build` | Static files in `dist`, which work below any path |
| `npm run build:element` | The element for other applications in `dist-element` |
| `npm run setup-spec` | Fetches the submodules: `spec`, the specification, and `playground`, whose code reads and evaluates the notation |
| `npm run screenshots` | Takes the pictures of this page again, from the demo |
| `npm run recording` | Records the tour at the top again. Needs ffmpeg with libwebp |
| `npm run generate-api` | Types from the specification in `spec`, after that submodule was updated |

- `src/api`: client of the DCB HTTP API
- `src/feed`: the list of events, live updates, event data
- `src/queries`: queries, saved ones, suggestions
- `src/demo`: the event store of the demo
- `src/ui`: components and styles

Positions are opaque in the DCB HTTP API. The explorer never parses, orders or calculates with them.

## License

[MIT](LICENSE)
