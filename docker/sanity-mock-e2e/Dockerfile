# The e2e stack's stand-in for Sanity, with Sanity's own GROQ library. mock-gateway puts HTTPS in front of
# it.
FROM node:24-alpine
WORKDIR /app
COPY docker/sanity-mock-e2e/package.json docker/sanity-mock-e2e/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY docker/sanity-mock-e2e/server.mjs ./
USER node
# 4261: Sanity. 4260: the test controls.
EXPOSE 4260 4261
CMD ["node", "/app/server.mjs"]
