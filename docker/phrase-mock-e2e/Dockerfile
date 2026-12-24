# The e2e stack's stand-in for Phrase TMS's sign-in and API. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/phrase-mock-e2e/server.mjs /app/server.mjs
USER node
# 4201: Phrase TMS. 4200: the test controls.
EXPOSE 4201 4200
CMD ["node", "/app/server.mjs"]
