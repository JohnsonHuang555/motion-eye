# Motion Eye — multi-stage image.
#   dev   : hot-reload development server (source bind-mounted, node_modules in a named volume)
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
ENV NODE_ENV=development \
    HOME=/tmp
EXPOSE 3000
# Source is bind-mounted at /app and node_modules lives in a named volume (see compose.yaml).
# Installing on start keeps the volume in sync with pnpm-lock.yaml (fast no-op when unchanged).
CMD ["sh", "-c", "pnpm install --frozen-lockfile && pnpm dev --hostname 0.0.0.0 --port 3000"]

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
