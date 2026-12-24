# The e2e stack's stand-in for Storyblok's Management API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/storyblok-mock-e2e/server.mjs /app/server.mjs
USER node
# 4231: Storyblok. 4230: the test controls.
EXPOSE 4230 4231
CMD ["node", "/app/server.mjs"]
