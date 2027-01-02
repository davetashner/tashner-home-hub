# syntax=docker/dockerfile:1
# Optional HTTPS reverse proxy: Caddy with the Route 53 DNS-01 plugin (docs/deploy/unraid.md).
# The Caddyfile and AWS credentials are private: mount them at runtime, never copy them in here.
FROM caddy:2.11.9-builder-alpine AS build
RUN xcaddy build --with github.com/caddy-dns/route53@v1.6.3

FROM caddy:2.11.9-alpine
# The base image lags Alpine's security fixes (busybox, c-ares, curl, openssl).
RUN apk upgrade --no-cache
COPY --from=build /usr/bin/caddy /usr/bin/caddy
