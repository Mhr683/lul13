// Upload-Post publishing against a local stand-in server (no real account, nothing is posted):
//   1. a video post goes out once and its link comes back after the background status check
//   2. the same request tried again (worker restart / retry) is NOT sent a second time
//   3. an expired login on the platform becomes "Needs you"; a picture-only post to YouTube is refused
// Run: node --import tsx ai-marketing/scripts/uploadpost-test.ts
import http from 'node:http';

const uploads: { path: string; fields: Record<string, string[]>; idem: string }[] = [];
const requests = new Map<string, { platform: string; fail?: string; checks: number }>();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== 'Apikey test-key-1234567890abcdef') return send(401, { success: false, message: 'Invalid API key' });
  if (url.pathname === '/api/uploadposts/status') {
    const r = requests.get(String(url.searchParams.get('request_id')));
    if (!r) return send(404, { success: false, status: 'not_found' });
    r.checks++;
    if (r.checks < 2) return send(200, { status: 'in_progress', results: [] });
    if (r.fail) return send(200, { status: 'failed', results: [{ platform: r.platform, success: false, error: r.fail }] });
    return send(200, { status: 'completed', results: [{ platform: r.platform, success: true, url: `https://example.com/${r.platform}/123`, post_id: '123' }] });
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/upload')) {
    const form = await new Request('http://x', { method: 'POST', headers: req.headers as any, body: req as any, duplex: 'half' } as any).formData();
    const fields: Record<string, string[]> = {};
    form.forEach((v, k) => (fields[k] = [...(fields[k] || []), String(v)]));
    uploads.push({ path: url.pathname, fields, idem: String(req.headers['idempotency-key'] || '') });
    const id = fields.request_id[0];
    requests.set(id, { platform: fields['platform[]'][0], fail: fields.title?.[0]?.includes('EXPIRE') ? 'Access token expired, reauth required' : undefined, checks: 0 });
    return send(200, { success: true, message: 'Upload initiated successfully in background.', request_id: id, total_platforms: 1 });
  }
  send(404, { success: false, message: 'no route' });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
process.env.UPLOADPOST_BASE = `http://127.0.0.1:${(server.address() as any).port}`;
const { publishUploadPost } = await import('../server/uploadpost');
const { NeedsUser, Permanent } = await import('../server/queue');

const secret = { upKey: 'test-key-1234567890abcdef', upUser: 'anokha-test' };
const video = { id: 'm1', kind: 'VIDEO', file: null, url: 'https://anokhashopinghub.shop/media/x.mp4' } as any;
const pic = { id: 'm2', kind: 'IMAGE', file: null, url: 'https://anokhashopinghub.shop/media/x.jpg' } as any;
let ok = true;
const check = (name: string, pass: boolean, detail = '') => {
  ok &&= pass;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —  ${detail}` : ''}`);
};

const r1 = await publishUploadPost('TIKTOK', 'TikTok', secret, { caption: 'New watch\nBest price', link: 'https://anokhashopinghub.shop/p/1', media: [video], requestId: 'tgt1-a' });
const u = uploads[0];
check(
  'Video to TikTok: sent once, link returned',
  uploads.length === 1 && r1.url === 'https://example.com/tiktok/123' && u.path === '/api/upload' && u.fields.video[0] === video.url && u.fields.privacy_level[0] === 'PUBLIC_TO_EVERYONE' && u.idem === 'tgt1-a' && u.fields.user[0] === 'anokha-test',
  `uploads ${uploads.length}, url ${r1.url}`
);
const r2 = await publishUploadPost('TIKTOK', 'TikTok', secret, { caption: 'New watch', link: null, media: [video], requestId: 'tgt1-a' });
check('Same request again (retry/restart): not sent twice', uploads.length === 1 && r2.url === r1.url, `uploads ${uploads.length}`);

await publishUploadPost('YOUTUBE', 'YouTube', secret, { caption: 'A very long first line for the YouTube title '.repeat(4), link: null, media: [video], requestId: 'tgt2-a' });
const y = uploads[1];
check('YouTube: title max 100, public', y.fields.youtube_title[0].length <= 100 && y.fields.privacyStatus[0] === 'public');

await publishUploadPost('INSTAGRAM', 'Instagram', secret, { caption: 'Pics', link: null, media: [pic, pic], requestId: 'tgt3-a' });
check('Pictures to Instagram: photos endpoint, 2 photos', uploads[2].path === '/api/upload_photos' && uploads[2].fields['photos[]'].length === 2);

let e1: any = null;
await publishUploadPost('TIKTOK', 'TikTok', secret, { caption: 'EXPIRE test', link: null, media: [video], requestId: 'tgt4-a' }).catch((e) => (e1 = e));
check('Expired platform login → Needs you', e1 instanceof NeedsUser, e1?.message);

let e2: any = null;
await publishUploadPost('YOUTUBE', 'YouTube', secret, { caption: 'only pics', link: null, media: [pic], requestId: 'tgt5-a' }).catch((e) => (e2 = e));
check('Pictures only to YouTube → refused (needs a video)', e2 instanceof Permanent);

let e3: any = null;
await publishUploadPost('TIKTOK', 'TikTok', { ...secret, upKey: 'wrong-key-0000000000000000' }, { caption: 'x', link: null, media: [video], requestId: 'tgt6-a' }).catch((e) => (e3 = e));
check('Wrong API key → Needs you (check the key)', e3 instanceof NeedsUser, e3?.message);

server.close();
console.log(ok ? '\nAll Upload-Post tests passed.' : '\nSome Upload-Post tests FAILED.');
process.exit(ok ? 0 : 1);
