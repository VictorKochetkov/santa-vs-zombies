FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src src
COPY index.html tsconfig.json ./
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/node_modules/ws node_modules/ws
COPY package.json ./
COPY src src
COPY server server
USER node
EXPOSE 8080
CMD ["node","server/start.mjs"]
