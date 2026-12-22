# The e2e stack's WorkOS emulator: https://workos.com/docs/cli/emulate, with the test control in
# server.mjs. The version is in package.json. Keep it in sync with
# apps/hyperlocalise-web/scripts/start-workos-emulator.sh.
FROM node:24-alpine
WORKDIR /app
COPY docker/workos-emulator-e2e/package.json docker/workos-emulator-e2e/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY docker/workos-emulator-e2e/server.mjs ./
USER node
# 4100: the emulator. 4090: the test control.
EXPOSE 4100 4090
CMD ["node", "/app/server.mjs"]
