
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
FROM base AS build
COPY apps/backend/package*.json ./
RUN --mount=type=cache,id=worksphere-npm,target=/root/.npm,sharing=locked \
    npm ci \
    --prefer-offline \
    --maxsockets=3 \
    --fetch-retries=3 \
    --fetch-retry-mintimeout=10000 \
    --fetch-retry-maxtimeout=60000 \
    --fetch-timeout=300000 \
    --no-audit \
    --no-fund \
    --loglevel=verbose \
    --foreground-scripts
COPY apps/backend/ ./
RUN DATABASE_URL=postgresql://unused:unused@localhost:5432/unused npx prisma generate && npm run build
FROM build AS migrate
USER node
CMD ["./node_modules/.bin/prisma","migrate","deploy"]
FROM build AS prune
RUN npm prune --omit=dev
FROM base AS runtime
ENV NODE_ENV=production PORT=5000
COPY --from=prune --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build /app/package.json ./package.json
COPY docs/api/openapi.json /docs/api/openapi.json
USER node
EXPOSE 5000
CMD ["node","dist/server.js"]
