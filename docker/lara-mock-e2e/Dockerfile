# The e2e stack's stand-in for the Lara Translate API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/lara-mock-e2e/server.mjs /app/server.mjs
USER node
# 4161: the Lara API. 4160: the test controls.
EXPOSE 4161 4160
CMD ["node", "/app/server.mjs"]
