FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY nebius-open ./nebius-open
COPY fixtures ./fixtures

RUN mkdir -p /app/data && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["node", "--disable-warning=ExperimentalWarning", "--experimental-strip-types", "src/index.ts"]
