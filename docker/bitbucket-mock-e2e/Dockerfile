# The e2e stack's stand-in for Bitbucket Cloud's REST API, with real Git repositories. server.mjs
# needs no packages. mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
RUN apk add --no-cache git
COPY docker/git-server-e2e/git-server.mjs docker/bitbucket-mock-e2e/server.mjs /app/
USER node
# 4251: Bitbucket's API. 4250: the test controls.
EXPOSE 4250 4251
CMD ["node", "/app/server.mjs"]
