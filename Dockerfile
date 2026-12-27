FROM node:24-alpine AS fonts
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
RUN mkdir /fonts \
 && cp node_modules/@fontsource/andika/files/andika-*-400-normal.woff2 node_modules/@fontsource/andika/files/andika-*-700-normal.woff2 /fonts/ \
 && cp node_modules/@fontsource/baloo-2/files/baloo-2-*-700-normal.woff2 /fonts/

FROM node:24-alpine
ENV NODE_ENV=production TZ=Asia/Ho_Chi_Minh DATA_DIR=/data PORT=3000
WORKDIR /app
COPY package.json server.mjs seed.mjs export-db.mjs initial.db ./
COPY public ./public
COPY --from=fonts /fonts ./public/fonts
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:$PORT/api/health || exit 1
CMD ["node", "server.mjs"]
