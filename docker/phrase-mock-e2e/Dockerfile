# The e2e stack's stand-in for Phrase TMS's sign-in and API, and for Phrase Strings. It needs no
# packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/phrase-mock-e2e/server.mjs docker/phrase-mock-e2e/strings.mjs /app/
USER node
# 4201: Phrase TMS. 4202: Phrase Strings. 4200: the test controls.
EXPOSE 4201 4202 4200
CMD ["node", "/app/server.mjs"]
