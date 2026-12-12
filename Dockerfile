# Builds the web image: docker build -t nandivex-platform .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Left empty, the build has the sign-in disabled. docker-compose.yml turns it on for the local run.
ARG VITE_ENABLE_APP=
ENV VITE_ENABLE_APP=$VITE_ENABLE_APP
RUN npm run build

FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1
