// The daily video on a computer whose browser cannot record H.264 (the Linux server; Chrome and Edge on Windows can).
// Instagram, TikTok and iPhones take nothing else. A small server is also too slow to record a video while it plays:
// pictures get lost. So there the page draws every picture on its own, without a clock (src/videoRenderPage.ts), and
// ffmpeg (installed by deploy/oracle/setup.sh) joins them with the sound.
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';

const MOST_MS = 4 * 60_000;

function run(args: string[], most = MOST_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let said = '';
    child.stderr.on('data', (x) => (said = (said + x).slice(-1000)));
    const late = setTimeout(() => child.kill('SIGKILL'), most);
    child.on('error', (err) => {
      clearTimeout(late);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(late);
      code === 0 ? resolve() : reject(new Error(`ffmpeg: ${said.trim().split('\n').pop()?.slice(0, 200) || `ended with ${code}`}`));
    });
    try {
      // The store goes first
      if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      /* it runs at the usual priority */
    }
  });
}

/** Is ffmpeg on this computer? */
export const hasFfmpeg = () =>
  run(['-version'], 10_000).then(
    () => true,
    () => false,
  );

/** One MP4 (H.264 + AAC) out of the pictures (JPEGs one after another in one file, `fps` a second) and the sound (WAV) */
export async function joinVideo(picturesFile: string, fps: number, sound: Buffer): Promise<Buffer> {
  const wav = `${picturesFile}.wav`;
  const mp4 = `${picturesFile}.mp4`;
  try {
    await fs.promises.writeFile(wav, sound, { mode: 0o600 });
    await run([
      '-nostdin', '-y', '-loglevel', 'error', '-f', 'mjpeg', '-framerate', String(fps), '-i', picturesFile, '-i', wav,
      '-vf', 'scale=in_range=pc:out_range=tv', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', mp4,
    ]);
    return await fs.promises.readFile(mp4);
  } finally {
    await Promise.all([wav, mp4].map((f) => fs.promises.rm(f, { force: true }).catch(() => {})));
  }
}
