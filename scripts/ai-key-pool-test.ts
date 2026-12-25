// The pool of Gemini keys (server/aiFallback.ts) with made-up keys and answers; asks nobody on the internet.
//   npx tsx scripts/ai-key-pool-test.ts
import { withKeyPool, aiKeyStatus } from '../server/aiFallback';

const limit = () => Object.assign(new Error('{"error":{"code":429,"message":"You exceeded your current quota, limit: 0","status":"RESOURCE_EXHAUSTED"}}'), { status: 429 });
const wrongKey = () => Object.assign(new Error('{"error":{"code":401,"message":"API key not valid. Please pass a valid API key."}}'), { status: 401 });
const busy = () => Object.assign(new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}'), { status: 503 });
const bad = () => Object.assign(new Error('{"error":{"code":400,"message":"Aspect ratio is not enabled for this model"}}'), { status: 400 });

let faults = 0;
let run = 0;
const check = (name: string, ok: boolean, seen = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${seen})`}`);
};
/** Fresh keys each time (the pool knows a key by its last 6 characters), so no test sees the resting keys of the one before */
const pool = (answers: Array<(model: string) => any>) => {
  run++;
  const asked: string[] = [];
  const keys = answers.map((_, i) => `made-up-key-r${run}k${i}x`);
  const clients = answers.map((answer, i) => ({
    key: keys[i],
    client: { models: { generateContent: async (p: any) => (asked.push(`${i}:${p.model}`), answer(p.model)) } } as any,
  }));
  return { ai: withKeyPool(clients), asked, keys };
};
const fail = (e: () => Error) => () => { throw e(); };
const result = async (p: Promise<any>) => p.then((r) => `answer ${r.text}`, (e) => `error ${e.message}`);
const IMAGE = { config: { responseModalities: ['IMAGE'] } };

{
  const t = pool([fail(limit), fail(limit), fail(wrongKey)]);
  const r = await result(t.ai.models.generateContent({ model: 'pic-model', ...IMAGE } as any));
  check('picture: a wrong last key does not hide "limit"', /quota/.test(r), r);
  check('picture: every key asked once, only with the picture model', t.asked.join() === '0:pic-model,1:pic-model,2:pic-model', t.asked.join());
  t.asked.length = 0;
  const again = await result(t.ai.models.generateContent({ model: 'pic-model', ...IMAGE } as any));
  check('picture, second press: still "limit", never a text model', /quota/.test(again) && t.asked.every((a) => a.endsWith(':pic-model')), `${again} ${t.asked.join()}`);
}
{
  const t = pool([fail(wrongKey), fail(wrongKey)]);
  const r = await result(t.ai.models.generateContent({ model: 'pic-model', ...IMAGE } as any));
  check('only wrong keys: says "not valid"', /not valid/.test(r), r);
}
{
  const t = pool([fail(busy), () => ({ text: 'voice' })]);
  const r = await result(t.ai.models.generateContent({ model: 'voice-model', config: { responseModalities: ['AUDIO'] } } as any));
  check('voice: model busy on the first key, the second key answers', r === 'answer voice' && t.asked.join() === '0:voice-model,1:voice-model', `${r} ${t.asked.join()}`);
}
{
  const t = pool([fail(bad), () => ({ text: 'no' })]);
  const r = await result(t.ai.models.generateContent({ model: 'pic-model-2', ...IMAGE } as any));
  check('a real mistake in the question is told at once', /Aspect ratio/.test(r) && t.asked.length === 1, `${r} ${t.asked.join()}`);
}
{
  const t = pool([(m) => { if (m === 'gemini-3.8-flash') throw busy(); return { text: m }; }]);
  const r = await result(t.ai.models.generateContent({ model: 'gemini-3.8-flash' } as any));
  check('text: a busy model, the next model answers (as before)', r === 'answer gemini-3.6-flash', r);
}
{
  const t = pool([fail(limit), () => ({ text: 'second key' })]);
  const r = await result(t.ai.models.generateContent({ model: 'gemini-3.5-flash' } as any));
  check('text: first key used up, the second key answers (as before)', r === 'answer second key', r);
  check('text: the good key is marked as used', Boolean(aiKeyStatus(t.keys)[1].lastOkAt), JSON.stringify(aiKeyStatus(t.keys)));
}
{
  const t = pool([fail(limit), fail(wrongKey)]);
  const r = await result(t.ai.models.generateContent({ model: 'gemini-3.5-flash-lite' } as any));
  check('text: nothing left, the limit is the reason', /quota/.test(r), r);
}
console.log(faults ? `${faults} WRONG` : 'ALL OK');
process.exit(faults ? 1 : 0);