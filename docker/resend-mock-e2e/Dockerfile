# The e2e stack's stand-in for Resend: Vercel's emulator (https://github.com/vercel-labs/emulate),
# with the additions in server.mjs. The emulator's version is in package.json.
FROM node:24-alpine
WORKDIR /app
COPY docker/resend-mock-e2e/package.json docker/resend-mock-e2e/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY docker/resend-mock-e2e/server.mjs ./
USER node
EXPOSE 4080
CMD ["node", "/app/server.mjs"]
