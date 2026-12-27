# syntax=docker/dockerfile:1
# Restricted account-only foundation (not a clinical deployment).
# Build context is deliberately allow-listed by this Dockerfile's ignore file.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
COPY frontend/index.html frontend/index.html
COPY frontend/tsconfig.json frontend/tsconfig.json
COPY frontend/vite.config.ts frontend/vite.config.ts
COPY frontend/src frontend/src
COPY frontend/public frontend/public
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PRODUCTION_PROFILE=restricted_account \
    BIND_HOST=127.0.0.1 \
    PORT=5443 \
    ENABLE_DEMO_DATA=false \
    ENABLE_DEMO_TOTP=false \
    ENABLE_DEMO_SMTP=false \
    ENABLE_GEMINI_PLATFORM_HELP=false \
    ENABLE_AI=false \
    ENABLE_PAYMENTS=false \
    ENABLE_SMS=false \
    ENABLE_WHATSAPP=false
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --omit=dev --workspace backend --include-workspace-root=false \
    && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/frontend/dist frontend/dist
COPY openapi.json openapi.json
# Immutable migration files are used only by startup ledger verification.
COPY database/migrations database/migrations
# No migration runner, provisioning, seeding, private data or secret material in runtime.
# TLS certificates and secrets are externally mounted at runtime by the operator.
USER node
EXPOSE 5443
CMD ["node", "backend/dist/server.js"]
