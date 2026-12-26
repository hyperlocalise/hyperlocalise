# The e2e stack's stand-in for LILT's API. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/lilt-mock-e2e/server.mjs /app/server.mjs
USER node
# 4391: LILT. 4390: the test controls.
EXPOSE 4391 4390
CMD ["node", "/app/server.mjs"]
