# syntax=docker/dockerfile:1
FROM alpine:3.22
RUN apk add --no-cache openssl
COPY --chmod=755 docker/init-tls.sh /usr/local/bin/init-medisync-tls
ENTRYPOINT ["/usr/local/bin/init-medisync-tls"]
