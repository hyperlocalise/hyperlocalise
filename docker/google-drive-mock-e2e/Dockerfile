# The e2e stack's stand-in for the Google Drive and Search Console APIs. server.mjs needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/google-drive-mock-e2e/server.mjs docker/google-drive-mock-e2e/search-console.mjs /app/
USER node
# 4241: the APIs. 4240: the test controls.
EXPOSE 4241 4240
CMD ["node", "/app/server.mjs"]
