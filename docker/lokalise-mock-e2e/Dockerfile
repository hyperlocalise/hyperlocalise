# The e2e stack's stand-in for Lokalise's sign-in and API v2. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/lokalise-mock-e2e/server.mjs /app/server.mjs
USER node
# 4211: Lokalise. 4210: the test controls.
EXPOSE 4211 4210
CMD ["node", "/app/server.mjs"]
