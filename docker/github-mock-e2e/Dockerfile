# The e2e stack's stand-in for GitHub: Vercel's emulator (https://github.com/vercel-labs/emulate) for
# the API, and Git repositories to clone and push to. server.mjs says what it adds. mock-gateway puts
# HTTPS in front of it. The emulator's version is in package.json.
FROM node:24-alpine
# git-daemon holds git-http-backend, which answers clone, fetch and push.
RUN apk add --no-cache git git-daemon
WORKDIR /app
COPY docker/github-mock-e2e/package.json docker/github-mock-e2e/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY docker/git-server-e2e/git-server.mjs docker/github-mock-e2e/server.mjs ./
USER node
EXPOSE 4140
CMD ["node", "/app/server.mjs"]
