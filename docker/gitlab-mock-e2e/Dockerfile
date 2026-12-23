# The e2e stack's stand-in for GitLab.com: its REST API, and Git repositories to clone. server.mjs
# needs no packages. mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
# git-daemon holds git-http-backend, which answers clone, fetch and push.
RUN apk add --no-cache git git-daemon
COPY docker/git-server-e2e/git-server.mjs docker/gitlab-mock-e2e/server.mjs /app/
USER node
# 4151: GitLab's API and Git. 4150: the test controls.
EXPOSE 4150 4151
CMD ["node", "/app/server.mjs"]
