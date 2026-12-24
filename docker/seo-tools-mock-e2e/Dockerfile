# The e2e stack's stand-in for Ahrefs and Semrush. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/seo-tools-mock-e2e/server.mjs /app/server.mjs
USER node
# 4401: the two MCP servers. 4400: the test controls.
EXPOSE 4401 4400
CMD ["node", "/app/server.mjs"]
