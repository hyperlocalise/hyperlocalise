# The e2e stack's gateway for services with a fixed HTTPS address. server.mjs needs no packages.
#
# It serves the hosts in routes.mjs with a certificate from a CA made here, at build time. Nothing
# is committed: server.mjs copies the CA certificate to /ca at start, for the services to trust.
FROM node:24-alpine
COPY docker/mock-gateway-e2e/routes.mjs /app/routes.mjs
# /ca: a named volume takes this folder's owner on first mount, so node can write the CA there.
RUN apk add --no-cache openssl \
    && mkdir -p /app/certs \
    && cd /app/certs \
    && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Hyperlocalise e2e mock gateway CA" \
        -keyout ca-key.pem -out ca.pem \
    && openssl req -newkey rsa:2048 -nodes -subj "/CN=mock-gateway" \
        -keyout server-key.pem -out server.csr \
    && names="$(node --input-type=module -e 'import { ROUTES, WEBSITE_DOMAIN } from "/app/routes.mjs"; console.log([...Object.keys(ROUTES), `*.${WEBSITE_DOMAIN}`].map((host) => `DNS:${host}`).join())')" \
    && printf "subjectAltName=%s\nextendedKeyUsage=serverAuth\n" "$names" > server.ext \
    && openssl x509 -req -in server.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -days 3650 \
        -extfile server.ext -out server.pem \
    && rm ca-key.pem server.csr server.ext ca.srl \
    && chown -R node:node /app/certs \
    && mkdir /ca && chown node:node /ca
COPY docker/mock-gateway-e2e/dns.mjs docker/mock-gateway-e2e/server.mjs /app/
USER node
# 443: the services, over HTTPS. 53: DNS. 4070: the test controls, over plain HTTP. 4071: the proxy.
EXPOSE 443 53/udp 4070 4071
CMD ["node", "/app/server.mjs"]
