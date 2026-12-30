# Obraz wieloplatformowy (amd64 / arm64): ffmpeg z apt, bez ffmpeg-static.
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional

COPY . .
# COPY zachowuje prawa z hosta (np. 600/700), a proces działa jako 'node' - dajemy odczyt wszystkim
RUN chmod -R a+rX /app

ENV HOST=0.0.0.0 \
    PORT=7112 \
    FFMPEG_PATH=/usr/bin/ffmpeg
EXPOSE 7112
USER node
CMD ["node", "server.js"]
