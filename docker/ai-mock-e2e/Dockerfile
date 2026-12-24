# The e2e stack's stand-in for Vercel AI Gateway and the AI providers:
# https://github.com/CopilotKit/aimock with the replies in server.mjs.
#
# A workspace's own key is sent to its provider's fixed HTTPS address, so the mock also serves those
# addresses, with a certificate from a CA made here, at build time. Nothing is committed: server.mjs
# copies the CA certificate to /ca at start so web can trust it (NODE_EXTRA_CA_CERTS, SSL_CERT_DIR).
FROM ghcr.io/copilotkit/aimock:1.59.1
USER root
# /ca: a named volume takes this folder's owner on first mount, so node can write the CA there.
# Keep the names in subjectAltName the same as PROVIDER_HOSTS in server.mjs.
RUN apk add --no-cache openssl \
    && mkdir -p /app/certs \
    && cd /app/certs \
    && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Hyperlocalise e2e AI mock CA" \
        -keyout ca-key.pem -out ca.pem \
    && openssl req -newkey rsa:2048 -nodes -subj "/CN=ai-mock" \
        -keyout server-key.pem -out server.csr \
    && printf "subjectAltName=DNS:api.openai.com,DNS:api.anthropic.com,DNS:generativelanguage.googleapis.com,DNS:api.groq.com,DNS:api.mistral.ai\nextendedKeyUsage=serverAuth\n" > server.ext \
    && openssl x509 -req -in server.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -days 3650 \
        -extfile server.ext -out server.pem \
    && rm ca-key.pem server.csr server.ext ca.srl \
    && chown -R node:node /app/certs \
    && mkdir /ca && chown node:node /ca
COPY docker/ai-mock-e2e/server.mjs docker/ai-mock-e2e/cbor.mjs /app/
USER node
# 4010: the gateway. 443: the AI providers, over HTTPS. 4060: the test controls.
EXPOSE 4010 443 4060
ENTRYPOINT ["node", "/app/server.mjs"]
CMD []
