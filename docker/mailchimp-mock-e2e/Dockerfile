# The e2e stack's stand-in for Mailchimp's Marketing API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/mailchimp-mock-e2e/server.mjs /app/server.mjs
USER node
# 4341: Mailchimp. 4340: the test controls.
EXPOSE 4340 4341
CMD ["node", "/app/server.mjs"]
