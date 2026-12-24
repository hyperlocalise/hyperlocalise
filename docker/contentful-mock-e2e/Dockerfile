# The e2e stack's stand-in for Contentful: its management API, uploads and images. server.mjs needs no
# packages. mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/contentful-mock-e2e/server.mjs /app/server.mjs
USER node
# 4171: Contentful. 4170: the test controls.
EXPOSE 4170 4171
CMD ["node", "/app/server.mjs"]
