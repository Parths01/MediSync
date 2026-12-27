# syntax=docker/dockerfile:1
FROM mysql:8.4
USER root
COPY --chmod=755 docker/mysql-entrypoint.sh /usr/local/bin/medisync-mysql-entrypoint
ENTRYPOINT ["/usr/local/bin/medisync-mysql-entrypoint"]
CMD ["mysqld", "--require-secure-transport=ON", "--ssl-ca=/run/medisync-server-tls/ca.pem", "--ssl-cert=/run/medisync-server-tls/server-cert.pem", "--ssl-key=/run/medisync-server-tls/server-key.pem"]
