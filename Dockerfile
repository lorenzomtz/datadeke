# syntax=docker/dockerfile:1

# Build stage: install the pinned toolchain, typecheck, and build the static SPA.
FROM node:22.22.2-bookworm-slim AS build

WORKDIR /app

RUN npm install --global pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.e2e.json vite.config.ts playwright.config.ts ./
COPY index.html design-system.html ./
COPY src ./src
COPY public ./public

ARG VITE_SITE_URL=http://localhost:5173
ARG VITE_DATA_BASE_URL=https://data.datadeke.com
ARG BUILD_SHA=unknown
ENV VITE_SITE_URL=${VITE_SITE_URL} VITE_DATA_BASE_URL=${VITE_DATA_BASE_URL}

RUN pnpm build
RUN node -e "require('fs').writeFileSync('/app/dist/release.json', JSON.stringify({ sha: process.argv[1] }) + '\n')" "${BUILD_SHA}"

# Runtime stage: unprivileged nginx serving the static build only.
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime

ENV PORT=8080

# Register the web manifest MIME type alongside the image's nginx mime.types.
RUN sed -i '/application\/json/a\    application/manifest+json webmanifest;' /etc/nginx/mime.types

COPY --chown=nginx:nginx docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build --chown=nginx:nginx /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz"

USER nginx
