# The e2e stack's stand-in for Webflow's Data API. server.mjs needs no packages. mock-gateway puts
# HTTPS in front of it.
FROM node:24-alpine
COPY docker/webflow-mock-e2e/server.mjs /app/server.mjs
USER node
# 4221: Webflow. 4220: the test controls.
EXPOSE 4220 4221
CMD ["node", "/app/server.mjs"]
