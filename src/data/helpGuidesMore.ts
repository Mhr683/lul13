import type { HelpGuide } from './helpGuides';

// More detailed guides (second round): every part of Admin → Store & AI Settings, the seller sign-up,
// and fuller step-by-step versions of guides that were too short. An id here replaces the same id in
// helpGuides.ts.

const SAVES_ITSELF = 'Is hisse ki tabdeeli likhte hi khud save ho jati hai (alag Save dabane ki zaroorat nahi). Tasalli ke liye neeche "Save All Settings" dabane mein bhi koi harj nahi.';

export const HELP_GUIDES_MORE: Record<string, HelpGuide> = {
  // =============================================================== ADMIN → SETTINGS (har hissa)
  'admin.tab.SETTINGS': {
    title: 'Store & AI Settings (poora naqsha)',
    what: 'Store ki saari bunyadi settings ek page par. Har hisse ke saath alag ? hai.',
    steps: [
      'Sidebar mein "Store & AI Settings" kholein.',
      'Sab se upar: Admins & Owner Login (kaun admin hai), phir Login security (Telegram code).',
      'Phir AI keys (backup Gemini keys), Home page texts, aur Backup & Restore.',
      '01: Store ka naam, tagline, logo, currency, mulk, support email, pata, dollar rate, tax.',
      '02: Pakistan ke andar delivery charges.',
      '03: Payment ke tareeqe: JazzCash / Easypaisa keys, Google Maps key, COD, NayaPay, Raast / bank.',
      '04: Bahar ke mulkon ki delivery (zones).',
      '05: Helpline / WhatsApp, aur Policies (Refund, Shipping, Terms, Privacy).',
      'Har hisse ke ? par click karke us ka poora tareeqa parhein.',
    ],
    tips: [
      'Zyada tar khane likhte hi khud save ho jate hain. Jin hisson ka apna Save button hai (Home page texts, JazzCash keys, Delivery zones, AI keys, Admins), wahan Save dabana zaroori hai.',
      'Kabhi bhi koi API key ya password aam khanon mein na likhein; sirf us ke apne "private" khane mein.',
    ],
  },
  'admin.settings.identity': {
    title: '01. Store ki pehchaan, currency aur tax',
    steps: [
      '"Store Legal Name": store ka sarkari / registered naam (receipt aur emails par aata hai).',
      '"Store Tagline": ek chhoti line, jaise "Quality Products & Reliable Delivery".',
      'Store logo: neeche logo wale hisse ka apna ? dekhein.',
      '"Store Base Currency": PKR rehne dein (saari qeematein PKR mein hain).',
      '"Secondary Display Currency": doosri currency jo saath dikhani ho (jaise USD); na chahiye to khali.',
      '"Merchant Operating Country": Pakistan (PK).',
      '"Support Email": customers ke liye email, jaise anokhashoppinghub@gmail.com.',
      '"Store Physical Address": dukaan / daftar ka pata (receipt aur Contact page par).',
      '"USD to PKR Rate": 1 dollar kitne rupay ka (bahar ke customers ki qeemat isi se banti hai). Mahine mein ek dafa update karein.',
      '"Domestic Sales Tax (%)": agar tax lena ho to %; warna 0.',
    ],
    tips: [SAVES_ITSELF],
  },
  'admin.settings.domesticShipping': {
    title: '02. Pakistan ke andar delivery charges',
    what: 'Customer ko checkout par delivery charge isi hisab se dikhta hai.',
    steps: [
      '"Base Shipping Fee": pehle (shamil) wazan tak ka charge, jaise 250.',
      '"Included Weight (kg)": base fee mein kitna wazan shamil hai, jaise 1 kg.',
      '"Additional Per Kg": har agle kg ka charge, jaise 120. (1.2 kg = 2 kg gina jata hai.)',
      '"Free Shipping Threshold": is raqam se bara order ho to delivery free, jaise 5000. Free na karni ho to 0.',
      'Misaal: 2.5 kg parcel = 250 + 2 × 120 = 490 rupay (agar order free wali raqam se kam ho).',
    ],
    tips: [SAVES_ITSELF, 'Jis seller ne product par apna delivery charge rakha ho, us ke product par us ka charge lagta hai.'],
  },
  'admin.settings.gateways': {
    title: '03. Payment ke tareeqe (khulasa)',
    steps: [
      'Abhi store Cash on Delivery aur bank / NayaPay / Raast transfer (TID ke saath) leta hai.',
      'Card / JazzCash / Easypaisa se online payment ke liye pehle us company ka merchant account kholein.',
      'Company jo keys de, woh sirf "JazzCash / Easypaisa merchant keys" wale private khane mein daalein.',
      'Neeche har tareeqe (Google Maps, COD, NayaPay, Raast) ka apna ? hai.',
    ],
    tips: ['Keys kabhi kisi aur khane mein na likhein: baqi settings har visitor parh sakta hai.'],
  },
  'admin.settings.paymentKeys': {
    title: 'JazzCash / Easypaisa merchant keys',
    what: 'Online payment ki khufiya keys; sirf server par mehfooz rehti hain.',
    steps: [
      'JazzCash ya Easypaisa ka merchant account kholein (un ki branch / website se).',
      'Woh aap ko Merchant ID, Password, Integrity Salt (JazzCash) ya Store ID, Hash Key (Easypaisa) dete hain.',
      'Har cheez us ke naam wale khane mein paste karein.',
      '"Save keys" dabayein. Khane ke saath "Saved" likha aa jayega.',
      'Koi key hatani ho to us ke saath "Remove".',
    ],
    tips: ['Khali chhoda khana purani saved key ko nahi mitata.', 'Saved key dobara kabhi screen par nahi dikhti.'],
  },
  'admin.settings.maps': {
    title: 'Google Maps API key',
    what: 'Checkout par naqsha, pata khud likhna aur GPS location ke liye.',
    steps: [
      'console.cloud.google.com par "Google Maps Platform" kholein.',
      '"Maps JavaScript API" aur "Places API" on karein.',
      '"Credentials" mein "Create credentials → API key" dabayein aur key copy karein.',
      'Key ko sirf apni website (anokhashopinghub.shop) ke liye mehdood (restrict) kar dein.',
      'Yahan "Google Maps API Key" mein paste karein.',
    ],
    tips: [
      SAVES_ITSELF,
      'Key khali ho to checkout par saada (free) naqsha dikhta hai aur customer pata khud likhta hai; order phir bhi ho jata hai. Upar "No key: simple map" likha aata hai.',
      'Google ka naqsha sirf us project par chalta hai jis par billing on ho.',
      'Google Maps ka istemal had se barh jaye to Google paise leta hai; restrict zaroor karein.',
    ],
  },
  'admin.settings.cod': {
    title: 'Cash on Delivery (COD)',
    steps: [
      'COD ka tick on rakhein (Pakistan ke andar).',
      '"Maximum COD Order": is se zyada raqam ki cheezon par COD nahi (jaise 5000). Customer pehle bank / Raast / NayaPay se pay kar ke TID likhta hai.',
      '"Minimum COD Order": is se kam raqam par COD nahi. Koi had na ho to 0.',
      'Raqam likh kar khane se bahar click karein (ya Enter), tab save hoti hai.',
    ],
    tips: [
      'Hisab poore bag ki cheezon ka hai, discount ke baad; delivery charge is mein nahi ginte. Theek utni hi raqam par COD chalta hai.',
      'Checkout, product ka page aur khud banne wali posts isi raqam par chalte hain. Product ki tafseel ki aakhri line, category pages aur Terms mein bhi raqam khud sahi likhi aati hai. Seller ne apne lafzon mein COD likha ho to woh khud badlega.',
      'Pehle dekh lein ke Raast / bank ya NayaPay ke khane bhare hue hain, warna bara order koi de nahi sakega.',
      'Jis number par 3 se zyada orders cancel hon, us par kuch din COD khud band ho jata hai.'],
  },
  'admin.settings.nayapay': {
    title: 'NayaPay wallet',
    steps: [
      'Tick laga kar "Active" karein.',
      '"NayaPay Account Title": account par jo naam hai.',
      '"Registered Mobile / ID": NayaPay number.',
      '"Payment Instructions": customer ke liye hidayat, jaise "Poori raqam bhej kar TID likhein".',
      'Customer paise bhej kar checkout par TID likhta hai; order "payment verification" mein aata hai.',
      'Apne NayaPay mein raqam check karke order ki payment "Approve" karein.',
    ],
    tips: [SAVES_ITSELF, 'Checkout par yeh tareeqa tab hi dikhta hai jab Active ho aur title + number bhare hon.'],
  },
  'admin.settings.walletQr': {
    title: 'JazzCash / Easypaisa QR',
    steps: [
      'JazzCash Business (ya Easypaisa) app mein apna QR kholein aur us ka screenshot le lein.',
      '"Upload QR" dabayein aur woh screenshot chunein.',
      '"Account title": wallet par jo naam hai. JazzCash / Easypaisa number bhi likh dein (zaroori nahi).',
      'Tick laga kar "Active" karein. Ab Pakistan ke customers ko checkout par "JazzCash / Easypaisa" dikhega.',
      'Customer QR scan karke poori raqam bhejta hai aur TID likhta hai; order "payment verification" mein aata hai.',
      'Apni JazzCash / Easypaisa app mein raqam aur TID check karein, phir order ki payment "Approve" karein.',
    ],
    tips: [
      SAVES_ITSELF,
      'Checkout par yeh tab hi dikhta hai jab Active ho aur QR ya number mojood ho.',
      'Raqam aane se pehle kabhi Approve na karein: sirf TID dekh kar nahi, apni app mein paise dekh kar.',
      'Raast QR har bank app se scan ho jata hai, is liye customer ke paas JazzCash hona zaroori nahi.',
    ],
  },
  'admin.settings.raast': {
    title: 'Raast / Bank transfer',
    steps: [
      'Tick laga kar "Active" karein.',
      '"Beneficiary Account Title": bank account par naam.',
      '"Bank Name": jaise Meezan Bank.',
      '"RAAST IBAN / Account Number": PK se shuru hone wala IBAN.',
      '"Transfer Instructions": customer ke liye hidayat.',
      'Customer transfer karke TID likhta hai; aap bank app mein check karke "Approve" karein.',
    ],
    tips: [SAVES_ITSELF, 'TID check kiye baghair kabhi payment approve na karein.'],
  },
  'admin.settings.saveAll': {
    title: 'Save All Settings',
    steps: ['Upar ki saari payment settings khud save ho chuki hoti hain.', 'Yeh button tasalli ke liye dobara save karta hai aur paigham dikhata hai.'],
  },
  'admin.helpline': {
    title: '05. Helpline aur WhatsApp',
    steps: [
      'Website ki AI chat (helpline): customer kisi bhi product ka poochhe (English, اردو ya Roman Urdu, galat spelling bhi) to AI store mein dhoond kar 2–3 behtareen products tasveer, qeemat aur link ke saath dikhati hai (pehle har seller ka ek, mumkin ho to 2–3 alag sellers). Qeemat hamesha store ki asli qeemat hoti hai. Aakhir mein website ka link aur "mazeed products dikhane ki ijazat nahi, maazrat" khud lag jata hai.',
      'AI ek larki ki tarah baat karti hai ("madad kar sakti hoon"). Har jawab ke neeche "🔊 Listen" se customer jawab female awaaz mein sun sakta hai (roz 400 tak nayi awaazein; ek jawab dobara sunna muft).',
      'AI kabhi doosri website, seller ka number ya store se bahar khareedne ka tareeqa nahi batati.',
      'AI ko pata hai ke store marketplace hai (bohat se sellers bechte hain): "aap kya bechte hain" par store ki asal categories aur products ki ginti batati hai (sellers ki ginti nahi), aur "main bhi bech sakta hoon?" par Seller Center ka link deti hai.',
      'Order ki halat: customer chat mein order number (ORD-123456) aur order wala phone number de to AI dono mila kar order ki halat, courier aur tracking number bata deti hai. Dono na milein to kuch nahi batati; ghalat koshishon ki had bhi hai.',
      'Insaan ki zaroorat (shikayat, toota / ghalat saamaan, refund, gussa, "insaan se baat"): AI customer ko helpline ka WhatsApp number aur "Message us on WhatsApp" button deti hai (wahan detail, tasveer ya voice bhejein, jawab 24 ghante mein), ya kehti hai ke apna WhatsApp number yahin likh dein. Chat Admin → Support mein "Needs a person: wajah" ke saath aati hai aur aap ko email jati hai.',
      'Customer apna WhatsApp number de to aap ko email aati hai: "📱 Reply on WhatsApp: 0300 ...". Number ya hare button par click karein, customer ki WhatsApp chat tayyar paigham ke saath khul jati hai. Admin → Support mein bhi chat ke upar "💬 WhatsApp 0300 ..." ka button hota hai. 24 ghante mein jawab dein; customer ko yahi bataya gaya hai.',
      'Customer voice bhi bhej sakta hai: chat mein 🎤 dabaye, bole (1 minute tak), phir ■ Send. AI awaaz sun kar likh deti hai (chat mein "🎤 ..." ki shakal mein, Admin → Support mein bhi yahi dikhta hai) aur usi tarah jawab deti hai; voice wale sawal ka jawab khud female awaaz mein bhi bajta hai. Recording kahin save nahi hoti.',
      '"WhatsApp Display Number": jaise dikhana ho, jaise +92 300 1234567.',
      '"WhatsApp Raw Number": sirf hindsay, 92 se shuru, + ke baghair (jaise 923001234567). WhatsApp ke button isi se chalte hain.',
      '"Helpline Email": customers ke sawal kahan aayen.',
      '"Phone / Helpline Number" aur "Operating Hours" (jaise 10am–8pm).',
      '"Head Office & Warehouse Address": Contact Us page par dikhne wala pata.',
      'Phone ya pata khali chhorein to Contact page aur footer par woh card dikhta hi nahi (koi farzi number/pata nahi aata).',
      'Yeh sab website ke chat, Contact page aur order ke baad "Confirm on WhatsApp" mein aata hai.',
    ],
    tips: [SAVES_ITSELF, 'Number ghalat hua to customers ke WhatsApp message ghalat jagah jayenge: ek dafa khud test karein.'],
  },
  'admin.policies': {
    title: 'Policies aur Contact page',
    steps: [
      '"Store WhatsApp Number": click-to-chat aur order confirm ke liye.',
      '"Contact Us Page Message": Contact page ke upar ki line.',
      'Contact page ke form ka paigham Notifications ke support inbox mein ticket ban kar aata hai. Customer ka phone ya email zaroor hota hai; sirf phone ho to jawab WhatsApp ya call se dein.',
      '"Refund & Return Policy": wapsi ke qawaid (jaise 7 din).',
      '"Shipping & Delivery Policy": delivery ka waqt aur courier.',
      '"Terms & Conditions" aur "Privacy Policy".',
      'Heading ke liye line ke shuru mein ###, bullet ke liye - likhein.',
      '"Save All Policies" ya "Save Policies & Legal Content" dabayein.',
    ],
    tips: ['Yeh pages website ke neeche (footer) se khulte hain; Google aur payment companies bhi inhein dekhti hain.'],
  },
  'admin.shipping': {
    title: '04. Bahar ke mulkon ki delivery (zones)',
    steps: [
      'Zone = mulkon ka group jin ka ek hi rate ho (jaise "Middle East": UAE, Saudi, Qatar).',
      'Zone ka naam likhein, "Add a country…" se mulk jorein.',
      '"Base fee": pehle kg tak; "Included kg"; "Per extra kg"; "Free above" (is se upar free).',
      'Courier aur delivery ka waqt likhein (jaise "DHL, 5–8 din").',
      'Customs: DAP = customer apne mulk mein duty deta hai; DDP = aap dete hain (fee mein shamil karein).',
      'Rates maloom na hon to "Fill recommended rates" dabayein.',
      '"Save zones" dabayein.',
      'Jis mulk ka zone na ho, wahan ka customer "manual quote" maang sakta hai (tick on ho to).',
    ],
  },
  'admin.storeTexts': {
    title: 'Home page texts aur "Become a seller" ad',
    steps: [
      '"Store ka naam": header aur emails mein.',
      '"Top announcement bar": sab se upar ki patti, jaise "Free delivery above PKR 5,000".',
      'Banner: chhoti line, bara heading, description, aur tasveer ka link (khali = pehle product ki tasveer).',
      '"Highlights": banner ke neeche ki baatein, | se alag, jaise Cash on Delivery|Easy Returns.',
      'Khali chhorein to store khud likhta hai: COD sirf physical products par, digital products ka instant download.',
      'Seller ad: title, text aur button ka naam; dikhana band ho to "Show the Become a seller ad" ka tick hata dein.',
      '"Seller app home page: offers": Seller app ke homepage par "Running right now" mein dikhne wali offers. Har line ek offer: "Offer ka naam | tafseel", jaise "Top seller of the month | Ek hafta home page par". "0% commission" aur "Free to join" khud dikhte hain (0% wale din Marketing & Growth se).',
      '"Delivery line on the product page": sach likhein, jaise "3–6 working days".',
      'About Us ka text.',
      '"Save texts" dabayein; foran store par aa jata hai.',
    ],
  },
  'admin.logo': {
    title: 'Store ka logo badalna',
    steps: [
      '"Store logo" mein tasveer chunein (PNG, transparent background behtar).',
      'Agar logo mein naam pehle se likha hai to "My logo already shows the store name" par tick lagayein.',
      'Wapis purana logo chahiye to "Use the original logo".',
    ],
    tips: ['Phone app ka icon is se nahi badalta; woh alag se badalna hota hai (mujhe naya logo bhejein).'],
  },
  'admin.backup': {
    title: 'Backup & Restore',
    what: 'Store ka data file mein rakhna, aur naye account mein wapis lana.',
    steps: [
      '"Download backup" dabayein: products (supplier data ke saath), categories, coupons aur settings ek file mein aa jate hain.',
      'File ko mehfooz jagah (Google Drive / email) rakhein.',
      'Naye Gmail / naye store par jana ho to wahan isi jagah "Restore from backup file" se woh file chunein.',
      'Restore beech mein ruk jaye to dobara chalayein; jo pehle aa chuka woh dobara likh diya jata hai.',
    ],
    tips: ['Orders aur customers ke accounts backup mein nahi hote.', 'Har hafte ek backup lein.'],
  },
  'admin.team': {
    title: 'Admins & Owner Login',
    steps: [
      'Naye admin ka email likhein aur role chunein:',
      '• Admin (sab kuch) • Order Manager (sirf orders) • Product Manager (sirf products) • Manager • Super Admin (admin bhi bana sakta hai).',
      'Add karein. Phir "Message" se us ko invite ka paigham "Copy" ya "WhatsApp par bhejein".',
      'Woh usi email se Admin page par account bana kar login kare; role khud mil jata hai.',
      'Kisi ko hatana ho to "Remove", role badalna ho to "Replace". Hatate ya role badalte hi agli hi request par naya hukm lagta hai (purana login bhi foran ruk jata hai); dobara login karwane ki zaroorat nahi.',
      'Har role sirf apne hisse tak pahunchta hai (server aur database dono yahi hukm mante hain):',
      '• Product Manager: products, categories, sawal, reviews. Orders, courier booking / label, support tickets, coupons, AI keys, sellers, wallet aur payouts nahi.',
      '• Order Manager: orders, returns, courier booking / label / courier settings, support tickets (Notifications). Products ya categories badalna, bulk import, AI keys, sellers aur wallet nahi.',
      '• Manager: products, orders, returns, coupons, reviews, sawal, notifications, growth. Settings, AI keys, sellers, wallet aur payouts nahi.',
      '• Admin aur Super Admin: sab kuch. Seller approve / suspend, payouts aur wallet ki tabdeeli sirf inhi ke paas.',
      'Kisi ka account band (disable) ya delete ho to us ka purana login foran kaam karna chhor deta hai, doosre server par bhi.',
      'Owner (malik) ka email badalna ho (sirf Super Admin): "New owner email" likh kar "Owner badlein".',
      'Malik ka Gmail account Admin aur Seller Center dono mein sirf "Sign in with Google" se khulta hai, password ya code se nahi. Ghalat tareeqe se aayein to login screen khud Google ka button dikhati hai.',
      'Phir store ki email mein "Yes, it\'s me" dabana hota hai. "Too many tries" likha aaye to screen par bacha hua waqt chalta hai; us ke baad dobara karein.',
    ],
    tips: [
      'Admin sirf tasdeeq-shuda (verified) email ko banaya ja sakta hai.',
      'Kam se kam do log Super Admin hon, taa ke ek ka account band ho to store band na ho.',
      'Kabhi "Could not check your access right now. Please try again." aaye to login ki jaanch thori der ke liye nahi ho saki: hifazat ke liye kaam rok diya jata hai. Thori der baad dobara koshish karein.',
    ],
  },
  'admin.loginSecurity': {
    title: 'Login security (Telegram code)',
    what: 'Admin login par ek code Telegram par aata hai: koi aur aap ka password jaan bhi le to login nahi kar sakta.',
    steps: [
      'Phone par Telegram install karein aur login karein.',
      '"Connect Telegram" dabayein.',
      'Telegram khulega: wahan "START" dabayein.',
      'Wapis is page par aayein; khud "connected" ho jata hai.',
      'Ab har naye device par admin login ke baad code Telegram par aayega.',
      'Telegram badalna ho to "Disconnect", phir dobara connect.',
    ],
  },
  'admin.aiKeys': {
    title: 'AI keys (backup Gemini keys)',
    what: 'Har muft key ki rozana had hai; kai keys = AI kabhi nahi rukta.',
    steps: [
      'Rangeen button "Create a free key" dabayein; Google AI Studio khul jata hai. (Poora tareeqa "How to get a key" khol kar parhein.)',
      'Ek Gmail se login karein (doosri Gmail ke liye upar daayein tasveer par click karke account badlein).',
      '"Create API key" dabayein; poochhe to "Create API key in new project".',
      'Nayi key ke saath wala COPY button dabayein (list mein chhupi / chhoti key copy na karein).',
      'Yahan box mein paste karein. Kai keys ek saath: har line par ek.',
      '"Add keys" dabayein. Har key check hoti hai aur nateeja neeche likha aata hai.',
      'List mein har key ke saath "ready" (hara) ya "limit used — resting" (peela).',
      'System khud pehchanta hai ke nayi key kisi pehle wali key ke project ki to nahi: ho to "NOT added" likh kar nahi lagata (ek project = ek had).',
      'Pehle se lagi keys ke liye "Check projects" dabayein: jo keys ek hi project ki hon woh peele dabbe mein aati hain, aur wahin har faltu key ka laal "Remove" button hota hai (pehli key rakhi jati hai).',
      'Kisi bhi key ko hatane ke liye list mein us ke saath laal "Remove" dabayein aur tasdeeq karein.',
      'Jis key ke saath "server key" likha ho woh server ki settings file (.env) mein hai; usay yahan se nahi hataya ja sakta.',
    ],
    tips: [
      'Google ki free had har PROJECT ki alag hoti hai. Isliye har key "Create API key in new project" se banayein: ek hi Gmail mein bhi alag project = alag had.',
      'Ek Gmail mein takreeban 10 project ban sakte hain; 3–4 Gmail kaafi hain.',
      'AI Studio ki list mein har key ke saath project ka naam dikhta hai: ek hi project ki kai keys ki had ek hoti hai.',
      '"not valid" aaye to key dobara copy karein; bilkul nayi key 1–2 minute baad chalti hai.',
      'Keys kisi ko na bhejein.',
    ],
  },

  // =============================================================== ADMIN: baqi hisse
  'admin.inboxTest': {
    title: 'Test message (AI jawab check karna)',
    steps: ['"Test Customer Message & AI Reply" kholein.', 'Namoona chunein ya khud naam, email aur sawal likhein.', 'Bhejein: AI ka jawab dikh jata hai, taa ke aap dekh saken ke customer ko kya jawab milega.'],
    tips: ['Test ka paigham inbox mein ticket ban jata hai; baad mein "Mark Resolved" kar dein.'],
  },
  'admin.sellerNotice': {
    title: 'Sellers ko notice / alert bhejna',
    steps: [
      '"Send to": sab sellers ya ek seller.',
      '"Type": Information, Warning, ya Urgent alert (Seller Center mein sab se upar laal patti).',
      'Title aur notice likhein (jaise "Eid ki chhuttiyon mein courier pickup band").',
      'Bhejein. Neeche "Sent notices" mein nazar aata hai.',
    ],
    tips: [
      'Kuch messages store khud bhejta hai, aap ko kuch nahi karna: approve hote hi khush aamdeed, pehla product lagne par mubarakbaad, aur account health 90 se neeche jaye to message + email (har 7 din, ya health 5 aur gire to dobara).',
      'Jo seller approve ho kar bhi product na lagaye, us ko har 10 din baad khud email jati hai (zyada se zyada 12 dafa). Yeh "Sent notices" mein seller ke naam ke saath dikhte hain.',
    ],
  },
  'admin.sellers.commission': {
    title: 'Commission (store ka hissa)',
    steps: [
      '"Default commission": har seller ki sale ka kitna % store ka (jaise 10).',
      'Save dabayein; naye orders par lagta hai.',
      'Kisi ek seller ka alag commission: us ke card mein "Commission %" badal kar save.',
    ],
    tips: [
      'Naye sellers ke liye 0% wala offer Marketing & Growth mein hai.',
      'Top Sellers inaam: har mahine ke top 3 sellers (orders × 10 + visitors) agle mahine store ke homepage par "Top Sellers" mein dikhte hain aur un ka commission khud kam hota hai: #1 par 2%, #2 aur #3 par 1% kam (0% se neeche nahi). Yeh har order par khud lagta hai; kuch set nahi karna.',
    ],
  },
  'admin.sellers.approve': {
    title: 'Naya seller approve karna',
    steps: [
      '"Pending" sellers kholein.',
      'Dukaan ka naam, malik, mobile, shehar, CNIC / documents aur payout ki maloomat check karein.',
      'Sab sahi ho to "Approve": seller ko email jati hai aur Vendor ID milta hai. Ek minute mein Seller Center mein khush aamdeed ka message bhi khud pohanch jata hai.',
      'Kuch ghalat ho to "Reject" aur wajah likhein (seller theek karke dobara bhej sakta hai).',
      'Baad mein qawaid todne par "Suspend".',
    ],
  },
  'admin.sellers.payout': {
    title: 'Seller ko payout dena',
    steps: [
      'Seller ki "Full report" kholein; tayyar kamai (delivered orders) dekhein.',
      'Us ke bank / wallet mein raqam bhejein (payout details report mein hain).',
      'Bhejne ke baad "Payment reference / TID" likh kar payout record karein.',
      'Seller ke Earnings mein payout nazar aa jata hai.',
    ],
  },
  'admin.growth.welcome': {
    title: 'Welcome discount (pehla order)',
    steps: ['Code (jaise WELCOME10), discount % aur zyada se zyada raqam likhein.', 'Naye visitor ko popup mein code dikhta hai; ek phone number par ek dafa.', '"Save these settings".'],
  },
  'admin.growth.refer': {
    title: 'Refer & Earn',
    steps: ['On karein aur reward ki raqam (PKR) likhein.', 'Customer ko My Account mein share link milta hai.', 'Dost ka pehla order deliver ho to customer ko credit milta hai, jo agle order par katta hai.', '"Save these settings".'],
  },
  'admin.growth.cartEmail': {
    title: 'Adhoore order ki email (abandoned cart)',
    steps: [
      'Customer checkout par email / phone likhta hai aur "reminder" wala tick laga rehta hai (pehle se laga hota hai).',
      'Woh order poora kiye baghair chala jaye to yahan list mein aata hai.',
      '"Send one reminder e-mail by itself" on ho to chuna hua waqt (jaise 1 hour) guzarne par usay khud ek email jati hai.',
      'Email mein us ke products, aaj ki qeemat aur "Finish my order" ka button hota hai. Button dabane par wahi products dobara us ke cart mein aa jate hain.',
      'Phone ho to "Send WhatsApp" se aap khud bhi yaad dila sakte hain; WhatsApp message mein bhi cart wapas laane wala link hota hai.',
    ],
    tips: [
      'Ek cart par sirf ek email, aur ek customer ko hafte mein ek se zyada nahi.',
      'Jo product band ho chuka ya stock khatam ho, woh email mein nahi aata.',
      'Customer email ke neeche "Do not email me cart reminders" dabaye to us ko phir kabhi cart ki email nahi jati.',
      'Order ho jaye to cart list se khud hat jata hai.',
    ],
  },
  'admin.growth.flash': {
    title: 'Flash deals (Anokhi Daily Deals)',
    steps: ['Product ka naam / SKU dhoondein.', 'Deal price aur waqt likhein.', '"Start deal": home page par countdown ke saath aata hai.', 'Pehle band karni ho to "End deal".'],
  },
  'admin.growth.campaign': {
    title: 'Festival zones (Eid, Black Friday...)',
    steps: [
      'Title (jaise "Eid Gifts Festival"), badge (jaise "EID SPECIAL") aur subtitle likhein.',
      'Shuru aur khatam ki tareekh chunein.',
      'Products: alfaaz (gift, perfume) aur / ya poori categories likhein; "Only products on sale" chahein to tick.',
      'Banner ki tasveer ka link (optional).',
      '"Active" tick karke "Save campaign". Home page par banner aur alag page ban jata hai.',
    ],
  },
  'admin.traffic.ads': {
    title: 'Ads & ROAS (ishtihar ka hisaab)',
    steps: [
      'Har channel (Facebook, Google, TikTok, organic) se kitne visitor aur order aaye.',
      'Spend = ad par kharcha; Revenue = un orders ki kamai; ROAS = kamai ÷ kharcha (2 se upar achha).',
      'Ad ke link ke aakhir mein utm_source / utm_campaign lagayein, taa ke order sahi ad ko gine.',
      '"How to connect the ad accounts" mein poora tareeqa hai.',
    ],
  },
  'admin.copilot': {
    title: 'AI Store Copilot',
    steps: ['Neeche se Copilot kholein.', 'Is page ke baare mein hukm ya sawal likhein, jaise "is hafte ke orders ka khulasa".', '"Run" dabayein. Bari tabdeeli se pehle tasdeeq maangi jati hai.'],
  },

  // =============================================================== SELLER: naya dhancha aur Dashboard
  'seller.tab.DASHBOARD': {
    title: 'Dashboard aur Seller Center ka naqsha',
    what: 'Aaj ka khulasa: bhejne wale orders, raste mein, payout ke liye tayyar raqam, stock aur Shop Coach.',
    steps: [
      'Laptop par: baayein taraf menu (sidebar) hai, groups mein: Overview (Dashboard, Traffic), Sales (Orders, Returns), Catalog (Products), Customers (Reviews, Questions, Messages), Finance (Earnings), Growth (AI Assistant), Account (Account settings, Seller rules).',
      'Mobile par: neeche patti mein Dashboard, Orders, Products, Messages; baqi sab "More" dabane par.',
      'Page refresh karein to wohi tab dobara khulta hai jis par aap thay.',
      'Upar ghanti (🔔) par laal number = store ke naye paigham; dabane se Messages khulta hai.',
      'Upar daayein apni dukaan ki tasveer dabayein: "View my shop", "Account settings", "Seller rules" aur "Logout".',
      'Dashboard ke 4 dabbe: "Orders to ship" (peela ho to bhejna baqi hai), "On the way", "Ready for payout", "Paid out so far". Kisi dabbe par click se us ka page khulta hai.',
      '"Running low": jin products ka stock 5 ya kam hai; waqt par barha dein.',
      'Us ke neeche tick laga ho to stock kam ya khatam hote hi aap ko Messages mein paigham aur e-mail aati hai, din mein zyada se zyada ek. Nahi chahiye to tick hata dein.',
      '"Shop Coach": dukaan ki sehat aur kya behtar karna hai; "Refresh" se nayi report.',
      'Laal point "Your free AI key is not added": "🔑 Add my free AI key" dabayein aur AI Assistant ke upar "My AI keys" mein muft key lagayein. Pehli dafa Seller Center kholne par bhi yahi qadam poochha jata hai ("Later" se 3 din baad dobara).',
      'Coach "products have no video" bataye to "✨ Self fix" dabayein: likhein kaisi video chahiye, AI aap ki tasveeron se video bana kar listing mein laga deta hai. Ya "Upload my own video" se apni video daalein.',
    ],
    tips: [
      'Har page ke upar us ka naam, ek line ka matlab aur rangeen ? hota hai.',
      'Roz ek dafa Dashboard zaroor dekhein taa ke koi order late na ho.',
      'Upar "Switched off by the store for now" likha aaye to woh kaam store ne filhal band kiye hain, is liye un ke button ya page nahi dikhte. Aap ka data mehfooz rehta hai. Sawal ho to Messages mein store ko likhein.',
    ],
  },
  'seller.tab.TRAFFIC': {
    title: 'Traffic (kitne log aap ki dukaan dekh rahe hain)',
    what: 'Aap ki dukaan par aane wale log, product views, cart, orders aur sales: din ba din graph ke saath, aur pichhle dor se muqabla.',
    steps: [
      'Menu mein Overview → "Traffic" kholein.',
      'Upar "Last 7 days", "Last 30 days" ya "Last 90 days" chunein.',
      '6 dabbe: Visitors (kitne alag log aaye), Shop page visits (dukaan ka page kitni dafa khula), Product views, Added to cart, Orders, Sales.',
      'Har dabbe ke neeche hara ▲ = pichhle utne hi dinon se zyada, laal ▼ = kam. Masalan "+24% vs previous 30 days".',
      'Kisi dabbe par click karein to neeche "Day by day" graph usi ka ban jata hai. Har dot ek din hai; dot dabayein to us din ki ginti upar likhi aati hai.',
      '"Where your visitors came from": WhatsApp, Facebook/Instagram/TikTok, Google, seedha link waghera se kitne log aaye.',
      '"Your most viewed products": kaun se products sab se zyada dekhe, cart mein daale aur beche gaye.',
      '"Seen a lot, opened rarely": yeh products screen par bohot dikhe magar kam khole gaye. Behtar main tasveer, saaf naam ya munasib qeemat lagayein.',
    ],
    tips: [
      'Visitor = jis ne aap ki dukaan ya aap ka koi product khola (ek shakhs din mein ek dafa gina jata hai).',
      'Visitors barhane ke liye apni dukaan ka link (/s/...) aur product links WhatsApp status, Facebook aur TikTok par share karein.',
      'Naye numbers kuch minute mein graph par aa jate hain.',
    ],
  },
  'seller.topSellers': {
    title: 'Top Sellers race (mahine ka muqabla)',
    what: 'Har mahine sab se zyada orders aur visitors lane wale 3 sellers ko inaam milta hai.',
    steps: [
      'Traffic tab ke upar "Top Sellers race" card mein aap ka is mahine ka number (#) aur points hain.',
      'Points: har order = 10 points, har visitor = 1 point (visitor = jis ne aap ki dukaan ya product khola; ek shakhs din mein ek dafa).',
      '"more points to reach the top 3" batata hai top 3 tak pohnchne ke liye kitne points (taqreeban kitne orders) chahiye.',
      'Mahina khatam hone par top 3 ka faisla hota hai (kam az kam 1 order zaroori).',
      'Inaam agle poore mahine: aap ki dukaan store ke homepage par "Top Sellers" mein, aur commission kam: #1 ko 2%, #2 aur #3 ko 1% kam.',
    ],
    tips: [
      'Sab se asaan tareeqa: apni dukaan ka link (/s/...) WhatsApp status, Facebook groups aur TikTok bio mein lagayein.',
      'Har product ka link bhi share karein; us se aane wala har shakhs aap ka visitor gina jata hai.',
    ],
  },
  'seller.traffic': {
    title: 'Traffic ke numbers ka matlab',
    what: 'Har number kahan se aata hai aur upar ya neeche jane ka matlab.',
    steps: [
      'Visitors: alag alag log jinhon ne aap ki dukaan ya products khole.',
      'Shop page visits: aap ki dukaan ka page kitni dafa khula.',
      'Product views: aap ke products ke page kitni dafa khule.',
      'Orders aur Sales: aap ki dukaan ke naye orders aur un ki raqam.',
      '"Visitors who ordered": 100 mein se kitne logon ne order kiya.',
    ],
    tips: ['Visitors barh rahe hon magar orders nahi, to qeemat, tasveerein aur description behtar karein.'],
  },
  'seller.tab.RULES': {
    title: 'Seller rules',
    what: 'Dukaan chalane ke qawaid. Inhein manna zaroori hai.',
    steps: [
      'Laptop par menu mein "Account → Seller rules"; mobile par "More → Seller rules"; ya upar apni tasveer wale menu se.',
      'Poore qawaid parhein.',
      'Qawaid badlen to Seller Center dobara manzoori maangta hai: qawaid ek band dabbe "Seller rules ... Read ▾" mein hote hain. Parhna ho to use dabayein (khul jata hai), phir "I have read these rules" par tick lagayein aur "Accept" dabayein.',
    ],
    tips: ['Qawaid todne par warning, phir account rok diya ja sakta hai.'],
  },

  'seller.tab.ORDERS': {
    title: 'Orders (order se delivery tak)',
    what: 'Har order ek card mein: upar number, status, payment aur raqam; beech mein customer, items aur paise; neeche agla qadam.',
    steps: [
      'Sab se upar "Parcel count" ke 6 dabbe: To ship, On the way, Coming back, Delivered, Returned, Cancelled (ginti aur raqam ke saath).',
      'Jis dabbe ko dabayein, neeche wohi orders khulte hain (chuna hua dabba ghere mein). Sab orders ke liye "All orders" dabayein.',
      'Raaste mein masla ho to "⚠️ Delivery problem?": attempt fail ya parcel wapis. Har card par "Parcel history" mein parcel ki har jagah likhi hoti hai.',
      'Card par order ka raasta: 8 dot (Order accepted → Start packing → Complete packing → Attach label → Ready for pickup → Hand over to courier → Out for delivery → Delivered). Khali (safed) dot = baaki, hara ✓ = ho gaya, peela ghera = agla kaam.',
      'Naya order: kuch poochhna ho to card ke "💬 Chat with ..." mein customer se poochhein, phir "✓ Accept order".',
      'Har kaam pura hone par agla dot ya neeche wala button dabayein. Customer ko har dafa update milti hai.',
      'Courier ke hawale: courier connected ho to "Book & ship"; warna courier chunein, tracking number likhein aur "Handed to courier".',
      'Raste mein: "Send tracking on WhatsApp", phir "🛵 Out for delivery" aur "✓ Delivered" (courier connected ho to khud ho jata hai).',
      'Kam istemal hone wale kaam "⋯ More" mein hain: parcel ki location likhna aur order cancel karna (laal).',
      'Customer ka number "📍 Ready for pickup" ke baad nazar aata hai (courier ke liye); us ko dabane se seedha call lagti hai. Order deliver hone par number phir chhup jata hai.',
      'Chat mein number, email ya link bhejna mana hai: aisa paigham jata hi nahi.',
      'Naya order ya customer ka message aaye to ghanti bajti hai (🔊 / 🔇 upar). Phone par bhi chahiye to "Turn on alerts" dabayein.',
    ],
    tips: [
      'Order confirm hone ke 48 ghante ke andar courier ko dena zaroori hai.',
      'Doosri app (Oshi, YourMart...) wale items jamni dabbe mein aate hain: "Copy order for supplier" se wahan order dein, phir "✓ Sent to supplier".',
      '"Your profit" = customer ki raqam − commission − supplier ki qeemat.',
    ],
  },
  'seller.order.csv': {
    title: 'Orders ki file (CSV)',
    what: 'Jo list khuli hai wohi orders ek file mein: Excel ya Google Sheets mein kholein.',
    steps: [
      'Upar "Parcel count" se list chunein (jaise Delivered), ya "All orders".',
      '"Download CSV" dabayein. File phone / computer ke Downloads mein aati hai.',
      'Har line ek order: number, tareekh, items, raqam, commission, aap ki kamai, lagat, courier aur tracking number.',
    ],
    tips: ['Customer ka naam, phone aur pata file mein nahi hota: yeh sirf order bhejne ke liye hai, file mein phailne ke liye nahi.'],
  },
  'seller.product.new': {
    title: 'Naya product daalna',
    steps: [
      'Products page par hara "New listing" dabayein.',
      'Pehle chunein aap kya bech rahe hain: Physical, Digital product, Software, Service, Wholesale, Rent, Print on demand ya Subscription (har ek ka apna icon). Har qisam ka form us ke hisaab se badal jata hai.',
      'Physical ke ilawa har qisam ke liye "… details" ka alag hissa aata hai (download link, service ke din, wholesale qeematein, kiraye ke din waghera).',
      'Form 7 hisson mein hai: 1 Basic information, 2 Photos & video, 3 Variants & deals, 4 Description, 5 Shipping & visibility, 6 More details, 7 Where you get it.',
      '1: listing ka naam, qeemat, stock, category aur brand (* wale zaroori).',
      '2: tasveerein (pehli tasveer main hoti hai) aur video.',
      '4: khud likhein ya "✨ Write description with AI".',
      '5: wazan.',
      'Neeche hamesha nazar aane wali patti: hara "Publish listing" store mein laga deta hai, "Save as draft" chhupa kar rakhta hai, "Cancel" se wapis.',
      'Kuch zaroori reh gaya ho to upar laal dabbe mein poori list aati hai: line dabayein, usi khane par pohanch jayenge.',
      'Store listing na le (jaise likhai mein phone number ho) to laal dabbe mein poori wajah likhi rehti hai. Brand wale product par invoice baqi ho to listing draft banti hai aur "Add the invoice" ka button aata hai.',
      'Listing lag jaye to "View in the store" se dekhein, share karein, ya "Add another" se agli shuru karein.',
    ],
    tips: [
      'Bade screen par saath mein "Listing quality" chalti hai: kitni mukammal hai, customer ko kaisi dikhegi, aur aap ko kya bachega. Phone par yeh form ke upar ek line mein hai.',
      'Beech mein chhorna pare to kaam isi phone / computer par mehfooz rehta hai: Products page par "Continue".',
     'Product list mein har card par stock ka rang: peela = 5 ya kam, laal = khatam.', 'Har khane ke saath ? mein us ki tafseel hai.'],
  },

  'seller.shopName': {
    title: 'Dukaan ka naam badalna',
    steps: [
      'Account settings → "Shop" kholein (menu mein "Account settings", ya upar apni tasveer → "Account settings").',
      '"Shop name" ke khane mein naya naam likhein.',
      'Hara "Change name" dabayein aur tasdeeq karein.',
      'Naya naam aap ke shop page aur sab products par lag jata hai. Purane orders par wahi naam rehta hai jis par order hua tha.',
    ],
    tips: [
      'Naam 3–50 akshar ka ho, aap ka apna (Samsung, Apple jaise brand ka naam nahi).',
      'Jo naam kisi aur dukaan ka ho woh nahi milta.',
      'Naam 30 din mein ek dafa badla ja sakta hai, taa ke customers pareshan na hon.',
    ],
  },
  'seller.tab.PROFILE': {
    title: 'Account settings (apne account ki poori setting)',
    what: 'Apni dukaan ke account ki har cheez yahan se khud badlein. Aath hisse hain; har hisse ka apna ? hai.',
    steps: [
      'Menu mein "Account → Account settings" (ya upar apni tasveer → "Account settings") kholein.',
      'Laptop par hisse baayein taraf hain, mobile par upar patti mein: patti ko side par khiskayein.',
      '"Shop": dukaan ka naam, tasveer, cover photo aur social media links. Tasveer: "Add picture / Change picture". Cover (upar wali chauri tasveer, 3:1): "Add cover / Change cover"; zaroori cheez beech mein rakhein, kinare kat sakte hain.',
      '"Business": malik ka naam, shanakhti number, business aur NTN.',
      '"Addresses & courier": pickup ka pata, wapsi ka pata aur aap ka courier.',
      '"Payout": woh bank / wallet jis par aap ki kamai aati hai.',
      '"Holiday": dukaan kuch din ke liye band karein.',
      '"Notifications": e-mail, ghanti aur chat ke khud jawab.',
      '"Login & security": password, login e-mail aur sab devices se logout.',
      '"Rules & closing": seller rules aur dukaan hamesha ke liye band karne ki darkhwast.',
    ],
    tips: [
      'Laal "Missing" = yeh cheez khali hai aur zaroori hai (jaise payout account).',
      'Peela nishan batata hai ke kuch chal raha hai: "Being checked", "Planned", "Closed now", "Asked".',
      'Ek hisse mein likha hua doosra hissa dekhne se gum nahi hota. Magar "Save" dabana zaroori hai.',
      'Yeh page sirf dukaan ka malik kholta hai, helper nahi.',
    ],
  },

  'seller.settings.business': {
    title: 'Business details (malik aur business ki maloomat)',
    what: 'Aap ka naam, CNIC / passport, business ka naam aur NTN. Customers ko yeh nazar nahi aata.',
    steps: [
      '"Change" dabayein.',
      'Sirf NTN / tax number badalna ho: likhein aur "Save". Foran save ho jata hai.',
      'Naam, shanakhti number ya business badalna ho: naya likhein, jo document maanga jaye uski saaf tasveer lagayein aur "Send to the store" dabayein.',
      'Store dekh kar manzoor karta hai. Tab tak purani maloomat hi chalti hai; jawab message mein aata hai.',
      'Irada badal jaye to "Take the request back" dabayein.',
    ],
    tips: [
      'Shanakhti number ka khana khali chhorein to purana hi rehta hai. Yahan sirf aakhri 4 hindse dikhte hain.',
      'Ek shanakhti number se ek hi dukaan ban sakti hai.',
      'Documents private rehte hain: sirf store ki team dekh sakti hai.',
      'Mulk badalna ho to store ko Messages mein likhein.',
    ],
  },

  'seller.settings.address': {
    title: 'Pickup aur wapsi ka pata',
    what: 'Courier kahan se parcel uthaye aur wapas aane wale parcel kahan aayein.',
    steps: [
      'Mobile, City aur Pickup address sahi likhein. Courier yahin se parcel uthata hai aur orders isi pate se bheje jate hain.',
      'Return address: "Same as my pickup address" par tick ho to wapsi bhi wahin aati hai. Kisi aur jagah (doosri dukaan, godam, ghar) mangwani ho to tick hata kar naam, phone, city aur poora pata likhein.',
      '"Save addresses" dabayein.',
      'Neeche "Your courier" mein woh courier chunein jo aap ke shehar se uthata hai.',
    ],
    tips: ['"Not saved yet" likha ho to abhi save nahi hua.', 'City badalne ke baad courier dobara dekh lein: har courier har shehar se nahi uthata.'],
  },

  'seller.settings.payout': {
    title: 'Payout account badalna',
    what: 'Woh bank ya wallet jis par store aap ki kamai bhejta hai.',
    steps: [
      '"Change account" dabayein (pehli dafa "Add account").',
      'Bank / wallet chunein, account title aur account number ya IBAN likhein. Pakistan ka IBAN PK se shuru hota hai aur 24 akshar ka hota hai.',
      '"Next: get a code by e-mail" dabayein. 6 hindson ka code aap ki login wali e-mail par aata hai.',
      'E-mail mein likha account dekh lein, phir code likhein aur "Change my payout account" dabayein.',
      'Tabdeeli ke baad e-mail aur message dono aate hain.',
    ],
    tips: [
      'Code 10 minute chalta hai aur sirf usi account ke liye hota hai jo e-mail mein likha hai.',
      'Code kisi ko na batayein. Store kabhi phone ya WhatsApp par code nahi poochta.',
      'Aap ne nahi badla magar e-mail aa gayi? "Login & security" → "Sign out on all devices" dabayein, password badlein aur store ko foran batayein.',
      'Yahan account ke sirf aakhri 4 hindse dikhte hain.',
    ],
  },

  'seller.settings.holiday': {
    title: 'Holiday (dukaan kuch din band karna)',
    what: 'Eid, safar ya bimari mein dukaan band karein. Dukaan apne waqt par khud khul jati hai.',
    steps: [
      '"First day closed" mein pehla band din aur "Open again on" mein khulne ka din chunein (ya "3 days", "1 week", "2 weeks" dabayein).',
      'Chahein to customers ke liye ek line likhein, jaise "Eid Mubarak! Jald wapas aayenge".',
      '"Close my shop now" dabayein. Baad ki tareekh ho to button "Plan the break" hota hai.',
      'Pehle kholna ho to "Open my shop now", din badalne hon to "Change days".',
    ],
    tips: [
      'Products website aur Google par rehte hain. Customer ko khulne ka din nazar aata hai aur tab tak order nahi hota.',
      'Aap ke stock ke number nahi badalte.',
      'Customer e-mail maang sakta hai: dukaan khulte hi usay khabar jati hai.',
      'Chhutti se pehle ke orders phir bhi waqt par bhejne hain.',
      'Zyada se zyada 60 din, aur 90 din pehle tak plan ho sakti hai.',
      'Line mein phone number, link ya e-mail likhna mana hai.',
    ],
  },

  'seller.settings.login': {
    title: 'Login & security (password, e-mail, devices)',
    what: 'Seller Center mein aap ka login: password aur e-mail badlein, ya har phone aur computer se ek saath logout karein.',
    steps: [
      'Password: "Change password" → purana, phir naya do dafa → "Save the new password". Phir naye password se login karein.',
      'Purana yaad nahi: "I forgot the present one: send me a link" dabayein aur e-mail ka link kholein.',
      'E-mail: "Change e-mail" → nayi e-mail aur password. Nayi e-mail par link aata hai; link kholne ke baad hi e-mail badalti hai.',
      'Phone gum ho jaye ya kisi aur ke computer par login reh jaye: "Sign out on all devices" → "Yes, sign out everywhere".',
    ],
    tips: [
      'Google se login karte hain to password Google account mein badalta hai. E-mail badalni ho to store ko likhein.',
      '"Code at every new login" store ki taraf se sab dukaanon ke liye hai.',
      'Password aisa rakhein jo kahin aur use na kiya ho.',
    ],
  },

  'seller.settings.close': {
    title: 'Dukaan hamesha ke liye band karna',
    what: 'Store ko darkhwast jati hai. Pehle orders, wapsi aur payout poore hote hain, phir dukaan band hoti hai.',
    steps: [
      'Sirf kuch din ki baat ho to "Holiday" use karein.',
      '"Ask the store to close my shop" dabayein, likha hua parhein, chahein to wajah likhein aur tick lagayein.',
      '"Send to the store" dabayein. Jawab "Messages" mein aata hai.',
      'Irada badal jaye to "Keep my shop" dabayein.',
    ],
    tips: ['Jab tak store jawab na de, dukaan pehle ki tarah chalti rehti hai.', 'Order aur payment ka record qanoon ke mutabiq store ke paas rehta hai.'],
  },

  'admin.seller.requests': {
    title: 'Seller ki darkhwast (business details, chhutti, dukaan band karna)',
    what: 'Seller apni Account settings se jo maangta hai woh yahan dikhta hai. Seller list mein bhi nishan lagta hai: "New details to check", "Closed until ...", "Asks to close".',
    steps: [
      '"The seller asks to change the business details": "Now" aur "New" ka muqabla karein aur neeche naye documents kholein.',
      'Sab theek ho to "Accept and save". Nayi maloomat save ho jati hai aur seller ko message jata hai.',
      'Ghalat ho to "Refuse with a reason" aur wajah likhein; seller yahi wajah parhta hai.',
      '"The seller asked to close this shop": pehle khule orders, wapsi aur payout poore karein, phir dukaan "Suspend" karein aur Seller Messages mein jawab dein.',
      'Payout ke saath "changed by the seller on ..." likha ho to agla payout bhejne se pehle naya account dekh lein.',
    ],
    tips: [
      'Payout account seller khud badalta hai, magar sirf us code se jo uski login e-mail par jata hai. Purana account bhi likha rehta hai (aakhri 4 hindse).',
      'Chhutti (Holiday) ke liye manzoori nahi chahiye: dukaan apne din par khud khul jati hai. Band karna ho to Control → "Holiday (close the shop for some days)".',
    ],
  },

  'seller.tab.QUESTIONS': {
    title: 'Questions (product ke baare mein sawal)',
    what: 'Customers product page par sawal poochhte hain; aap ka jawab sab ko nazar aata hai aur poochne wale ko khabar jati hai.',
    steps: [
      'Menu mein "Customers → Questions" kholein. Laal number = jawab ka intezar.',
      'Sawal ke neeche jawab likhein aur bhejein.',
      'Jawab foran product page par lag jata hai.',
      'Poochne wale customer ko app mein notice aata hai: "The seller answered your question" (usi phone par jis se sawal poocha tha).',
      'Agar customer ne email di thi ya woh login tha, to jawab email se bhi jata hai.',
    ],
    tips: ['Jaldi aur saaf jawab se sale barhti hai.', 'Qeemat, delivery ke din ya warranty ka ghalat wada na karein.'],
  },

  // =============================================================== SELLER: apni AI key
  'seller.aiKeys': {
    title: 'Meri AI keys (apna muft AI)',
    what: 'Apni Gmail ki muft Gemini key lagayein: aap ka AI Assistant, "Write with AI" aur Shop Coach pehle aap ki key se chalenge, kabhi intezar nahi.',
    steps: [
      'Seller Center mein "AI Assistant" tab kholein; sab se upar "My AI keys" ka hissa hai.',
      'Rangeen button "Create a free key" dabayein; Google AI Studio khul jata hai. (Poora tareeqa "How to get a key" khol kar parhein.)',
      'Apni Gmail se login karein.',
      '"Create API key" dabayein; poochhe to "Create API key in new project" chunein.',
      'Nayi key ke saath wala COPY button dabayein (list mein chhupi / chhoti key copy na karein).',
      'Wapis aa kar box mein paste karein aur "Add keys" dabayein. Key check ho kar list mein "ready" (hara) aa jati hai.',
      'Zyada AI chahiye to doosre project / Gmail ki aur keys bhi daal sakte hain (20 tak).',
    ],
    tips: [
      'Aap ki key sirf aap ki dukaan ke kaam aati hai; kisi ko nazar nahi aati, store bhi poori key nahi dekh sakta.',
      'Ek hi project ki doosri key nahi lagti (ek project = ek had). "Check projects" se pehle wali keys check karein.',
      'Apni key na ho to store roz sirf 3 AI kaam muft deta hai (video, description, AI Assistant). Woh khatam hon to "apni key lagayein" ki khidki aati hai; apni key se roz 150 AI kaam.',
      'Jab tak key nahi lagti, Shop Coach mein laal point "Your free AI key is not added" rehta hai. Health score par is ka koi asar nahi; bechna, orders aur payout bilkul waise hi chalte hain.',
      'Key lagane par store par aap ki dukaan ke page par "AI Powered Shop ✨" ka badge aa jata hai.',
      'Aap ki had khatam ho jaye to store ka AI chalta hai, jo kabhi busy ho sakta hai.',
      'Key hatani ho to list mein laal "Remove" dabayein.',
    ],
  },
  'seller.tab.AI': {
    title: 'AI Assistant (aap ka madadgar)',
    what: 'Apni dukaan ke baare mein AI se baat karein: orders, sales, descriptions, stock.',
    steps: [
      'AI Assistant tab kholein.',
      'Neeche box mein apna sawal likhein, jaise "kal ke orders dikhao" ya "kam stock wale products batao".',
      'Enter ya bhejne ka button dabayein. AI jawab dega.',
      'Agar AI koi tabdeeli (jaise description) tajweez kare to woh tab tak lagu nahi hoti jab tak aap "Apply" na dabayein.',
      'Nayi baat shuru karni ho to "New chat" dabayein.',
      'Behtar aur tez AI ke liye isi tab mein upar "My AI keys" mein apni muft Gemini key lagayein (us ka apna ? dekhein).',
      'Apni key ke baghair roz sirf 3 AI kaam muft hain; apni key se 150.',
    ],
    tips: [
      'AI sirf aap ki apni dukaan par kaam karta hai.',
      'Qeemat aur account settings AI kabhi khud nahi badalta.',
      'Tasveer ya file ke saath poochhein: box ke saath 📎 dabayein aur mobile / computer se tasveer, screenshot, PDF (jaise supplier ki invoice) ya CSV / text file chunein (ek sawal mein 3 tak, kul 7 MB). Phir sawal likh kar bhejein, jaise "is screenshot mein kya error hai?" ya "is tasveer se product ki description likh do".',
      'Computer par screenshot le kar seedha box mein Ctrl + V se bhi daal sakte hain.',
      'File sirf AI is ek jawab ke liye parhta hai; woh kahin save nahi hoti aur kisi aur ko nahi dikhti.',
      'AI hamesha store ke andar ka tareeqa batata hai. WhatsApp / phone par order lena, store se bahar bechna, ya doosri websites ke links: yeh AI nahi batata, kyunke store ke rules mein mana hai.',
    ],
  },

  // =============================================================== SELLER: registration aur baqi
  'seller.signup': {
    title: 'Seller banna (registration ke 4 qadam)',
    steps: [
      'Pehle mobile number SMS code se tasdeeq karein.',
      '1. Your shop: "selling as" (individual ya business), mulk, dukaan ka naam, poora naam (ID jaisa), mobile, shehar.',
      '2. Identity: CNIC / ID document ki tasveer, business ho to registered naam aur pata.',
      '3. Warehouse & payout: parcel kahan se jayega (mulk, shehar), aur paise kahan aayen. Pakistan mein: "Pakistani bank / wallet" (account number ya PK IBAN) ya Payoneer. SWIFT ki zaroorat nahi.',
      '4. Review & send: sab check karein, Seller rules parh kar bhej dein.',
      'Store team check karke approve karti hai; email aa jati hai.',
    ],
    tips: [
      'Aap ka likha hua is phone par save rehta hai; beech mein chhor kar baad mein poora kar sakte hain.',
      'ID aur bank ki maloomat sirf store team dekhti hai.',
      'NTN jaise bhi likhein chalega (masalan "1234567-8"). Pakistani IBAN PK + 22 harf/hindse hota hai; bank app se copy karein, spaces aur dash khud hat jate hain.',
    ],
  },
  'seller.product.status': {
    title: 'Status: Live ya Draft',
    steps: [
      'Naya product ya draft: neeche "Publish listing" se store mein lagta hai, "Save as draft" se chhupa rehta hai.',
      'Jo product pehle se store mein hai us par yahan "Live" ya "Draft (hidden)" chunein, phir "Save changes".',
      'Draft customer ko nazar nahi aata aur us ka order nahi ho sakta.',
    ],
  },
  'seller.product.keyfeatures': {
    title: 'Key features (khoobiyan)',
    steps: [
      'Har khoobi ALAG line par likhein (Enter daba kar nayi line).',
      'Misaal: "Bluetooth 5.4" / "30 ghante battery" / "Pani se mehfooz (IPX5)".',
      'Product page par har line ek bullet (•) ban kar dikhti hai.',
    ],
    tips: ['Sirf sach likhein; ghalat khoobi par return aata hai.'],
  },
  'seller.returns.reply': {
    title: 'Return par apna jawab',
    steps: [
      'Customer ki wajah aur tasveer dekhein.',
      'Box mein apni baat likhein: kya dispatch se pehle check kiya, packing ki photo hai, waghera.',
      'Bhejein. Store dono taraf dekh kar faisla karta hai ("Store decision").',
      'Galti courier ya customer ki ho to aap par jurmana nahi lagta.',
    ],
  },
  'seller.reviews.reply': {
    title: 'Review ka jawab',
    steps: ['Review ke neeche "Your public reply" mein jawab likhein.', 'Bhejein; product page par sab ko nazar aata hai.'],
    tips: ['Shukriya aur hal ki baat karein; behas na karein.'],
  },
  'seller.messages.new': {
    title: 'Store team se baat chit',
    steps: [
      'Store team aap ko message kare to woh Messages → Store / Admin mein aata hai (aur email par bhi).',
      'Us baat chit ko khol kar neeche jawab likh kar bhejein.',
      'Khud madad chahiye? Upar hara 🎧 "Help" dabayein: AI Assistant (foran jawab) ya WhatsApp seller support (24 ghante mein jawab).',
    ],
  },
  'seller.earnings.profit': {
    title: 'Profit report (asal munafa)',
    what: 'Chune hue dinon mein diye gaye orders ka poora hisaab: bikri se le kar aap ke haath mein bachne wale munafe tak.',
    steps: [
      'Upar se waqt chunein: This month, Last month, Last 30 days, This year, ya "Choose days" se apni tareekhein.',
      '"Sales" = deliver ho chuke orders ki qeemat (aap ki apni discount nikal kar). Raaste wale orders munafe mein nahi gine jate; un ki andazan kamai upar likhi hoti hai.',
      'Us mein se store ka commission, saaman ki lagat ("Cost of goods"), wapsi ke charges aur doosre charges nikalte hain. Aakhir mein "Your profit".',
      'Kisi product ki lagat likhi na ho to us ke saamne khana aata hai: ek piece ki lagat likh kar "Save" dabayein. Yeh number sirf aap aur store team dekhte hain, product par kuch nahi badalta.',
      '"Where your earning is now": kitni raqam mil chuki, kitni payout ke liye tayyar hai, kitni wapsi ke dinon mein ruki hai aur kitna cash aap ne khud liya.',
      '"Download CSV" se yehi hisaab Excel / Google Sheets ke liye file mein aa jata hai.',
    ],
    tips: [
      'Apne courier se bheje parcel ka courier bill store ko pata nahi hota: woh khud munafe se nikal lein.',
      'Lagat order ke waqt wali li jati hai. Order ke waqt likhi na ho to aaj wali lagat lagti hai, aur report yeh saaf likhti hai.',
    ],
  },
  'seller.earnings.payouts': {
    title: 'Payouts (aap ko kab aur kitna mila)',
    steps: [
      'Har payout ki tareekh, raqam aur reference (TID) yahan likha hota hai.',
      'TID se apne bank mein raqam match karein.',
      'Masla ho to Messages mein "Payout" chun kar shikayat bhejein.',
    ],
  },
  'seller.wallet': {
    title: 'Commission balance (udhaar aur advance)',
    what: 'Jab aap ya aap ka supplier (Oshi wagaira) COD parcel apne courier se bheje, customer ka cash aap ke paas aata hai. Delivery par store ka hissa (commission) is balance se kat-ta hai.',
    steps: [
      '"Deposit" dabayein. Store ka bank / Raast / NayaPay account dikhega; wahan paise bhejein.',
      'Bheji hui raqam, kis se bheja aur Transaction ID (TID) likhein.',
      'Transfer ki screenshot lagayein aur "Send for approval" dabayein.',
      'Store check kar ke approve karta hai; raqam aap ke balance mein jud jati hai aur aap ko notice aata hai.',
    ],
    tips: [
      'Udhaar Rs 1,000 tak pohnche to aap ki dukaan ke naye orders ruk jate hain, jab tak deposit approve na ho.',
      'Balance 5 din se zyada minus mein rahe to Rs 50 penalty lagti hai (har 5 din baad dobara).',
      'Advance jama karwa dein to udhaar nahi banta aur orders kabhi nahi rukte.',
      '"Book & ship" (store ka courier) wale order ka cash store wasool karta hai; un ka yahan kuch nahi katta.',
      'Apne courier wala parcel 10 din mein "Delivered" ya "wapas aa raha" na kiya jaye to khud delivered gina jata hai.',
    ],
  },
};
