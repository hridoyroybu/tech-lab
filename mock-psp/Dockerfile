# mock-psp: zero dependencies, so no npm install — just Node and one file.
FROM node:20-alpine
WORKDIR /app
COPY server.js ./
USER node
EXPOSE 3300
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3300/health || exit 1
CMD ["node", "server.js"]
