# The e2e stack's stand-in for Zernio. server.mjs needs no packages. mock-gateway puts HTTPS in front
# of it.
FROM node:24-alpine
COPY docker/zernio-mock-e2e/server.mjs /app/server.mjs
USER node
# 4411: the API. 4410: the test controls.
EXPOSE 4411 4410
CMD ["node", "/app/server.mjs"]
