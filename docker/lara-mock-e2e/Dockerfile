# The e2e stack's stand-in for the Lara Translate API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/lara-mock-e2e/server.mjs /app/server.mjs
USER node
# 4141: the Lara API. 4140: the test controls.
EXPOSE 4141 4140
CMD ["node", "/app/server.mjs"]
