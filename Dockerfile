# ==============================================================================
# ClearTerms — Hardened Multi-Stage Cloud Run Container (Priority #3)
# Uses node:22-alpine (matching @google/genai >= 3.2.0 engine spec) & non-root USER
# ==============================================================================

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts tailwind.config.js postcss.config.js ./
COPY public ./public
COPY scripts ./scripts
COPY src ./src

RUN npm run build && npm prune --omit=dev

# ------------------------------------------------------------------------------
# Production Runner Stage (Non-Root, Zero Source/Test/Secret Files)
# ------------------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/dist-server ./dist-server

USER node
EXPOSE 8080

CMD ["node", "dist-server/server/index.js"]
