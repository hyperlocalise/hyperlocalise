# The e2e stack's stand-in for Vercel AI Gateway and OpenAI: https://github.com/CopilotKit/aimock
# with the replies in server.mjs.
FROM ghcr.io/copilotkit/aimock:1.59.1
COPY docker/ai-mock-e2e/server.mjs /app/server.mjs
USER node
EXPOSE 4010
ENTRYPOINT ["node", "/app/server.mjs"]
CMD []
