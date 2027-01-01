ARG KUBECTL_VERSION=v1.35.0
FROM registry.k8s.io/kubectl:${KUBECTL_VERSION} AS kubectl
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=kubectl /bin/kubectl /usr/local/bin/kubectl
COPY backend.cjs server.cjs graph.js renderer.js web-bridge.js index.html style.css ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.cjs"]
