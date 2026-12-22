# The e2e stack's stand-in for the Linear GraphQL API. server.mjs needs no packages. mock-gateway
# puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/linear-mock-e2e/server.mjs /app/server.mjs
USER node
# 4081: the Linear API. 4110: the test controls.
EXPOSE 4081 4110
CMD ["node", "/app/server.mjs"]
