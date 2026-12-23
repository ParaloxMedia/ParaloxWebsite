// Lead generation: the Business Check (/business-check) and the project enquiry
// (/start-project). Public: no prices here. Budgets are only compared with the rate
// card on the server (functions/_lib/leadgen.js), with the prices set in the portal.

/* ---------- Business Check: swipe right = yes, left = no ---------- */

export const CHECK_AREAS = {
  brand: 'Brand',
  website: 'Website & search',
  content: 'Content & media',
  growth: 'Marketing & ads',
  ai: 'AI & automation',
};

// `fix`: the service that closes the gap when the answer is no (a key of SERVICES).
export const CHECK_QUESTIONS = [
  { id: 'identity', area: 'brand', q: 'We use the same logo, colours and fonts everywhere.', fix: 'branding' },
  { id: 'different', area: 'brand', q: 'Customers can say in one line what makes us different.', fix: 'branding' },
  { id: 'mobile', area: 'website', q: 'We have a website that works well on phones.', fix: 'website' },
  { id: 'google', area: 'website', q: 'People find us on Google when they search for what we do.', fix: 'website' },
  { id: 'siteleads', area: 'website', q: 'Our website brings in enquiries or sales every month.', fix: 'website' },
  { id: 'posting', area: 'content', q: 'We post on social media every week.', fix: 'social' },
  { id: 'visuals', area: 'content', q: 'We have good photos and videos of our products or work.', fix: 'ai_creative' },
  { id: 'ads', area: 'growth', q: 'We run paid ads and know what each lead costs us.', fix: 'ads' },
  { id: 'reply', area: 'ai', q: 'WhatsApp and Instagram messages get a reply within minutes, even at night.', fix: 'ai_agent' },
  { id: 'crm', area: 'ai', q: 'Leads, quotes and invoices are tracked in one system, not in chats and spreadsheets.', fix: 'automation' },
];

export const CHECK_ANSWERS = { yes: 1, unsure: 0.5, no: 0 };

/** { score 0-100, status, areas: [{ key, label, score }], gaps: [question], services: [key] } */
export function scoreCheck(answers) {
  const pts = (q) => CHECK_ANSWERS[answers[q.id]] ?? 0;
  const score = Math.round((CHECK_QUESTIONS.reduce((t, q) => t + pts(q), 0) / CHECK_QUESTIONS.length) * 100);
  const areas = Object.entries(CHECK_AREAS).map(([key, label]) => {
    const qs = CHECK_QUESTIONS.filter((q) => q.area === key);
    return { key, label, score: Math.round((qs.reduce((t, q) => t + pts(q), 0) / qs.length) * 100) };
  });
  const gaps = CHECK_QUESTIONS.filter((q) => answers[q.id] !== 'yes');
  // Services that fix the most gaps first; a "no" counts more than "not sure".
  const weight = {};
  for (const q of gaps) weight[q.fix] = (weight[q.fix] || 0) + (answers[q.id] === 'no' ? 2 : 1);
  const services = Object.keys(weight).sort((a, b) => weight[b] - weight[a]).slice(0, 3);
  return { score, status: checkStatus(score), areas, gaps, services };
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
