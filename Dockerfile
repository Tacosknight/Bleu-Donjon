FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIRECTORY=/data IN_CONTAINER=true
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server.js LICENSE ./
COPY scripts ./scripts
COPY src ./src
COPY public ./public
# Les campagnes vivent hors de l'image, dans un volume appartenant à l'utilisateur sans privilège.
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
