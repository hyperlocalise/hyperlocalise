# The e2e stack's stand-in for a customer's server that receives webhooks. server.mjs needs no
# packages. mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/webhook-receiver-e2e/server.mjs /app/server.mjs
USER node
# 4131: where webhooks arrive. 4130: the test controls.
EXPOSE 4130 4131
CMD ["node", "/app/server.mjs"]
