# Filing worker. Build from the repo root: docker build -f worker/Dockerfile .
# The Playwright image ships Chromium and its system libraries; its Node runs TypeScript directly.
FROM mcr.microsoft.com/playwright:v1.65.1-noble

WORKDIR /repo
ENV NODE_ENV=production
# Workspace manifests first, so dependency layers are cached across code changes.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY worker/package.json worker/
COPY app/package.json app/
RUN npm ci --workspace worker --include-workspace-root=false --omit=dev --ignore-scripts

COPY shared/src shared/src
COPY worker/src worker/src
COPY worker/scripts worker/scripts
COPY worker/fixtures worker/fixtures
# Push notification text comes from the app's translations.
COPY app/src/i18n/*.json app/src/i18n/

USER pwuser
WORKDIR /repo/worker
CMD ["node", "src/main.ts"]
