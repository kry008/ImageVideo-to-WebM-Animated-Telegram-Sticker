#!/usr/bin/env node
// Konwersja plików graficznych i wideo na naklejki WebM dla Telegrama.
// Wymagania Telegrama: VP9 w WebM, dłuższy bok = 512 px, maks. 3 s, maks. 30 fps,
// bez dźwięku, maks. 256 KB.
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITY = {
  bok: 512,
  maksCzas: 3,
  maksFps: 30,
  maksBajty: 256 * 1024
};

export const METADANE = {
  komentarz: 'Made via script from kry008.xyz',
  autor: 'kry008.xyz'
};

const ROZSZERZENIA_STATYCZNE = ['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tif', '.tiff'];
const KODEKI_STATYCZNE = ['png', 'mjpeg', 'bmp', 'webp', 'tiff'];
const ROZSZERZENIA_DOZWOLONE = [...ROZSZERZENIA_STATYCZNE, '.gif', '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi'];

let sciezkaFfmpeg = null;

// Kolejność: zmienna FFMPEG_PATH, paczka ffmpeg-static (opcjonalna), ffmpeg z PATH.
export async function pobierzFfmpeg() {
  if (sciezkaFfmpeg) {
    return sciezkaFfmpeg;
  }
  if (process.env.FFMPEG_PATH) {
    sciezkaFfmpeg = process.env.FFMPEG_PATH;
    return sciezkaFfmpeg;
  }
  try {
    const modul = await import('ffmpeg-static');
    if (modul.default) {
      sciezkaFfmpeg = modul.default;
      return sciezkaFfmpeg;
    }
  } catch (blad) {
    // brak paczki ffmpeg-static - używamy ffmpeg z systemu
  }
  sciezkaFfmpeg = 'ffmpeg';
  return sciezkaFfmpeg;
}

function uruchom(program, argumenty) {
  return new Promise((resolve, reject) => {
    const proces = spawn(program, argumenty, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proces.stderr.on('data', (dane) => {
      stderr += dane;
      if (stderr.length > 200000) {
        stderr = stderr.slice(-100000);
      }
    });
    proces.on('error', (blad) => {
      reject(new Error('Nie można uruchomić ffmpeg (' + program + '): ' + blad.message));
    });
    proces.on('close', (kod) => {
      resolve({ kod, stderr });
    });
  });
}

// Odczytuje podstawowe informacje o pliku z wyjścia "ffmpeg -i".
export async function zbadajPlik(plik) {
  const ffmpeg = await pobierzFfmpeg();
  const { stderr } = await uruchom(ffmpeg, ['-hide_banner', '-i', plik]);
  const liniaWideo = stderr.split('\n').find((linia) => /Stream #.*Video:/.test(linia));
  if (!liniaWideo) {
    throw new Error('Plik nie zawiera obrazu ani wideo, które ffmpeg potrafi odczytać.');
  }

  const czas = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const wymiary = liniaWideo.match(/, (\d{1,5})x(\d{1,5})[,\s]/);
  const fps = liniaWideo.match(/([\d.]+) fps/) || liniaWideo.match(/([\d.]+) tbr/);
  const kodek = liniaWideo.match(/Video: (\w+)/);

  const info = {
    czasTrwania: null,
    szerokosc: null,
    wysokosc: null,
    fps: null,
    kodek: null
  };
  if (czas) {
    info.czasTrwania = Number(czas[1]) * 3600 + Number(czas[2]) * 60 + parseFloat(czas[3]);
  }
  if (wymiary) {
    info.szerokosc = Number(wymiary[1]);
    info.wysokosc = Number(wymiary[2]);
  }
  if (fps) {
    info.fps = parseFloat(fps[1]);
  }
  if (kodek) {
    info.kodek = kodek[1];
  }
  return info;
}

/**
 * Konwertuje plik na naklejkę WebM.
 * opcje.tryb: co zrobić z wideo dłuższym niż 3 s - 'trim' przycina, 'speed' przyspiesza.
 * opcje.dlugoscPetli: tylko GIF - docelowa długość pętli (do 3 s); animacja jest
 *   przyspieszana lub zwalniana tak, aby trwała dokładnie tyle. 0 = oryginalne tempo.
 * opcje.nazwaOryginalna: nazwa przesłanego pliku (do rozpoznania rozszerzenia).
 */
export async function konwertujNaNaklejke(wejscie, wyjscie, opcje = {}) {
  let tryb = 'trim';
  if (opcje.tryb === 'speed') {
    tryb = 'speed';
  }
  const rozszerzenie = path.extname(opcje.nazwaOryginalna || wejscie).toLowerCase();
  if (!ROZSZERZENIA_DOZWOLONE.includes(rozszerzenie)) {
    throw new Error('Nieobsługiwany typ pliku "' + rozszerzenie + '". Dozwolone: ' + ROZSZERZENIA_DOZWOLONE.join(', ') + '.');
  }
  const ffmpeg = await pobierzFfmpeg();
  const info = await zbadajPlik(wejscie);
  const statyczny = ROZSZERZENIA_STATYCZNE.includes(rozszerzenie) || KODEKI_STATYCZNE.includes(info.kodek);
  const gif = info.kodek === 'gif' || rozszerzenie === '.gif';

  let dlugoscPetli = null;
  const zadanaPetla = Number(opcje.dlugoscPetli);
  if (gif && !statyczny && zadanaPetla > 0 && info.czasTrwania) {
    dlugoscPetli = Math.min(Math.max(zadanaPetla, 0.1), LIMITY.maksCzas);
  }

  const filtry = [];
  let czasWyniku = null;
  if (!statyczny) {
    let czasZrodla = LIMITY.maksCzas;
    if (info.czasTrwania) {
      czasZrodla = info.czasTrwania;
    }

    if (dlugoscPetli) {
      filtry.push('setpts=PTS*' + (dlugoscPetli / czasZrodla).toFixed(6));
      filtry.push('fps=' + LIMITY.maksFps);
      czasWyniku = dlugoscPetli;
    } else if (tryb === 'speed' && czasZrodla > LIMITY.maksCzas) {
      // po przyspieszeniu fps rośnie, więc zawsze go ograniczamy
      filtry.push('setpts=PTS*' + ((LIMITY.maksCzas - 0.01) / czasZrodla).toFixed(6));
      filtry.push('fps=' + LIMITY.maksFps);
      czasWyniku = LIMITY.maksCzas;
    } else {
      czasWyniku = Math.min(czasZrodla, LIMITY.maksCzas);
      if (!info.fps || info.fps > LIMITY.maksFps) {
        filtry.push('fps=' + LIMITY.maksFps);
      }
    }
  }
  const bok = LIMITY.bok;
  filtry.push('scale=w=\'if(gte(iw,ih),' + bok + ',-2)\':h=\'if(gte(iw,ih),-2,' + bok + ')\':flags=lanczos');
  filtry.push('format=yuva420p');

  const argumenty = [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', wejscie,
    '-map', '0:v:0',
    '-vf', filtry.join(','),
    '-an', '-sn',
    '-map_metadata', '-1',
    '-metadata', 'comment=' + METADANE.komentarz,
    '-metadata', 'artist=' + METADANE.autor,
    '-metadata', 'author=' + METADANE.autor,
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p',
    '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1'
  ];
  if (statyczny) {
    argumenty.push('-frames:v', '1');
  } else {
    argumenty.push('-t', String(dlugoscPetli || LIMITY.maksCzas));
  }

  // Kolejne próby z coraz mocniejszą kompresją, aż plik zmieści się w 256 KB.
  const budzet = (LIMITY.maksBajty * 8 * 0.92) / Math.max(czasWyniku || 1, 0.5);
  let proby = [];
  if (statyczny) {
    proby = [20, 30, 40, 50, 63].map((crf) => ['-crf', String(crf), '-b:v', '0']);
  } else {
    proby = [[30, 1], [36, 0.85], [42, 0.7], [50, 0.5], [58, 0.35], [63, 0.22]].map((para) => {
      const bitrate = Math.floor((budzet * para[1]) / 1000);
      return ['-crf', String(para[0]), '-b:v', bitrate + 'k'];
    });
  }

  let bajty = 0;
  let liczbaProb = 0;
  for (const jakosc of proby) {
    liczbaProb++;
    const wynik = await uruchom(ffmpeg, [...argumenty, ...jakosc, '-f', 'webm', wyjscie]);
    if (wynik.kod !== 0) {
      throw new Error('ffmpeg zakończył się błędem:\n' + wynik.stderr.trim().slice(-2000));
    }
    bajty = (await stat(wyjscie)).size;
    if (bajty <= LIMITY.maksBajty) {
      break;
    }
  }

  const infoWyniku = await zbadajPlik(wyjscie);
  let ostrzezenie = null;
  if (bajty > LIMITY.maksBajty) {
    ostrzezenie = 'Plik ma ' + (bajty / 1024).toFixed(1) + ' KB, czyli więcej niż limit Telegrama 256 KB, mimo maksymalnej kompresji.';
  } else if (!statyczny && !dlugoscPetli && tryb === 'trim' && info.czasTrwania > LIMITY.maksCzas) {
    ostrzezenie = 'Animacja miała ' + info.czasTrwania.toFixed(2) + ' s, więc została przycięta do 3 s.';
  }

  let czasTrwania = 0;
  if (!statyczny) {
    czasTrwania = infoWyniku.czasTrwania || czasWyniku;
  }

  return {
    wyjscie,
    bajty,
    statyczny,
    szerokosc: infoWyniku.szerokosc,
    wysokosc: infoWyniku.wysokosc,
    czasTrwania,
    czasZrodla: info.czasTrwania,
    dlugoscPetli,
    liczbaProb,
    ostrzezenie
  };
}

// Tryb wiersza poleceń: node convert.js wejście [wyjście.webm] [--speed] [--loop=2]
async function cli() {
  const argumenty = process.argv.slice(2);
  let tryb = 'trim';
  if (argumenty.includes('--speed')) {
    tryb = 'speed';
  }
  let dlugoscPetli = 0;
  const argPetli = argumenty.find((arg) => arg.startsWith('--loop='));
  if (argPetli) {
    dlugoscPetli = parseFloat(argPetli.split('=')[1]) || 0;
  }
  const pliki = argumenty.filter((arg) => !arg.startsWith('--'));
  const wejscie = pliki[0];
  if (!wejscie) {
    console.error('Użycie: node convert.js <plik> [wynik.webm] [--speed] [--loop=1|2|3 (tylko GIF)]');
    process.exit(1);
  }
  let wyjscie = pliki[1];
  if (!wyjscie) {
    wyjscie = path.join(path.dirname(wejscie), path.parse(wejscie).name + '.webm');
  }

  try {
    const wynik = await konwertujNaNaklejke(wejscie, wyjscie, { tryb, dlugoscPetli });
    let opisCzasu = '1 klatka';
    if (!wynik.statyczny) {
      opisCzasu = wynik.czasTrwania.toFixed(2) + ' s';
    }
    console.log('✔ ' + wynik.wyjscie + '  ' + wynik.szerokosc + 'x' + wynik.wysokosc + '  ' + (wynik.bajty / 1024).toFixed(1) + ' KB  ' + opisCzasu);
    if (wynik.ostrzezenie) {
      console.warn('⚠ ' + wynik.ostrzezenie);
    }
  } catch (blad) {
    console.error('✖ ' + blad.message);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli();
}
