# The e2e stack's stand-in for the Customer.io App API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/customer-io-mock-e2e/server.mjs /app/server.mjs
USER node
# 4331: Customer.io. 4330: the test controls.
EXPOSE 4330 4331
CMD ["node", "/app/server.mjs"]
