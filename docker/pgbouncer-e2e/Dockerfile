# The e2e stack's connection pooler. pgbouncer.ini says how it differs from a direct connection.
FROM alpine:3.25
RUN apk add --no-cache pgbouncer
COPY docker/pgbouncer-e2e/pgbouncer.ini docker/pgbouncer-e2e/userlist.txt /app/
USER nobody
EXPOSE 6432
CMD ["pgbouncer", "/app/pgbouncer.ini"]
