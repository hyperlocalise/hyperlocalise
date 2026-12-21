# The e2e stack's stand-in for turbopuffer. server.mjs needs no packages.
FROM node:24-alpine
COPY docker/turbopuffer-mock-e2e/server.mjs /app/server.mjs
USER node
EXPOSE 4040
CMD ["node", "/app/server.mjs"]
