# The e2e stack's stand-in for Jira Cloud's REST API. server.mjs needs no packages. mock-gateway
# puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/jira-mock-e2e/server.mjs /app/server.mjs
USER node
# 4361: the Jira API. 4360: the test controls.
EXPOSE 4361 4360
CMD ["node", "/app/server.mjs"]
