# syntax=docker/dockerfile:1.7

# --- Build stage ---
FROM node:20-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

# Copy only the files needed for dependency resolution first, for better layer caching.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY tsconfig.base.json ./
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile --filter @govcloud-frontend/web...

COPY apps/web ./apps/web

RUN pnpm --filter @govcloud-frontend/web build

# --- Runtime stage ---
FROM nginx:1.27-alpine AS runtime

# Run as the built-in non-root nginx user.
COPY apps/web/nginx.conf /etc/nginx/nginx.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

# Tighten perms so nginx user can read assets but not modify them.
RUN chown -R nginx:nginx /usr/share/nginx/html \
  && chmod -R a-w /usr/share/nginx/html

USER nginx

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
