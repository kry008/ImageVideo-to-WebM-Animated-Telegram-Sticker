# Konwerter naklejek Telegram → WebM

Prosty serwer Node.js z interfejsem www, który zamienia **PNG / JPG / GIF / MP4** (oraz WEBM, MOV itd.)
na naklejkę wideo zgodną z wymaganiami Telegrama:

- WebM, kodek **VP9**, z przezroczystością (yuva420p), bez dźwięku,
- **dłuższy bok = 512 px** (drugi ≤ 512 px, proporcje zachowane),
- maks. **3 s** i **30 fps**,
- maks. **256 KB** — jakość jest automatycznie obniżana, aż plik się zmieści,
- PNG/JPG → WebM z **jedną klatką**.

## Uruchomienie

```bash
npm install
npm start
```

Otwórz http://127.0.0.1:7112, przeciągnij pliki (albo wklej ze schowka) i pobierz gotowe `.webm`.
Po dodaniu **GIF-a** strona pyta, jak długa ma być jedna pętla: oryginalnie, **1 s, 1.5 s albo 3 s**.
Cała animacja jest wtedy przyspieszana lub zwalniana tak, żeby trwała dokładnie tyle.
Dla MP4 i innych wideo dłuższych niż 3 s możesz wybrać: **przytnij** do 3 s albo **przyspiesz** do 3 s.

Jedyna wymagana zależność to `express`. ffmpeg instaluje się razem z projektem jako opcjonalna paczka
`ffmpeg-static`; jeśli jej nie ma, używany jest `ffmpeg` z systemu. Jeśli wolisz własny,
np. z Homebrew: `FFMPEG_PATH=$(which ffmpeg) npm start`.

## Docker

```bash
docker compose up --build -d     # http://127.0.0.1:7112
docker compose down              # zatrzymanie
```

Obraz (node:22-slim + ffmpeg z apt) działa na amd64 i arm64 (Mac z Apple Silicon).
Domyślnie port jest wystawiony tylko na localhost; zmień mapowanie w `docker-compose.yml`
(np. `"8080:7112"` albo `"7112:7112"` dla całej sieci).

Zmienne środowiskowe: `PORT` (domyślnie 7112), `HOST` (domyślnie 127.0.0.1; ustaw `0.0.0.0`,
żeby udostępnić w sieci lokalnej), `FFMPEG_PATH`.

## Wiersz poleceń

```bash
node convert.js naklejka.gif               # -> naklejka.webm obok pliku
node convert.js film.mp4 wynik.webm --speed
node convert.js zdjecie.jpg --wytnij        # środkowy kwadrat 512x512 zamiast dopasowania
node convert.js zdjecie.png --ramka=8       # biały obrys 8 px wokół kształtu (po przezroczystości) na każdej klatce, mieści się w 512 px
node convert.js animacja.gif --loop=2      # pętla GIF-a trwa dokładnie 2 s
```

## Pliki

- `convert.js` – logika konwersji (ffmpeg), działa też jako CLI,
- `server.js` – serwer Express z endpointem `POST /api/convert` (pole `file`, opcjonalnie `mode=trim|speed` i `loop=1|1.5|3` dla GIF),
- `public/index.html` – interfejs www.
