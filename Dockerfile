# Atlas (D11): una sola imagen con el servidor, la web compilada y el kit de conexión de los agentes.
# Etiquetas comprobadas en Docker Hub el 2026-12-18. Se construye en Coolify; aquí no se enciende Docker.
FROM node:26.15.1-bookworm-slim AS compilar
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY scripts ./scripts
COPY web ./web
RUN npx tsc -p tsconfig.json && npx vite build

FROM node:26.15.1-bookworm-slim
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=compilar /app/dist ./dist
COPY kit ./kit
USER node
EXPOSE 3000
CMD ["node", "dist/src/servidor.js"]
