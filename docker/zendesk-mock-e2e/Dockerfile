# The e2e stack's stand-in for Zendesk help centers. server.mjs needs no packages. mock-gateway puts HTTPS
# in front of it.
FROM node:24-alpine
COPY docker/zendesk-mock-e2e/server.mjs /app/server.mjs
USER node
# 4371: Zendesk. 4370: the test controls.
EXPOSE 4370 4371
CMD ["node", "/app/server.mjs"]
