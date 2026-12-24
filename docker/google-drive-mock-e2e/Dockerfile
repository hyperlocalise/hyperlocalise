# The e2e stack's stand-in for the Google Drive API. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/google-drive-mock-e2e/server.mjs /app/server.mjs
USER node
# 4221: Google Drive. 4220: the test controls.
EXPOSE 4221 4220
CMD ["node", "/app/server.mjs"]
