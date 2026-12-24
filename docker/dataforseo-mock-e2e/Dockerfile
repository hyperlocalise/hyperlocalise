# The e2e stack's stand-in for DataForSEO. server.mjs needs no packages. mock-gateway puts HTTPS in
# front of it.
FROM node:24-alpine
COPY docker/dataforseo-mock-e2e/server.mjs /app/server.mjs
USER node
# 4291: the API. 4290: the test controls.
EXPOSE 4291 4290
CMD ["node", "/app/server.mjs"]
