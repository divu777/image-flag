FROM node:20-alpine AS build
# Prisma's query/schema engine binaries need OpenSSL, which node:20-alpine doesn't ship by default.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/worker/package.json packages/worker/package.json
RUN npm install
COPY packages/shared packages/shared
COPY packages/worker packages/worker
# Dummy URL: `prisma generate` only reads the schema, it never connects to this database.
ENV DATABASE_URL="postgresql://user:pass@localhost:5432/db"
RUN npm run build --workspace=@media-pipeline/shared
RUN npm run build --workspace=@media-pipeline/worker

FROM node:20-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/worker/dist ./packages/worker/dist
COPY --from=build /app/packages/worker/package.json ./packages/worker/package.json
CMD ["node", "packages/worker/dist/index.js"]
