# The e2e stack's stand-in for the Notion API. server.mjs needs no packages. mock-gateway puts HTTPS in
# front of it.
FROM node:24-alpine
COPY docker/notion-mock-e2e/server.mjs /app/server.mjs
USER node
# 4491: the API. 4490: the test controls.
EXPOSE 4490 4491
CMD ["node", "/app/server.mjs"]
