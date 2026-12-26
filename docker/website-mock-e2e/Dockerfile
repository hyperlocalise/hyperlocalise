# The websites that e2e tests make. server.mjs needs no packages. mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/website-mock-e2e/server.mjs /app/server.mjs
USER node
# 4301: the websites. 4300: the test controls.
EXPOSE 4301 4300
CMD ["node", "/app/server.mjs"]
