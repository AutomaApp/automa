<img src="src/assets/images/icon-128.png" width="64"/>

# HERMES Browser Agent

**Based on Automa (AGPL-3.0)**

HERMES Browser Agent is a browser automation extension built on top of the [Automa](https://github.com/AutomaApp/automa) workflow engine and visual editor. Customizations are isolated in `src/hermes/` through the six `@hermes` extension hooks (`@hermes`, `@hermes/blocks`, `@hermes/blocks/backgroundHandler`, `@hermes/blocks/contentHandler`, `@hermes/blocks/editComponents`, and `@hermes/parameters`).

## Project setup

This repository uses `pnpm` (`pnpm@9.15.9`).

For local development, webpack automatically falls back to `src/utils/getPassKey.example.js` when `src/utils/getPassKey.js` is not present. Before creating a release build (`build:prod*`, which sets `HERMES_STRICT_PASSKEY=1`), create a local `src/utils/getPassKey.js` file (ignored by git):

```js
export default function () {
  return 'your-local-passkey';
}
```

```bash
# Install dependencies (frozen lockfile)
pnpm install --frozen-lockfile

# Compile and hot-reload for Chrome development
pnpm run dev

# Compile and minify for Chrome
pnpm run build

# Create a zip archive from the build folder
pnpm run build:zip

# Compile and hot-reload for Firefox development
pnpm run dev:firefox

# Compile and minify for Firefox
pnpm run build:firefox

# Lint source files
pnpm run lint
```

### Icon Preview
v-remixicon/icons: https://preview-v-remixicon.vercel.app/

### Install Locally

#### Chrome
1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**, browse to the `build/` directory, and select it.

#### Firefox
1. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Browse to the `build/` directory and select `manifest.json`.

## Upstream Credits & Contributors

HERMES Browser Agent is **Based on Automa (AGPL-3.0)** ([AutomaApp/automa](https://github.com/AutomaApp/automa)). Thanks to the Automa maintainers and everyone who contributed to the upstream project.

<a href="https://github.com/AutomaApp/automa/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=AutomaApp/automa" />
</a>

## License

Source code outside the top-level `business/` directory (including `src/hermes/`) is licensed under the GNU Affero General Public License v3.0 (GNU AGPL v3.0).

See [LICENSE.txt](./LICENSE.txt) and [NOTICE](./NOTICE) for full details.
