# Base images pinned by digest for supply-chain integrity. Re-pin on upgrades:
#   docker pull <img> && docker image inspect <img> --format '{{index .RepoDigests 0}}'
# Digests as of 2026-05-30; node:24-slim (24.24.0) as of 2026-12-22.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Which commit this website is: docker build --build-arg GIT_COMMIT=<commit>. Everybody can read it at /version.json.
ARG GIT_COMMIT=unknown
RUN npm run build && printf '{"commit":"%s"}\n' "$GIT_COMMIT" > dist/version.json

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
RUN addgroup -g 1001 j41 && adduser -u 1001 -G j41 -D -s /sbin/nologin j41 \
 && chown -R j41:j41 /usr/share/nginx/html /var/cache/nginx /var/log/nginx /etc/nginx \
 && touch /tmp/nginx.pid && chown j41:j41 /tmp/nginx.pid
USER j41
EXPOSE 5173
CMD ["nginx", "-g", "daemon off;"]
