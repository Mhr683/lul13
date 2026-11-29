# Anokha AI Marketing: one image, two processes (web + worker) chosen by the command.
# Build from the repository root:  docker build -f ai-marketing/deploy/Dockerfile -t anokha-marketing .
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund
COPY firebase-applet-config.json tsconfig.json ./
COPY ai-marketing ./ai-marketing
RUN npx vite build --config ai-marketing/vite.config.ts
# data (database, uploads) lives on a volume so it survives restarts and new versions
ENV MARKETING_DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 3003
USER node
CMD ["node", "--import", "tsx", "ai-marketing/server/index.ts"]
