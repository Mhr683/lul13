// The hidden recording window of the store's daily social video (server/dailyVideo.ts opens
// /video-render.html in a headless Chrome/Edge on the store's computer). It draws the same video as
// Seller Center's "Make my video" (services/videoRender.ts) and sends the recording back to the server.
import { FPS, RECORDS_MP4, SIZE, VOICE_START, cutOut, decodeVoice, drawFrame, recordVideo, soundOf, totalSeconds, type Frame, type Plan } from './services/videoRender';

const q = new URLSearchParams(location.search);
const api = `/api/daily-video/render/${encodeURIComponent(q.get('job') || '')}?k=${encodeURIComponent(q.get('k') || '')}`;

const send = async (body: Blob | ArrayBuffer, type: string, part = '') => {
  const up = await fetch(api + part, { method: 'POST', body, headers: { 'Content-Type': type } });
  if (!up.ok) throw new Error(`upload ${up.status}`);
};

/** Every picture on its own, without a clock: a slow computer needs longer, but loses nothing. The server joins them */
async function oneByOne(canvas: HTMLCanvasElement, frame: Frame, seconds: number, voice: AudioBuffer | null) {
  const ctx = canvas.getContext('2d')!;
  const count = Math.round(seconds * FPS);
  let pack: Blob[] = [];
  for (let n = 0; n < count; n++) {
    drawFrame(ctx, frame, n / FPS);
    pack.push(await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.92)));
    if (pack.length === 60 || n === count - 1) {
      await send(new Blob(pack), 'application/octet-stream', '&part=pictures');
      pack = [];
    }
  }
  await send(await soundOf(frame.plan, seconds, { music: true, voice }), 'audio/wav', `&part=sound&fps=${FPS}`);
}

async function run() {
  const r = await fetch(api);
  if (!r.ok) throw new Error(`job ${r.status}`);
  const input: { plan: Plan; shopName: string; pictures: string[]; voice?: string; voiceMime?: string; canJoin?: boolean } = await r.json();
  const pics = await Promise.all(input.pictures.map(async (u) => createImageBitmap(await (await fetch(u)).blob())));
  // the Urdu voice-over (if the server could make one): the video lasts at least as long as the voice
  let voice: AudioBuffer | null = null;
  if (input.voice) {
    const bytes = Uint8Array.from(atob(input.voice), (c) => c.charCodeAt(0));
    voice = await decodeVoice(bytes.buffer, input.voiceMime).catch(() => null);
  }
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  document.body.appendChild(canvas);
  const frame = { pics, plan: input.plan, shopName: input.shopName, cuts: pics.map((p) => cutOut(p)) };
  const seconds = Math.max(totalSeconds(input.plan), voice ? VOICE_START + voice.duration + 1.2 : 0);
  if (input.canJoin && !(window as any).MediaRecorder?.isTypeSupported?.(RECORDS_MP4)) return oneByOne(canvas, frame, seconds, voice);
  const { blob } = await recordVideo({ canvas, frame, seconds, music: true, voice });
  await send(blob, blob.type);
}

run().catch((err) => {
  fetch(`${api}&error=${encodeURIComponent(String(err?.message || err))}`, { method: 'POST' }).catch(() => {});
});
