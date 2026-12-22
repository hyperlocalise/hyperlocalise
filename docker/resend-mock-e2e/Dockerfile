# The e2e stack's stand-in for Resend: https://github.com/vercel-labs/emulate. It keeps the emails in
# memory and sends none.
FROM node:24-alpine
RUN npm install --global --no-audit --no-fund emulate@0.15.0
USER node
EXPOSE 4080
CMD ["emulate", "start", "--service", "resend", "--port", "4080", "--host", "0.0.0.0"]
