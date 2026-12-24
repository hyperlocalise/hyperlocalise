# The e2e stack's stand-in for Intercom's REST API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/intercom-mock-e2e/server.mjs /app/server.mjs
USER node
# 4271: Intercom. 4270: the test controls.
EXPOSE 4270 4271
CMD ["node", "/app/server.mjs"]
