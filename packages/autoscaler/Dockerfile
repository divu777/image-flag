FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/autoscaler/package.json packages/autoscaler/package.json
RUN npm install
COPY packages/shared packages/shared
COPY packages/autoscaler packages/autoscaler
RUN npm run build --workspace=@media-pipeline/shared
RUN npm run build --workspace=@media-pipeline/autoscaler

FROM node:20-alpine
# docker-cli + compose plugin so this container can shell out to `docker compose`
# against the host's Docker socket to scale the worker service.
RUN apk add --no-cache docker-cli docker-cli-compose
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/autoscaler/dist ./packages/autoscaler/dist
COPY --from=build /app/packages/autoscaler/package.json ./packages/autoscaler/package.json
CMD ["node", "packages/autoscaler/dist/index.js"]
