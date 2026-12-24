# The e2e stack's stand-in for Mailchimp's Marketing API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/mailchimp-mock-e2e/server.mjs /app/server.mjs
USER node
# 4291: Mailchimp. 4290: the test controls.
EXPOSE 4290 4291
CMD ["node", "/app/server.mjs"]
