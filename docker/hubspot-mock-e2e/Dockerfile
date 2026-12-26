# The e2e stack's stand-in for the HubSpot API. server.mjs needs no packages. mock-gateway puts HTTPS
# in front of it.
FROM node:24-alpine
COPY docker/hubspot-mock-e2e/server.mjs /app/server.mjs
USER node
# 4061: HubSpot. 4062: the test controls.
EXPOSE 4061 4062
CMD ["node", "/app/server.mjs"]
