# Motion Eye — multi-stage image.
#   dev   : hot-reload development server (source bind-mounted, node_modules in a named volume)
#   e2e   : Playwright runner on the same Node.js 24 base (browser + system libraries baked in)
#   build : production build (Next.js standalone output)
#   prod  : minimal runtime image, non-root
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_HOME=/corepack \
    npm_config_store_dir=/pnpm/store \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV PATH=$PNPM_HOME:$PATH
# corepack provides the pnpm version pinned in package.json ("packageManager").
RUN corepack enable \
 && mkdir -p "$PNPM_HOME/store" "$COREPACK_HOME" /app/node_modules /app/.next \
 && chown -R node:node "$PNPM_HOME" "$COREPACK_HOME" /app
WORKDIR /app
USER node
COPY --chown=node:node package.json ./
RUN corepack install \
 # The dev container may run as the host's uid (compose `user:`), not only as `node` (1000).
 # Named volumes are initialised from these directories, so make them writable for any uid
 # (sticky bit like /tmp). Corepack's cache must be readable/writable for that uid too.
 && chmod 1777 /app/node_modules /app/.next "$PNPM_HOME/store" \
 && chmod -R a+rwX "$COREPACK_HOME"

FROM base AS deps
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=motion-eye-pnpm,target=/pnpm/store,uid=1000,gid=1000 \
    pnpm install --frozen-lockfile

# —— Development ————————————————————————————————————————————————————————
FROM base AS dev
# NODE_ENV is deliberately NOT set: `next dev` sets development itself, and a global
# NODE_ENV=development would break `pnpm build` run inside this container.
ENV HOME=/tmp
EXPOSE 3000
# Source is bind-mounted at /app and node_modules lives in a named volume (see compose.yaml).
# Installing on start keeps the volume in sync with pnpm-lock.yaml (fast no-op when unchanged).
CMD ["sh", "-c", "pnpm install --frozen-lockfile && pnpm dev --hostname 0.0.0.0 --port 3000"]

# —— E2E (Playwright) ——————————————————————————————————————————————————
# Same Node.js/pnpm as everything else (the official Playwright image ships another Node.js
# without corepack). The browser version follows @playwright/test in package.json.
FROM base AS e2e
USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    HOME=/tmp \
    CI=1
RUN PW_VERSION="$(node -p "require('./package.json').devDependencies['@playwright/test']")" \
 && npm_config_store_dir=/tmp/root-store pnpm dlx "playwright@${PW_VERSION}" install --with-deps chromium \
 && chmod -R a+rX "$PLAYWRIGHT_BROWSERS_PATH" \
 && chmod -R a+rwX "$COREPACK_HOME" \
 && rm -rf /tmp/* /root/.cache /var/lib/apt/lists/*
USER node
CMD ["sh", "-c", "node --version && pnpm install --frozen-lockfile && pnpm test:e2e"]

# —— Production build ———————————————————————————————————————————————————
FROM deps AS build
COPY --chown=node:node . .
ENV NODE_ENV=production \
    NEXT_OUTPUT=standalone
RUN pnpm build

# —— Production runtime ————————————————————————————————————————————————
FROM node:${NODE_VERSION}-bookworm-slim AS prod
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
