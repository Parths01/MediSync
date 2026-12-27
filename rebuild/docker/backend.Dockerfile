# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --include-workspace-root=false
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/src backend/src
RUN npm -w backend run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=development
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --omit=dev --workspace backend --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY scripts scripts
COPY database/migrations database/migrations
COPY database/seed.sql database/seed.sql
COPY openapi.json openapi.json
USER node
EXPOSE 5000
CMD ["node", "backend/dist/server.js"]
