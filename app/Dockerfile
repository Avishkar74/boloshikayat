# Web build of the app (Expo web export) served by nginx. Build from the repo root:
#   docker build -f app/Dockerfile -t bolo-web .
# Needs no secrets: only the Supabase URL and publishable key, which are public by design.

FROM node:24-bookworm-slim AS build
WORKDIR /repo
# Workspace manifests first, so the dependency layer is cached across code changes.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY app/package.json app/
COPY worker/package.json worker/
RUN npm ci --workspace app --include-workspace-root=false --ignore-scripts --no-audit --no-fund

COPY shared/src shared/src
COPY app app
ARG EXPO_PUBLIC_SUPABASE_URL=""
ARG EXPO_PUBLIC_SUPABASE_KEY=""
ARG EXPO_PUBLIC_VAPID_PUBLIC_KEY=""
ARG EXPO_PUBLIC_FIREBASE_API_KEY=""
ARG EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=""
ARG EXPO_PUBLIC_FIREBASE_PROJECT_ID=""
ARG EXPO_PUBLIC_FIREBASE_APP_ID=""
ENV EXPO_PUBLIC_SUPABASE_URL=${EXPO_PUBLIC_SUPABASE_URL} \
    EXPO_PUBLIC_SUPABASE_KEY=${EXPO_PUBLIC_SUPABASE_KEY} \
    EXPO_PUBLIC_VAPID_PUBLIC_KEY=${EXPO_PUBLIC_VAPID_PUBLIC_KEY} \
    EXPO_PUBLIC_FIREBASE_API_KEY=${EXPO_PUBLIC_FIREBASE_API_KEY} \
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=${EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN} \
    EXPO_PUBLIC_FIREBASE_PROJECT_ID=${EXPO_PUBLIC_FIREBASE_PROJECT_ID} \
    EXPO_PUBLIC_FIREBASE_APP_ID=${EXPO_PUBLIC_FIREBASE_APP_ID} \
    EXPO_NO_TELEMETRY=1 CI=1
WORKDIR /repo/app
RUN npx expo export --platform web --output-dir /out

FROM nginx:1.27-alpine
COPY app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
