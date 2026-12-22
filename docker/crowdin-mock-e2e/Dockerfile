# The e2e stack's stand-in for the Crowdin API v2. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/crowdin-mock-e2e/server.mjs /app/server.mjs
USER node
# 4051: the Crowdin API. 4050: the test controls.
EXPOSE 4051 4050
CMD ["node", "/app/server.mjs"]
