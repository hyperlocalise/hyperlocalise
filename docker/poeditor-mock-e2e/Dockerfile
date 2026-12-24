# The e2e stack's stand-in for POEditor's API. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/poeditor-mock-e2e/server.mjs /app/server.mjs
USER node
# 4381: POEditor. 4380: the test controls.
EXPOSE 4381 4380
CMD ["node", "/app/server.mjs"]
