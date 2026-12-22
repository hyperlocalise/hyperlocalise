# The e2e stack's stand-in for Slack: Vercel's emulator (https://github.com/vercel-labs/emulate),
# with the additions in server.mjs. mock-gateway puts HTTPS in front of it. The emulator's version is
# in package.json.
FROM node:24-alpine
WORKDIR /app
COPY docker/slack-mock-e2e/package.json docker/slack-mock-e2e/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY docker/slack-mock-e2e/server.mjs ./
USER node
EXPOSE 4120
CMD ["node", "/app/server.mjs"]
