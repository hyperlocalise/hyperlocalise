# The e2e stack's stand-in for Vercel BotID. server.mjs needs no packages. mock-gateway puts HTTPS in
# front of it.
FROM node:24-alpine
COPY docker/botid-mock-e2e/server.mjs /app/server.mjs
USER node
EXPOSE 4280
CMD ["node", "/app/server.mjs"]
