# ---------- Stage 1: build the static site ----------
FROM node:22-alpine AS build
WORKDIR /app

# Dependencies first: this layer is reused until package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Stage 2: serve it with nginx (no Node in the final image) ----------
FROM nginx:alpine
# Defaults suit docker-compose; Railway overrides PORT and API_UPSTREAM via service variables.
ENV PORT=80 \
    API_UPSTREAM=http://api:3001 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# The image renders templates/*.template into conf.d/ (replacing its default.conf) at startup.
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
