FROM node:lts-alpine@sha256:a0b9bf06e4e6193cf7a0f58816cc935ff8c2a908f81e6f1a95432d679c54fbfd AS base

ENV CI=true
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable


# build frontend
FROM base AS build_frontend

ARG FRONTEND_DIR=apps/frontend
ENV NODE_ENV=production
ENV API_URI=""
ENV VITE_API_URI=$API_URI

WORKDIR /builder

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches/ patches/

RUN pnpm fetch --filter "{${FRONTEND_DIR}}..."

COPY . .

RUN pnpm -r --filter "{${FRONTEND_DIR}}..." install --frozen-lockfile

ARG APP_VERSION=""
ENV VITE_APP_VERSION=$APP_VERSION
RUN pnpm -r --filter "{${FRONTEND_DIR}}..." run build


# build backend
FROM base AS build_backend

ARG BACKEND_DIR=apps/backend
ENV PNPM_CONFIG_ALLOW_UNUSED_PATCHES=true

WORKDIR /builder

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches/ patches/

RUN pnpm fetch --filter "{${BACKEND_DIR}}..."

COPY . .

RUN pnpm -r --filter "{${BACKEND_DIR}}..." install --frozen-lockfile

# Written into the compiled backend as a literal; the image does not read APP_VERSION from its environment.
ARG APP_VERSION=""
RUN pnpm -r --filter "{${BACKEND_DIR}}..." run build


FROM base AS deploy_backend

ARG BACKEND_DIR=apps/backend
ENV PNPM_CONFIG_ALLOW_UNUSED_PATCHES=true
ENV NODE_ENV=production

COPY --from=build_backend /builder /deployer
WORKDIR /deployer

RUN pnpm --filter "./${BACKEND_DIR}" deploy --prod /out


# build production container with gcr.io/distroless/nodejs24-debian13:nonroot
FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:cb606325b7ec4af55462cb0b424a53b452a5b4a894ffe841fcf1048d216fb9f8

WORKDIR /app

ENV NODE_ENV=production

COPY --from=deploy_backend /out/node_modules /app/node_modules
COPY --from=deploy_backend /out/dist /app/dist
COPY --from=deploy_backend /out/images /app/images
COPY --from=deploy_backend /out/drizzle /app/drizzle

COPY --from=build_frontend /builder/apps/frontend/build /app/public

EXPOSE 8000

HEALTHCHECK --interval=30s --retries=3 --start-period=30s --timeout=10s \
    CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:8000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["dist/src/index.js"]
