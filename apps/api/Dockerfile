# Build from the project root: docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS install
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
COPY packages/sending/package.json packages/sending/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter "@relaymark/api..."
COPY apps/api/src apps/api/src
COPY packages/db/src packages/db/src
COPY packages/db/migrations packages/db/migrations
COPY packages/sending/src packages/sending/src
COPY packages/shared/src packages/shared/src

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=install /app /app
USER node
CMD ["node", "src/index.ts"]
