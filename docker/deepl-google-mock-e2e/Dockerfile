# The e2e stack's stand-in for DeepL and Google Translate. server.mjs needs no packages. mock-gateway
# puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/deepl-google-mock-e2e/server.mjs /app/server.mjs
USER node
# 4281: both APIs. 4280: the test controls.
EXPOSE 4281 4280
CMD ["node", "/app/server.mjs"]
