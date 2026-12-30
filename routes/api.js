import express from 'express';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { konwertujNaNaklejke } from '../convert.js';

const router = express.Router();

// Plik przychodzi jako surowe body (bez multipart), nazwa w nagłówku X-Nazwa-Pliku,
// opcje w query: ?tryb=trim|speed&petla=1|2|3&kadr=dopasuj|wytnij&ramka=0..200 (biała ramka w px)
router.post('/convert', express.raw({ type: '*/*', limit: '200mb' }), async (req, res) => {
  if (!req.body || !req.body.length) {
    return res.status(400).json({ error: 'Nie przesłano pliku.' });
  }

  let nazwaOryginalna = 'naklejka';
  if (req.get('X-Nazwa-Pliku')) {
    nazwaOryginalna = decodeURIComponent(req.get('X-Nazwa-Pliku'));
  }
  const nazwaWyniku = (path.parse(nazwaOryginalna).name || 'naklejka') + '.webm';

  const katalogRoboczy = await mkdtemp(path.join(tmpdir(), 'tg-naklejka-'));
  const wejscie = path.join(katalogRoboczy, 'wejscie' + path.extname(nazwaOryginalna).toLowerCase());
  const wyjscie = path.join(katalogRoboczy, 'wynik.webm');
  const sprzatnij = () => rm(katalogRoboczy, { recursive: true, force: true });

  try {
    await writeFile(wejscie, req.body);
    const wynik = await konwertujNaNaklejke(wejscie, wyjscie, {
      tryb: req.query.tryb,
      dlugoscPetli: req.query.petla,
      kadr: req.query.kadr,
      ramka: req.query.ramka,
      nazwaOryginalna
    });

    let ostrzezenie = '';
    if (wynik.ostrzezenie) {
      ostrzezenie = encodeURIComponent(wynik.ostrzezenie);
    }
    res.set({
      'X-Naklejka-Bajty': String(wynik.bajty),
      'X-Naklejka-Szerokosc': String(wynik.szerokosc || ''),
      'X-Naklejka-Wysokosc': String(wynik.wysokosc || ''),
      'X-Naklejka-Czas': String(wynik.czasTrwania || 0),
      'X-Naklejka-Ramka': String(wynik.ramka),
      'X-Naklejka-Statyczna': String(wynik.statyczny),
      'X-Naklejka-Ostrzezenie': ostrzezenie
    });
    res.attachment(nazwaWyniku);
    res.type('video/webm');
    res.sendFile(wyjscie, () => {
      sprzatnij();
    });
  } catch (blad) {
    console.error(blad);
    await sprzatnij();
    res.status(422).json({ error: blad.message });
  }
});

router.use((blad, req, res, next) => {
  console.error(blad);
  let status = 500;
  if (blad.type === 'entity.too.large') {
    status = 413;
  }
  res.status(status).json({ error: blad.message });
});

export default router;
