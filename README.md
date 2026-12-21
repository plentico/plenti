<div align="center"><img src="https://plenti.co/media/perry.png" width="200" /></div>
<h1 align="center">
  Plenti
</h1>
<div align="center">Build-Time Render Engine (aka Static Site Generator) written in pure Go</div>
<div align="center">Ships with a fully integrated Git-CMS that you can host for free/cheap right with your static site</div>
<div align="center">Website: <a href="https://plenti.co">https://plenti.co</a></div>
<br />

### Requirements:exclamation:
You don't need NodeJS, Go, or any dependency other than Plenti itself.

### Installation :floppy_disk:

Homebrew:
1. Add the tap: `brew tap plentico/homebrew-plenti`
2. Install: `brew install plenti`

Snap:
1. Install: `snap install plenti`

Scoop (Windows):
1. Add the bucket: `scoop bucket add plenti https://github.com/plentico/scoop-plenti`
2. Install: `scoop install plenti`

Manual:
1. Download the latest [release](https://github.com/plentico/plenti/releases)
2. Move it somewhere in your `PATH` (most likely `/usr/local/bin`)

### Getting Started :rocket:
1. Create a new site: `plenti new site my-new-site`
2. Move into the folder you created: `cd my-new-site`
3. Start up the development server: `plenti serve`
4. Navigate to the site in your browser: [localhost:3000](http://localhost:3000)


### Learning the Basics 🎓
1. Documentation: https://plenti.co/docs
2. Videos: [YouTube playlist](https://www.youtube.com/watch?v=Gr3KTOnsWEM&list=PLbWvcwWtuDm0tIrvD_xHvUXHBftbHDy5T)

### Building with Pico and Pattr :hammer_and_wrench:

Plenti renders templates with [Pico](https://github.com/plentico/pico), a Go-based template engine, and uses [Pattr](https://github.com/plentico/pattr) to make the rendered pages reactive in the browser. Plenti server-renders every page at build time and includes the data needed for Pattr to hydrate it—no Node.js build step is required.

A new site has this basic structure:

```text
my-new-site/
├── content/               # JSON content nodes
│   ├── _index.json        # Homepage
│   └── pages/
│       ├── _defaults.json # Starting values for new CMS entries
│       └── _fieldtypes.json # CMS field definitions
├── layouts/
│   ├── content/           # One template per content type
│   │   └── _index.pico
│   └── global/
│       ├── html.pico      # Base layout (configurable)
│       └── head.pico
├── media/                 # Media managed by the CMS
├── static/                # Files copied directly to the build
└── plenti.json            # Site configuration
```

Files and folders in `content/` whose names start with `_` configure the CMS and are not rendered as content nodes, except for the special `_index.json` content file described below.

The editing tray's preferences include a **Preview** mode: **Autofocus** scrolls to a component when you open it or focus one of its fields (the default), **Autofocus & highlight** also outlines it briefly, and **Manual scroll** leaves the page position unchanged.

#### CMS schemas and new-item defaults

Field types define the field controls used by the CMS editing tray. For a collection, place `_fieldtypes.json` in its content folder:

```text
content/pages/_fieldtypes.json
```

For a single type, use a field-types file alongside the content file. For example, `content/index.json` uses `content/index._fieldtypes.json`, and `content/_index.json` uses `content/_index.fieldtypes.json`. Single types do not use defaults because they are one-off pages rather than templates for new content.

Collections can also provide `_defaults.json` containing the initial field values for new items:

```text
content/pages/_defaults.json
```

When you add an item, the CMS uses this file whenever it exists, including when it contains an empty `{}` object. If the file is missing, the CMS displays **Missing _defaults.json** and offers **Use existing content as starting point**. Choosing that option copies an existing item of the same type into the new draft without modifying the original. If no existing item is available, the dialog explains that there is no content to copy. Drafts are not committed until you save them.

#### Field types

Fields are inferred from their JSON value when possible (`text`, `number`, `boolean`, `media`, `object`, or a scalar `list`). Declare a field type to select an editor explicitly. Each definition has a `type` and an optional `options` **object**. The complete supported field types are `text`, `number`, `boolean`, `date`, `time`, `rich_text`, `select`, `checkbox`, `radio`, `reference`, `references`, `id`, `media`, `component`, and `list_text`.

```json
{
  "title": {
    "type": "text",
    "options": { "disabled": true, "hidden": false }
  },
  "status": {
    "type": "select",
    "options": {
      "choices": ["draft", "published", "archived"],
      "default": "draft"
    }
  },
  "tags": {
    "type": "checkbox",
    "options": { "choices": ["newsletter", "events", "offers"] }
  },
  "hero_image": {
    "type": "media",
    "options": { "width": 1200, "height": 630, "crop": true, "convert": "webp", "quality": 0.82 }
  },
  "related_posts": {
    "type": "references",
    "options": { "types": ["blog"], "search": ["title", "slug"], "result": "path" }
  },
  "body": {
    "type": "rich_text",
    "options": { "toolbar": ["bold", "italic", "link", "heading2", "bullets"] }
  },
  "publish_date": {
    "type": "date",
    "options": { "default": "today" }
  }
}
```

**Common options:** `label` overrides the displayed field label. `disabled` prevents editing, `hidden` removes the field from the form (its value is retained), and `required` marks the input as required. These options work with text, numeric, date/time, choice, media, and reference controls. Defaults are added only when creating a draft and the `_defaults.json` value does not already define that field.

**Groups and arrays:** JSON objects and structured arrays are collapsible and collapsed by default. Set `"options": { "expand": true }` to start either field expanded. An object can also be declared explicitly with `"type": "group"`, for example `{ "type": "group", "options": { "expand": true, "label": "SEO Settings" } }`. Individual array item cards also start collapsed.

**Choice options:** `select` stores a single string; `radio` also stores a single string; `checkbox` stores an array of strings. Use `choices` for the available values and optionally `default` for new drafts.

**Rich text:** `rich_text` stores HTML. Set `toolbar` to an array containing `bold`, `italic`, `underline`, `strikethrough`, `link`, `heading2`, `heading3`, `heading4`, `bullets` (unordered list), `numbers` (ordered list), or `clear` (clear formatting), or use `"all"` for every command. The link button opens a URL dialog with an unlink action. An empty array hides the toolbar. `textarea` provides a plain multiline editor.

**Date and time:** use ISO-compatible `YYYY-MM-DD` defaults for dates and `HH:MM` for times. Dynamic defaults accept `today` or `now`, optionally followed by a day offset such as `today+7` or `today-1`.

**Media root:** The optional top-level `media` key in `plenti.json` sets both the source folder and public URL root for CMS-managed files. It defaults to `"media"`. For example, `"media": "assets"` reads and writes `assets/` and produces `/assets/...` URLs, leaving `/media` available for an ordinary page. The folder may be nested (for example, `"static/uploads"`), and the same setting controls local uploads, media previews, and the file watcher.

**Media:** `media` fields store the full path below the configured media root (`/media/...` by default). If the component template hardcodes part of the URL, mirror it with `options.pattern` and use `*` for the part to store. For example, `"/media/images/*.jpg"` stores only `mypic` from `/media/images/mypic.jpg`, while `"/media/*"` stores `images/mypic.jpg`. With `"media": "assets"`, use `"/assets/images/*.jpg"` and `"/assets/*"` instead. The same pattern reconstructs thumbnail URLs directly. Patterns must contain exactly one `*`, and selected/transformed files must match. `width` and `height` resize a selected image; with `crop: true`, resizing uses a centered cover crop. `convert` supports `png`, `jpeg`/`jpg`, and `webp`, and `quality` (0–1, default `0.82`) controls lossy output. Transformations are committed to the media library when the image is selected.

**References:** `reference` stores one result and `references` stores an array. `types` restricts content types; omit it to include all types. `search` lists dot-separated properties searched by the input, for example `"fields.title"` or `"path"`. `result` determines the stored value: `"path"` (the default), a dot-separated property such as `"fields.title"`, or `"*"` for the complete content node.

**Components:** `component` stores either one component object or an array of components. `allowed` lists directories under `content/_components/`. Selecting one copies its `_defaults.json`; its `_fieldtypes.json` controls the nested inputs. Components with a `fields` object are stored as `{ "name": "...", "fields": { ... } }`; the legacy flat `{ "_component": "...", ... }` structure is also supported.

For example, this page schema enables a repeatable component list:

```json
{
  "components": {
    "type": "component",
    "options": {
      "allowed": ["hero", "intro", "text_block", "cta"]
    }
  }
}
```

Its content can use the wrapped component structure:

```json
{
  "components": [
    { "name": "hero", "fields": { "headline": "Welcome" } },
    { "name": "cta", "fields": { "label": "Learn more" } }
  ]
}
```

For a single component, use a singular field name such as `"component"` with the same `type` and `allowed` options.

**Other types:** `id` is read-only and generated automatically for new drafts when no default is supplied. `list_text` provides reorderable text inputs with add/remove controls and stores an array of strings. `number` stores a number (or `null` when cleared), and `boolean` stores `true` or `false`. Nested object field types can be declared with dot-separated keys such as `"seo.title"`.

JSON objects become collapsible groups by default, including objects inside components. Use the `nested` field type to display an object's fields in a simple indented fieldset instead:

```json
{
  "seo": {
    "type": "nested",
    "options": { "label": "SEO settings" }
  },
  "seo.description": { "type": "textarea" }
}
```

#### Templates

Declare incoming values with `prop` in the frontmatter between `---` fences. Pico supports JavaScript expressions, conditionals, loops, components, and scoped styles:

```pico
---
prop content;
let title = content.fields.title;
---

<article>
  <h1>{title}</h1>

  {if content.fields.body}
    <div>{content.fields.body | html}</div>
  {/if}
</article>

<style>
  h1 {
    color: rebeccapurple;
  }
</style>
```

Use `{if ...}` / `{/if}` for conditions and `{for let item in items}` / `{/for}` for loops. Pattr hydrates these expressions so reactive values continue to update in the browser. See the [Pico](https://github.com/plentico/pico) and [Pattr](https://github.com/plentico/pattr) repositories for more template and directive examples.

### Default props

Plenti provides `content`, `allContent`, `env`, and `user` to every page's base layout. The optional 404 layout receives them too. Declare each prop you use, and explicitly forward props to imported or dynamically selected components. To avoid duplicating a site's entire collection into every page, the complete `allContent` collection is supplied only to content types whose **content layout** declares `prop allContent;` and to content types with pagination routes. Other pages receive an empty array. For pages using the complete collection, Plenti writes one shared `/core/allContent.json` resource that Pattr loads before hydration; server-side rendering still receives the collection synchronously.

#### `content`

`content` describes the JSON node being rendered:

```js
{
  type: "pages",
  path: "/about",
  filepath: "pages/about.json",
  filename: "about",
  fields: {
    title: "About us",
    body: "<p>Hello!</p>"
  }
}
```

The JSON fields are grouped under `content.fields`, while Plenti's routing metadata is available alongside them:

```pico
---
prop content;
---

<h1>{content.fields.title}</h1>
<p>Content type: {content.type}</p>
<p>Source file: content/{content.filepath}</p>
```

For paginated routes, `content.pager` contains the current one-based page number.

#### `allContent`

`allContent` is an array containing every content node in `content/`, using the same shape as `content`. It is useful for blogs, event listings, navigation, related content, and other aggregate pages. It always contains the complete source collection, including on paginated pages.

```pico
---
prop allContent;
let posts = allContent.filter(node => node.type === "posts");
---

{for let post in posts}
  <article>
    <h2><a href="{post.path}">{post.fields.title}</a></h2>
    <p>{post.fields.summary}</p>
  </article>
{/for}
```

You can combine normal JavaScript array operations with Pico expressions:

```pico
---
prop allContent;
let upcomingEvents = allContent
  .filter(node => node.type === "events")
  .sort((a, b) => a.fields.date.localeCompare(b.fields.date));
---

{for let event in upcomingEvents}
  <a href="{event.path}">{event.fields.title}</a>
{/for}
```

#### `env`

`env` contains sitewide build and configuration values:

- `env.local`: whether the development server is running.
- `env.baseurl`: the configured site base URL.
- `env.media`: the configured CMS media folder (without leading or trailing slashes).
- `env.fingerprint`: a unique value generated for the current build.
- `env.sitevars`: custom values from `sitevars` in `plenti.json`.
- `env.routes`: configured content-type route overrides.
- `env.cms`: CMS provider and endpoint configuration.

For example, with this `plenti.json`:

```json
{
  "sitevars": {
    "siteName": "My Plenti Site",
    "social": {
      "github": "https://github.com/plentico"
    }
  }
}
```

A template can use:

```pico
---
prop env;
---

<footer>
  <p>{env.sitevars.siteName}</p>
  <a href="{env.sitevars.social.github}">GitHub</a>
  {if env.local}
    <small>Development build</small>
  {/if}
</footer>
```

#### `user`

`user` contains browser authentication state for the integrated CMS. Static rendering starts with `user.loggedIn` set to `false`; after hydration, the CMS updates it from the browser's authentication state.

```pico
---
prop user;
---

{if user.loggedIn}
  <div plenti-cms></div>
{:else}
  <button onclick="{user.login()}">Login</button>
{/if}
```

### Components and content layouts

The base layout is configured with `base_layout` in `plenti.json` and defaults to `global/html.pico`. A typical base layout forwards the current node to the template matching its content type:

```pico
---
import Head from "./head.pico";
prop content;
prop allContent;
prop env;
prop user;
---

<!DOCTYPE html>
<html lang="en">
  <Head {env} {content} {user} />
  <body>
    {if user.loggedIn}
      <div plenti-cms></div>
    {/if}
    <main>
      <='../content/{content.type}.pico' {content} {allContent} />
    </main>
  </body>
</html>
```

Components use regular PascalCase tags. The dynamic `<=` syntax above selects `layouts/content/pages.pico` when `content.type` is `pages`. Remember that each receiving template must declare forwarded props in its own frontmatter.

### True index pages

Use `_index.json` to create the landing page for its containing folder. A top-level `content/_index.json` renders at `/`, while `content/events/_index.json` renders at `/events` and writes `public/events/index.html`. This is useful for aggregate pages that list other content. Unlike ordinary content nodes, true indexes retain the content-type folder in their path.

The underscore distinguishes this landing page from a regular `index.json` content node: `content/pages/index.json` renders at `/index`, not `/`. Other underscore-prefixed content files remain reserved for CMS configuration.

### Route overrides

By default, nested content types use their path below the type folder. For example, `content/posts/hello.json` has the path `/hello`. Add a route override in `plenti.json` to change this. Routes map **content type to route pattern**:

```json
{
  "routes": {
    "posts": "blog/:fields(title)"
  }
}
```

A post titled "Hello World" now has the path `blog/hello-world`. Route values are slugified before being inserted into `:fields(...)` tokens.

Use `:filename` to insert the content file's basename without its `.json` extension. For example, a `/:filename` route maps `about.json` to `/about`. The `_index` filename resolves to an empty segment, so `content/_index.json` maps to `/` and `content/pages/_index.json` also maps to `/` under that route pattern.

A route can also target one content file by its path relative to `content/`. The file-specific route takes precedence over the type route. This is useful when an aggregate and its detail collection share a name:

```json
{
  "routes": {
    "references.json": "/references/page/:paginate(content.fields.totalPages)",
    "references": "/references/:fields(slug)"
  }
}
```

Here `content/references.json` paginates, while files under `content/references/` use the detail route.

### Pagination

Add a `:paginate(variable)` token to a route override to render an aggregate content node across multiple pages. The variable is evaluated in that content type's Pico template and must be a positive integer.

For example, configure a `pages` node as a paginated blog index:

```json
{
  "routes": {
    "pages": "blog/:paginate(totalPages)"
  }
}
```

Then calculate `totalPages` and select the visible items in `layouts/content/pages.pico`:

```pico
---
prop content;
prop allContent;

let postsPerPage = 2;
let currentPage = content.pager;
let posts = allContent.filter(node => node.type === "posts");
let totalPages = Math.ceil(posts.length / postsPerPage);
let start = (currentPage - 1) * postsPerPage;
let visiblePosts = posts.slice(start, start + postsPerPage);
---

{for let post in visiblePosts}
  <article>
    <a href="{post.path}">{post.fields.title}</a>
  </article>
{/for}

<nav aria-label="Blog pages">
  {if currentPage > 1}
    <a href="{currentPage === 2 ? '/blog/' : '/blog/' + (currentPage - 1)}">
      Previous
    </a>
  {/if}

  <span>Page {currentPage} of {totalPages}</span>

  {if currentPage < totalPages}
    <a href="/blog/{currentPage + 1}">Next</a>
  {/if}
</nav>
```

Page one is rendered at `/blog/`, followed by `/blog/2/`, `/blog/3/`, and so on. Plenti does not create a duplicate `/blog/1/` page. `content.pager` is available only on paginated routes; `allContent` remains unpaginated so the calculation above always sees every post.

### Contributing :purple_heart:
Plenti is still new, but constantly improving. The API might change from time to time before we hit a stable `v1.0.x` release. If you find bugs or have any questions, please open a new [issue](https://github.com/plentico/plenti/issues) to let us know! If you want to help keep Plenti free from commercial interests, please consider [making a donation](https://github.com/sponsors/plentico) so we can spend more time making improvements :seedling:
