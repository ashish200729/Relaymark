# Build from the project root: docker build -f apps/worker/Dockerfile .
FROM node:24-alpine AS install
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/sending/package.json packages/sending/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter "@relaymark/worker..."
COPY apps/worker/src apps/worker/src
COPY packages/db/src packages/db/src
COPY packages/db/migrations packages/db/migrations
COPY packages/sending/src packages/sending/src
COPY packages/shared/src packages/shared/src

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/apps/worker
COPY --from=install /app /app
USER node
CMD ["node", "src/index.ts"]
