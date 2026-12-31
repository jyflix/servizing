# The whole app, server and web pages, in one small image.
#   docker build -t society .
#   docker run -p 8787:8787 -v society:/data society        keeps its data in the volume, no database needed
# For a real society use compose.yaml, which adds PostgreSQL.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The name shown inside the web pages. Set APP_NAME to the same thing when the container runs.
ARG VITE_APP_NAME
ENV VITE_APP_NAME=$VITE_APP_NAME
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=8787
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/server/index.mjs"]
