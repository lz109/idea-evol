FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node api ./api
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node database ./database
COPY --chown=node:node supabase/migrations ./supabase/migrations
COPY --chown=node:node vendor ./vendor
COPY --chown=node:node fonts ./fonts
COPY --chown=node:node assets ./assets
COPY --chown=node:node index.html admin.html admin.css app.js admin.js i18n.js classroom-language.js styles.css ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "scripts/server.js"]
