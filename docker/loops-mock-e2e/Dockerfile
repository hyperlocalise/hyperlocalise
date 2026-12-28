# The e2e stack's stand-in for the Loops API. server.mjs needs no packages. mock-gateway puts HTTPS in
# front of it.
FROM node:24-alpine
COPY docker/loops-mock-e2e/server.mjs /app/server.mjs
USER node
# 4311: Loops. 4310: the test controls.
EXPOSE 4310 4311
CMD ["node", "/app/server.mjs"]
