# The e2e stack's stand-in for Smartling's REST APIs. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/smartling-mock-e2e/server.mjs /app/server.mjs
USER node
# 4181: Smartling. 4180: the test controls.
EXPOSE 4181 4180
CMD ["node", "/app/server.mjs"]
