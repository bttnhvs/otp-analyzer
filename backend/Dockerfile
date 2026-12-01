# Backend image. Build and run (from backend/):
#   docker build -t otp-analyzer-backend .
#   docker run --env-file .env -p 3000:3000 otp-analyzer-backend
# Database migrations run as a separate step before a new version starts (see the migrate stage).

# 1. All dependencies, the generated Prisma client and the compiled app.
FROM node:24-slim AS build
WORKDIR /app
# Only the package files first: Docker reuses this layer until the dependencies change.
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

# 2. Applies the migrations and exits: docker build --target migrate -t otp-analyzer-migrate .
# Has the migration files and the Prisma config, which the app itself does not need.
FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# 3. Runtime dependencies only. npm still installs the Prisma CLI here, as an optional peer of @prisma/client
# that is in the lockfile; it makes the image bigger, but the app does not use it.
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 4. The image that runs. Last, so it is the default target.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The node user (not root) runs the app; the upload folder is the only place it may write to.
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch(`http://localhost:${process.env.PORT || 3000}/api/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# node directly, not through npm: npm would not pass the stop signal on.
CMD ["node", "dist/main.js"]
