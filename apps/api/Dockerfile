FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci --workspace=@marketsphere/shared --workspace=@marketsphere/api

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run build:shared && npx prisma generate --schema apps/api/prisma/schema.prisma && npm run build:api

WORKDIR /app/apps/api
EXPOSE 4000

CMD ["node", "dist/server.js"]
