# syntax=docker/dockerfile:1
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
# Node 25+ no longer bundles corepack; install the exact pnpm that package.json's packageManager names.
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

# Official stable Nginx slim: the proxy/static config needs no image-filter, XSLT, or GeoIP modules.
FROM nginx:1.31-alpine3.24-slim@sha256:16e1ee2677b0d3bd86f318c5d92e53e77fd84ee60a51313f712b805367059865
# Apply vendor-signed package updates within this supported Alpine release.
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
