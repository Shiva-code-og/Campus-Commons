FROM node:24.11.1-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/*.js frontend/*.mjs frontend/index.html frontend/styles.css ./
COPY frontend/gitcraft ./gitcraft
RUN npm run build

FROM node:24.11.1-bookworm-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/*.js backend/*.mjs backend/supabase-ca.crt ./
COPY backend/migrations/*.sql ./migrations/
COPY --from=frontend /app/frontend/dist /app/frontend/dist
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"
CMD ["node", "server.mjs"]

FROM runtime AS worker
HEALTHCHECK NONE
CMD ["node", "background-worker.mjs"]

FROM runtime AS web
