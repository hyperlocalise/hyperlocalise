# The e2e stack's stand-in for Vercel Blob: https://github.com/payloadcms/vercel-blob-emulator
# with the missing parts in server.mjs. The project tags only `latest`; this digest is 1.0.2.
FROM ghcr.io/payloadcms/vercel-blob-emulator@sha256:d46bfcb8d9023ac02409b5e647c07e95e939a83ac22721ae606cdb135e61342a
COPY docker/blob-mock-e2e/server.mjs /app/server.mjs
EXPOSE 4030
CMD ["bun", "run", "/app/server.mjs"]
