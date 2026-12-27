FROM node:24-slim
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
ENV NODE_ENV=production DATA_DIR=/data
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
