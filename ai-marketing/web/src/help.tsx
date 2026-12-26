// The "?" guides of the AI Marketing app: what each page is for and how to use it, in simple Roman Urdu
// (same style as the store admin's guides).
import React, { useEffect, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

type Guide = { title: string; what: string; steps: string[]; tips?: string[] };

export const GUIDES: Record<string, Guide> = {
  overview: {
    title: 'Overview',
    what: 'Ek nazar mein: is mahine kitni posts gayin, AI kitni dafa istemal hua, kitne accounts jure hain, aur background worker chal raha hai ya nahi.',
    steps: [
      '"Needs you" mein woh posts hain jin par aap ka kaam hai: Autopilot ki manzoori, ya TikTok / YouTube waghera par khud post karna.',
      '"Coming up" mein aane wali posts hain.',
      '"Automation worker" green "Running" hona chahiye. "Stopped" ho to laptop / server on karein.',
    ],
    tips: ['Upar peeli patti "Switched off by the owner" aaye to woh kaam dukaan ke malik ne band kiye hain: store ka Admin → "Control (on / off)" → AI Marketing. Wahan ON karne ke taqreeban aadhe minute baad yahan chal parte hain.'],
  },
  autopilot: {
    title: 'Autopilot (rozana khud-ba-khud posts)',
    what: 'Autopilot rozana khud posts banata hai: store ki AI video (shaam 3 baje banti hai, sirf us product ki jis ki kam az kam 8 tasveerein hon; pehle jaisi hi video) aur din mein 1 se 4 product posts. AI product chunta hai, tasveerein leta hai aur likhai likhta hai.',
    steps: [
      '"Autopilot on" ka switch on karein.',
      'Tareeqa chunein: "Manzoori ke baad" = har post pehle aap ke "Approve" ka intezar karegi (email bhi aati hai). "Poora automatic" = khud waqt par post ho jayegi.',
      'Rozana video ka waqt aur product posts ki tadaad aur waqt (Pakistan time) chunein.',
      'Accounts chunein (koi na chunein to sab jure hue accounts).',
      'AI ke liye hidayat likhein (zaban, andaaz, discount code waghera), phir "Save".',
      '"Aaj ki posts abhi banao" se isi waqt aaj ki posts ban jati hain.',
    ],
    tips: [
      'Ek product 30 din (ya jo aap rakhein) tak dobara post nahi hota.',
      'Sirf woh products chune jate hain jo Facebook ke qanoon ke mutabiq advertise ho sakte hain (stock mein, tasveer ke saath, brand copy nahi).',
      'TikTok / YouTube jaise "Assisted" accounts par post tayar ho kar aap ko notification aati hai: aap khud post kar ke "Posted" dabate hain.',
      'YouTube (Upload-Post) par sirf video jati hai; tasveer wali posts YouTube ko chhor kar baqi accounts par jati hain.',
      '"Daily video on YouTube (per week)": roz ki video hafte mein itni dafa YouTube par bhi jati hai (shuru mein 2). Baqi din sirf Facebook waghera par. Paid plan lein to "Every day" chun sakte hain.',
      '"Upload-Post uploads a month": aap ke Upload-Post plan ki mahana uploads (muft = 10). YouTube, Instagram waghera sab inhi mein se lete hain. Autopilot 1 aap ke liye bacha kar is se zyada kabhi plan nahi karta; hadd poori ho jaye to us mahine posts sirf Facebook par jati hain. Facebook is ginti mein nahi. Plan badlein to yahan nayi tadaad likhein.',
    ],
  },
  compose: {
    title: 'Create post (nayi post)',
    what: 'Ek post banayein aur ek hi click mein kai accounts par bhejein: abhi, baad mein, ya draft.',
    steps: [
      '1 · Store ka product dhoondein (us ki saari tasveerein, 10 tak, khud aa jati hain; jo na chahiye us par × dabayein), ya apni photo / video upload karein (mobile ya PC se).',
      'Chahein to "AI picture" mein likh kar nayi tasveer banwayein (har tasveer par AI ka kharcha hota hai).',
      '2 · AI ko hidayat likhein (jaise "Roman Urdu, chhoti, free delivery likho") aur "Write with AI" dabayein. Likhai khud bhi badal sakte hain.',
      '3 · Accounts chunein. "Auto" = khud post hoga, "Assisted" = aap ko tayar post milegi.',
      '4 · "Publish now", "Schedule" (din aur waqt) ya "Save draft".',
    ],
    tips: ['Qeemat aur link store se aate hain; AI apni taraf se offer ya dawai jaise daway nahi likhta.'],
  },
  calendar: {
    title: 'Calendar',
    what: 'Mahine ka calendar: kis din kaunsi post gayi ya jayegi.',
    steps: ['Teer (‹ ›) se mahina badlein.', 'Kisi post par click karein to us ki tafseel khulti hai.', 'Rang: neela = schedule, hara = post ho gayi, peela = aap ka kaam, laal = nakaam.'],
  },
  posts: {
    title: 'Posts',
    what: 'Saari posts ki list, status ke filter ke saath.',
    steps: ['Upar se filter chunein (Draft, Scheduled, Published...).', 'Post kholein: har account ka alag status, link aur likes / comments nazar aate hain.'],
  },
  post: {
    title: 'Post ki tafseel',
    what: 'Ek post: tasveerein, likhai, aur har account par kya hua.',
    steps: [
      '"Approve" (Autopilot drafts): post apne waqt par chali jayegi.',
      '"Publish now": isi waqt bhejein. "Cancel": jo abhi nahi gayi woh ruk jayegi.',
      '"Needs you" wale account par: tasveer / video download karein, "copy the text" dabayein, app kholein aur post karein, phir "Posted" dabayein.',
      'Nakaam ho to "Retry" dabayein (pehle wajah parh lein).',
    ],
  },
  accounts: {
    title: 'Social accounts',
    what: 'Aap ke social media accounts. "Automatic" accounts official API se khud post hote hain; "Assisted" accounts ke liye app post tayar kar ke aap ko yaad dilati hai.',
    steps: [
      'Facebook Page + Instagram: "Connect" se official tareeqe se jurte hain (password kabhi nahi).',
      'Tareeqa 1, poora automatic (Upload-Post): upload-post.com par account banayein (TikTok ke liye paid plan) → wahan "API keys" se key copy karein → yahan "Paste the API key" mein daal kar "Save key".',
      'Phir "Connect accounts" dabayein: Upload-Post ka safha khulega, wahan TikTok, YouTube, Instagram waghera unke apne login se jodein (password yahan kabhi nahi aata).',
      'Wapas aa kar "Refresh" dabayein: jude hue accounts list mein "Automatic (Upload-Post)" ban jate hain, aur Autopilot / posts un par khud jati hain.',
      'Tareeqa 2, aap ke login se (assisted): "Add (assisted)" dabayein, "Open / log in" se app khol kar khud login karein. Post tayar ho kar "Needs you" mein aati hai: khud post karein, ya Claude ko kahein "apps ka kaam karo", woh aap ke browser mein aap ki ijazat se post kar dega. Phir "Posted".',
      '"Check" se connection check hota hai (har 6 ghante khud bhi hota hai; kharabi par email aati hai).',
    ],
    tips: [
      'Instagram ke liye sab se behtar: "Instagram (direct)" → Connect. Facebook Page se jorna zaroori nahi, muft hai aur koi mahana hadd nahi. Instagram ko Professional banayein, Meta app → Use cases → Instagram API mein account ko "Instagram Tester" banayein (Instagram mein invite Accept karein), phir "Generate token" se token banayein aur yahan paste karein. Naye apps (Unified login) mein username ke neeche likha Instagram account ID bhi likhein.',
      'Threads ke liye: "Threads (direct)" → Connect. Muft, koi mahana hadd nahi. Pehle Threads app ek dafa Instagram account se kholein. Meta app → Use cases → "Access the Threads API" → Settings mein Threads profile ko "Threads Tester" banayein (threads.net → Settings → Account → Website permissions → Invites mein Accept), phir "User Token Generator" se token bana kar yahan paste karein. Threads par 500 harf aur sirf 1 hashtag chalta hai; app lambi post khud chhoti kar deti hai aur product link hamesha aakhir mein rehta hai.',
      'Pinterest ke liye: "Pinterest (direct)" → Connect. Muft. Pinterest Business account se developers.pinterest.com par apni app banayein, us mein "Redirect URI" wahi likhein jo yahan dikhaya gaya hai, phir App ID aur App secret key yahan daal kar Continue. Pinterest ka safha khulega: login karke Allow. Pins aap ki dukaan ke naam wale board par jati hain. Public pins ke liye Pinterest se app ki "Standard access" manzoor honi zaroori hai.',
      'Instagram direct jur jaye to Autopilot Upload-Post wala Instagram istemal nahi karta, is liye Upload-Post ke uploads YouTube ke liye bachte hain.',
      'YouTube par sirf video jati hai; sirf tasveeron wali post YouTube par nahi jati.',
      'Koi post do dafa nahi jati: Upload-Post ki har post ka number pehle mehfooz hota hai, dobara koshish se pehle us ka haal poocha jata hai.',
      'Upload-Post ki key hata dein to us ke accounts "Assisted" ho jate hain.',
    ],
  },
  products: {
    title: 'Store products',
    what: 'Store ke products: naam, tasveerein, video, qeemat, discount aur link (sirf parhne ke liye, store mein kuch nahi badalta).',
    steps: ['Product ki tasveer ya naam par click karein: poori detail khulti hai (saari tasveerein, video, qeemat, tafseel, store ka link).', 'Dhoondein, phir "Create post" dabayein.', '"Only products that may be advertised" on rakhein taake mana products na aayein.'],
  },
  media: {
    title: 'Media library',
    what: 'Saari tasveerein aur videos jo posts mein lagin: upload, store ki tasveerein, AI ki tasveerein.',
    steps: ['Kisi tasveer par click kar ke poori size mein dekhein ya download karein.'],
  },
  analytics: {
    title: 'Analytics',
    what: 'Kitni posts gayin aur un par likes, comments, shares (Facebook / Instagram se, post ke 1 ghanta aur 1 din baad).',
    steps: ['Upar se 7, 30 ya 90 din chunein.', '"Best posts" se pata chalta hai kaunsi cheez zyada pasand hui.'],
  },
  jobs: {
    title: 'Automation',
    what: 'Background ke kaam (post bhejna, stats, account check, Autopilot). Yeh server par chalte hain, chahe yeh page band ho.',
    steps: ['"Paused" = aap ka kaam chahiye (notification dekhein).', '"Failed" = koshishen khatam; wajah "Last error" mein.', 'Nakaam kaam khud 1, 4, 9, 16 minute baad dobara koshish karte hain.'],
  },
  activity: { title: 'Activity log', what: 'Kis ne (ya Autopilot / worker ne) kab kya kiya. Hifazat aur hisaab ke liye.', steps: ['Sab se naya upar.'] },
  notifications: {
    title: 'Notifications',
    what: 'App ke paigham: manzoori chahiye, login khatam, post nakaam, Autopilot ne posts banayin. Zaroori wale email par bhi aate hain.',
    steps: ['Paigham par click karein to mutalliqa post ya page khulta hai.'],
  },
  settings: {
    title: 'Settings & team',
    what: 'AI ki hamesha ki hidayat, plan aur istemal, team, aur apna naam / logo (white-label).',
    steps: [
      '"AI standing instructions": jo har AI likhai mein maani jaye (zaban, phone number, mana alfaaz).',
      'Team: email likh kar role chunein (Admin, Editor, Viewer) aur "Invite". Woh usi email se Google sign-in karein.',
      'Editor posts bana sakta hai; Viewer sirf dekh sakta hai; Admin accounts aur settings bhi badal sakta hai.',
    ],
  },
  admin: {
    title: 'Super Admin',
    what: 'Poore platform ka control (aage doosre businesses ko yeh app bechne ke liye): har business ka workspace, plan, worker aur queue.',
    steps: ['"New business workspace": naam, owner ka email aur plan likh kar banayein.', 'Plan badalne ya workspace band (Suspend) karne ke liye table istemal karein.'],
    tips: ['Online payment abhi nahi jura; plan haath se lagta hai.'],
  },
};

export const HelpDot: React.FC<{ id: string }> = ({ id }) => {
  const [open, setOpen] = useState(false);
  const g = GUIDES[id];
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open]);
  if (!g) return null;
  return (
    <>
      <button
        type="button"
        aria-label={`Help: ${g.title}`}
        title="Madad"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white align-middle hover:bg-blue-700"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3" onClick={() => setOpen(false)}>
          <div className="card w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 text-left" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-2">
              <h3 className="text-lg font-extrabold">{g.title}</h3>
              <button className="btn btn-soft !p-1.5" onClick={() => setOpen(false)} aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-stone-700 mb-3">{g.what}</p>
            <ol className="space-y-2 mb-3">
              {g.steps.map((s, i) => (
                <li key={i} className="flex gap-2.5 text-sm">
                  <span className="shrink-0 w-5 h-5 rounded-full bg-[#141413] text-white text-[11px] font-bold flex items-center justify-center mt-0.5">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            {g.tips?.length ? (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm space-y-1">
                {g.tips.map((t, i) => (
                  <div key={i}>💡 {t}</div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
};
