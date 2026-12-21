# The e2e stack's stand-in for the Crowdin API v2. server.mjs needs no packages.
#
# The web app and go-svc call a TMS only over HTTPS at a public-looking host, so the mock serves
# https://api.crowdin-mock.test with a certificate from a CA made here, at build time. Nothing is
# committed: each build makes a new key pair, and server.mjs copies the CA certificate to /ca at
# start so web and go-svc can trust it (NODE_EXTRA_CA_CERTS, SSL_CERT_FILE).
FROM node:24-alpine
# /ca: a named volume takes this folder's owner on first mount, so node can write the CA there.
RUN apk add --no-cache openssl \
    && mkdir -p /app/certs \
    && cd /app/certs \
    && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Hyperlocalise e2e Crowdin mock CA" \
        -keyout ca-key.pem -out ca.pem \
    && openssl req -newkey rsa:2048 -nodes -subj "/CN=api.crowdin-mock.test" \
        -keyout server-key.pem -out server.csr \
    && printf "subjectAltName=DNS:api.crowdin-mock.test\nextendedKeyUsage=serverAuth\n" > server.ext \
    && openssl x509 -req -in server.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -days 3650 \
        -extfile server.ext -out server.pem \
    && rm ca-key.pem server.csr server.ext ca.srl \
    && chown -R node:node /app/certs \
    && mkdir /ca && chown node:node /ca
COPY docker/crowdin-mock-e2e/server.mjs /app/server.mjs
USER node
# 443: the Crowdin API, over HTTPS. 4050: the test controls, over plain HTTP.
EXPOSE 443 4050
CMD ["node", "/app/server.mjs"]
