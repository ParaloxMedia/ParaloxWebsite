// Lead generation: the Business Check (/business-check) and the project enquiry
// (/start-project). Public: no prices here. Budgets are only compared with the rate
// card on the server (functions/_lib/leadgen.js), with the prices set in the portal.

/* ---------- Business Check: swipe right = yes, left = no ---------- */

export const CHECK_AREAS = {
  brand: 'Brand',
  website: 'Website & search',
  content: 'Content & media',
  growth: 'Marketing & numbers',
  ai: 'AI & automation',
};

// Asked first, with taps, so the questions and the advice fit the business.
export const BUSINESS_TYPES = {
  restaurant: { label: 'Restaurant or café', noun: 'restaurant', icon: 'food' },
  retail: { label: 'Shop or showroom', noun: 'shop', icon: 'shop' },
  ecommerce: { label: 'Online store', noun: 'online store', icon: 'cart' },
  services: { label: 'Services or agency', noun: 'business', icon: 'case' },
  realestate: { label: 'Real estate or construction', noun: 'business', icon: 'house' },
  education: { label: 'Education or training', noun: 'institute', icon: 'cap' },
  health: { label: 'Health, beauty or wellness', noun: 'business', icon: 'heart' },
  b2b: { label: 'B2B, manufacturing or trade', noun: 'company', icon: 'factory' },
  other: { label: 'Something else', noun: 'business', icon: 'dots' },
};
export const TEAM_SIZES = { solo: 'Just me', small: '2–10 people', mid: '11–50 people', large: 'Over 50 people' };

// q: the statement (by: wording for some business types). impact 1-3: how much the gap
// costs. label: the strength when the answer is yes. why: why it matters. tip: a free fix
// they can do this week. paralox: how we fix it properly. fix: the service (SERVICES key).
export const CHECK_QUESTIONS = [
  {
    id: 'identity', area: 'brand', impact: 1, fix: 'branding', label: 'Consistent brand look',
    q: 'Our logo, colours and fonts look the same everywhere: social media, website, shop and print.',
    why: 'A consistent look makes a business look established, and people trust what they recognise.',
    tip: 'Pick one logo file, two colours and one font, and use only those on your next 10 posts.',
    paralox: 'A complete brand kit with ready-made templates, so every post and print looks like you.',
  },
  {
    id: 'different', area: 'brand', impact: 2, fix: 'branding', label: 'A clear reason to choose you',
    q: 'Customers can say in one sentence why they choose us over others.',
    why: 'When customers can’t say why you’re different, they compare you on price alone.',
    tip: 'Ask five recent customers why they chose you, and use their exact words in your bio and ads.',
    paralox: 'A short positioning workshop, turned into your tagline, key messages and brand story.',
  },
  {
    id: 'google', area: 'website', impact: 3, fix: 'website', label: 'Strong on Google',
    q: 'When people search our name on Google, they see our profile with photos and recent reviews.',
    why: 'Most people check Google before they call, visit or buy. An empty profile sends them to the next result.',
    tip: 'Claim your Google Business Profile, add 10 photos, and ask your last 5 happy customers for a review.',
    paralox: 'We set up and optimise your Google profile and build a site that ranks for what you sell.',
  },
  {
    id: 'mobile', area: 'website', impact: 2, fix: 'website', label: 'Fast mobile website',
    q: 'Our website loads fast and is easy to use on a phone.',
    why: 'Most visitors arrive on a phone. A slow or clumsy site sends them straight back to Google.',
    tip: 'Open your site on your phone on mobile data. If it takes over 3 seconds, list what feels slow.',
    paralox: 'A fast, mobile-first website that your team can update without a developer.',
  },
  {
    id: 'buy', area: 'website', impact: 3, fix: 'website', label: 'Easy to buy from',
    q: 'Customers can book, order or get a quote online without calling us.',
    by: {
      restaurant: 'Customers can order or book a table online without calling us.',
      retail: 'Customers can check stock and buy online without messaging us.',
      ecommerce: 'Customers can buy and pay online in a few taps, without messaging us.',
      education: 'Students can see courses and register online without calling us.',
      health: 'Clients can book an appointment online without calling us.',
    },
    why: 'Every extra step loses customers, especially in the evening when nobody answers the phone.',
    tip: 'Add a WhatsApp chat link with a pre-filled message to your website and Instagram bio.',
    paralox: 'Online booking, ordering or checkout that works around the clock.',
  },
  {
    id: 'posting', area: 'content', impact: 2, fix: 'social', label: 'Regular social posting',
    q: 'We post useful content on social media at least three times a week.',
    why: 'Regular posts keep you in front of people who aren’t ready to buy yet, so they think of you when they are.',
    tip: 'Use a simple weekly rhythm: one product or service post, one customer story, one tip.',
    paralox: 'We plan, design and post your content every month, with a report on what worked.',
  },
  {
    id: 'visuals', area: 'content', impact: 2, fix: 'ai_creative', label: 'Good photos and video',
    q: 'We have recent, good-quality photos of our products, place or team.',
    by: { services: 'We have recent, good-quality photos of our team and our work.', b2b: 'We have recent, good-quality photos of our products, factory or team.' },
    why: 'Visuals are the first thing people judge: on social media, on Google and in ads.',
    tip: 'Shoot 10 photos with your phone in daylight this week, against a clean background.',
    paralox: 'Professional and AI-generated visuals in your brand style, faster than a full shoot.',
  },
  {
    id: 'video', area: 'content', impact: 1, fix: 'video', label: 'Short video',
    q: 'We publish short videos (Reels, TikTok or Shorts) every month.',
    why: 'Short video reaches the most people on every platform right now.',
    tip: 'Record one 20-second video answering the question customers ask you most.',
    paralox: 'Reels and short videos made for each platform, from script to edit.',
  },
  {
    id: 'track', area: 'growth', impact: 3, fix: 'ads', label: 'You know your numbers',
    q: 'We know how many enquiries we got last month, and where they came from.',
    why: 'Without these numbers you can’t tell which marketing works, so money goes to what doesn’t.',
    tip: 'For 30 days, ask every new enquiry “How did you hear about us?” and write the answer down.',
    paralox: 'Tracking and a simple monthly dashboard of where your enquiries and sales come from.',
  },
  {
    id: 'ads', area: 'growth', impact: 2, fix: 'ads', label: 'Ads that pay back',
    q: 'Our paid ads bring in customers, and we know what each one costs us.',
    why: 'Ads without tracking are guesswork. With tracking you put more money into what works.',
    tip: 'Instead of boosting posts, run one Meta ad with a WhatsApp goal, so every result can be counted.',
    paralox: 'Meta and Google ads run against your numbers, with cost per lead reported monthly.',
  },
  {
    id: 'reply', area: 'ai', impact: 3, fix: 'ai_agent', label: 'Fast replies',
    q: 'Every WhatsApp, Instagram and website message gets a reply within 15 minutes, even at night.',
    why: 'People message several businesses at once. The first to reply usually wins the sale.',
    tip: 'Set up WhatsApp Business quick replies and an away message with your prices or menu.',
    paralox: 'An AI agent that answers on WhatsApp, Instagram and your site 24/7 and passes hot leads to your team.',
  },
  {
    id: 'crm', area: 'ai', impact: 2, fix: 'automation', label: 'Leads tracked in one place',
    q: 'Every lead, quote and invoice is tracked in one system, not in chats, notebooks and spreadsheets.',
    why: 'Leads lost in chats are lost sales. One system shows exactly who to follow up today.',
    tip: 'Start one sheet: name, phone, what they want, date, next step. Check it every morning.',
    paralox: 'A CRM with automations, so quotes, invoices and follow-ups happen without copy and paste.',
  },
];

export const CHECK_ANSWERS = { yes: 1, unsure: 0.5, no: 0 };

/** The statement as this business would say it. */
export const questionText = (q, type) => q.by?.[type] || q.q;

/**
 * { score 0-100, status, areas: [{ key, label, score }], strengths: [question],
 *   gaps: [question], fixes: [question] (biggest first), services: [key] }
 * The score weighs each question by its impact.
 */
export function scoreCheck(answers) {
  const pts = (q) => CHECK_ANSWERS[answers[q.id]] ?? 0;
  const weighted = (qs) => Math.round((qs.reduce((t, q) => t + pts(q) * q.impact, 0) / qs.reduce((t, q) => t + q.impact, 0)) * 100);
  const score = weighted(CHECK_QUESTIONS);
  const areas = Object.entries(CHECK_AREAS).map(([key, label]) => ({ key, label, score: weighted(CHECK_QUESTIONS.filter((q) => q.area === key)) }));
  const strengths = CHECK_QUESTIONS.filter((q) => answers[q.id] === 'yes');
  const gaps = CHECK_QUESTIONS.filter((q) => answers[q.id] !== 'yes');
  // A "no" costs more than "not sure"; bigger-impact gaps come first.
  const cost = (q) => q.impact * (answers[q.id] === 'no' ? 2 : 1);
  const fixes = [...gaps].sort((a, b) => cost(b) - cost(a));
  const services = [...new Set(fixes.map((q) => q.fix))].slice(0, 3);
  return { score, status: checkStatus(score), areas, strengths, gaps, fixes, services };
}

export function checkStatus(score) {
  if (score >= 75) return { key: 'strong', label: 'Strong', text: 'Your basics are in place. The next step is scaling what already works.' };
  if (score >= 45) return { key: 'growing', label: 'Growing', text: 'You have a base to build on, with a few gaps that are costing you customers.' };
  return { key: 'starting', label: 'Getting started', text: 'There is a lot of room to grow. Fixing the biggest gaps first will make the most difference.' };
}

/* ---------- Project enquiry: mostly taps, little typing ---------- */

// `monthly`: the budget is asked per month. `purpose` can take several answers, `type` one.
export const SERVICES = {
  ai_agent: {
    label: 'AI agent', icon: 'chat', blurb: 'Replies, qualifies and books on WhatsApp, Instagram or your site',
    purposeQ: 'What should the AI agent do?',
    purpose: ['Reply to customers 24/7', 'Capture and qualify leads', 'Take bookings or orders', 'Customer support', 'Help our team find information', 'Update our CRM'],
    typeQ: 'Where will it talk to people?', type: ['WhatsApp', 'Instagram / Facebook', 'Website chat', 'Phone / voice', 'Several channels'],
  },
  automation: {
    label: 'Automation & CRM', icon: 'flow', blurb: 'Leads, quotes, invoices and reports without copy and paste',
    purposeQ: 'What takes too much manual work today?',
    purpose: ['Tracking leads and customers', 'Quotations and invoices', 'Reports', 'Moving data between tools', 'Staff and task tracking'],
    typeQ: 'What do you use now?', type: ['Spreadsheets', 'WhatsApp and email only', 'A CRM we want to improve', 'Nothing yet'],
  },
  website: {
    label: 'Website', icon: 'code', blurb: 'Company sites, online stores, landing pages and web apps',
    purposeQ: 'Why do you want the website?',
    purpose: ['Look credible', 'Get more enquiries', 'Sell online', 'Rank on Google', 'Replace an old site', 'Run a campaign'],
    typeQ: 'What kind of website?', type: ['Company / marketing site', 'E-commerce store', 'Landing page', 'Web app or portal'],
  },
  ai_creative: {
    label: 'AI creatives', icon: 'spark', blurb: 'AI images and video for ads, social and launches',
    purposeQ: 'What will you use them for?',
    purpose: ['Social media content', 'Ads', 'Product visuals', 'A launch campaign', 'Website and brochures'],
    typeQ: 'What do you need most?', type: ['Images', 'Short videos', 'Both'],
  },
  video: {
    label: 'Video production', icon: 'play', blurb: 'Brand films, TV commercials, events and reels',
    purposeQ: 'What is the video for?',
    purpose: ['Brand awareness', 'Product launch', 'Social media', 'TV or cinema', 'Event or conference'],
    typeQ: 'What kind of video?', type: ['Brand film', 'TV commercial', 'Event coverage', 'Reels and short videos'],
  },
  social: {
    label: 'Social media', icon: 'social', monthly: true, blurb: 'Content and page management, every month',
    purposeQ: 'What do you want from social media?',
    purpose: ['More followers', 'More enquiries and sales', 'Post consistently', 'Launch something new', 'Better-looking content'],
    typeQ: 'Which platform matters most?', type: ['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'YouTube'],
  },
  ads: {
    label: 'Ads & growth', icon: 'growth', monthly: true, blurb: 'Meta and Google ads managed against your numbers',
    purposeQ: 'What should the ads bring you?',
    purpose: ['More leads', 'More online sales', 'Brand awareness', 'App installs', 'Event sign-ups'],
    typeQ: 'Have you run ads before?', type: ['Never', 'Yes, ourselves', 'Yes, with an agency'],
  },
  branding: {
    label: 'Branding', icon: 'brand', blurb: 'Logos, identities, guidelines and packaging',
    purposeQ: 'Why now?',
    purpose: ['Launching a new business', 'Our brand looks outdated', 'Entering a new market', 'Launching a new product'],
    typeQ: 'What do you need?', type: ['Full new brand', 'Brand refresh', 'Packaging', 'Brand guidelines'],
  },
};

// Budget bands. LKR for Sri Lanka, USD elsewhere; the server converts with the rate in the portal.
export const BUDGETS = {
  LKR: [
    { id: 'l1', label: 'Under LKR 50,000', min: 0, max: 50000 },
    { id: 'l2', label: 'LKR 50,000 – 150,000', min: 50000, max: 150000 },
    { id: 'l3', label: 'LKR 150,000 – 400,000', min: 150000, max: 400000 },
    { id: 'l4', label: 'LKR 400,000 – 1 million', min: 400000, max: 1000000 },
    { id: 'l5', label: 'Over LKR 1 million', min: 1000000, max: null },
  ],
  USD: [
    { id: 'u1', label: 'Under USD 250', min: 0, max: 250 },
    { id: 'u2', label: 'USD 250 – 750', min: 250, max: 750 },
    { id: 'u3', label: 'USD 750 – 2,000', min: 750, max: 2000 },
    { id: 'u4', label: 'USD 2,000 – 5,000', min: 2000, max: 5000 },
    { id: 'u5', label: 'Over USD 5,000', min: 5000, max: null },
  ],
};
export const BUDGET_UNSURE = { id: 'unsure', label: 'Not sure yet', min: null, max: null };

export const TIMELINES = [
  { id: 'asap', label: 'As soon as possible' },
  { id: 'month', label: 'Within a month' },
  { id: 'quarter', label: 'In 1–3 months' },
  { id: 'exploring', label: 'Just exploring' },
];

export const CHALLENGES = ['Not enough enquiries', 'Enquiries but few sales', 'No time to do it ourselves', 'Our brand looks dated', 'Too much manual work', 'Competitors look better online'];
