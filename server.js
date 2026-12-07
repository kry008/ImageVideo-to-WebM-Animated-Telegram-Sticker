import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pobierzFfmpeg } from './convert.js';
import apiRouter from './routes/api.js';

const katalog = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const app = express();

app.use(express.static(path.join(katalog, 'public')));
app.use('/api', apiRouter);

app.listen(PORT, HOST, async () => {
  let adres = HOST;
  if (HOST === '0.0.0.0') {
    adres = 'localhost';
  }
  console.log('Konwerter naklejek działa: http://' + adres + ':' + PORT);
  console.log('ffmpeg: ' + await pobierzFfmpeg());
});
