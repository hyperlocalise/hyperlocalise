# The e2e stack's stand-in for the APIs of Weblate, Tolgee, Transifex and Pontoon. It needs no packages.
# mock-gateway puts HTTPS in front of it.
FROM node:24-alpine
COPY docker/string-tms-mock-e2e/*.mjs /app/
USER node
# 4401: Weblate. 4402: Tolgee. 4403: Transifex. 4404: Pontoon. 4400: the test controls.
EXPOSE 4401 4402 4403 4404 4400
CMD ["node", "/app/server.mjs"]
