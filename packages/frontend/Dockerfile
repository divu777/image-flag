FROM node:20-alpine AS build
WORKDIR /app
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
COPY package.json package-lock.json* ./
COPY packages/frontend/package.json packages/frontend/package.json
RUN npm install
COPY packages/frontend packages/frontend
RUN npm run build --workspace=@media-pipeline/frontend

FROM nginx:1.27-alpine
COPY --from=build /app/packages/frontend/dist /usr/share/nginx/html
COPY packages/frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
