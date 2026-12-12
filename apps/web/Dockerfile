# Static site → nginx. Build context is the repo root.
FROM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
RUN npm ci --workspace @portfolio/web
COPY packages/shared ./packages/shared
COPY content ./content
COPY apps/web ./apps/web
# Deploy target. nginx serves the site at the web root, so BASE_PATH stays /.
ARG SITE_URL=https://hgh.dev
ARG VITE_API_BASE_URL=/api
ENV SITE_URL=$SITE_URL VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build --workspace @portfolio/web
# Use the exact same policy and inline script hashes as Workers Static Assets.
RUN sed -n 's/^  Content-Security-Policy: \(.*\)$/add_header Content-Security-Policy "\1" always;/p' apps/web/dist/_headers > /tmp/site-csp.conf \
    && test -s /tmp/site-csp.conf

FROM nginx:1.31-alpine
COPY --from=build /tmp/site-csp.conf /etc/nginx/site-csp.conf
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
