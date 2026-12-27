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
// What the business offers and who it is for. Separate from BUSINESS_TYPES (the industry): a
// restaurant sells products, an agency services, a salon often both. 'other' and 'unsure' are real
// answers, so mixed and unknown cases never have to pick something untrue. phrase: report wording.
export const OFFER_TYPES = {
  product: { label: 'Products', hint: 'Things people buy: food, goods, stock', phrase: 'products' },
  service: { label: 'Services', hint: 'Work you do for people: treatments, classes, repairs, advice', phrase: 'services' },
  both: { label: 'Both', hint: 'Products and services, e.g. a salon that also sells hair care', phrase: 'products and services' },
  other: { label: 'Something else or not sure', hint: 'Tell us in a few words below, if you like', phrase: '' },
};
export const AUDIENCES = {
  consumers: { label: 'Individuals and families', hint: 'Locals, tourists, students, parents', phrase: 'individuals and families' },
  businesses: { label: 'Other businesses', hint: 'Shops, companies, institutions', phrase: 'other businesses' },
  both: { label: 'Both', hint: 'People and businesses', phrase: 'both individuals and businesses' },
  unsure: { label: 'Not sure yet', hint: 'That’s fine: PAX will suggest how to find out', phrase: '' },
};
export const PROFILE_DETAIL_MAX = 120;
// The owner's main goal right now (optional, not scored): the 12 questions say what the business
// does today, this says what the consultation should aim at. area: the check area it leans on.
export const GOALS = {
  customers: { label: 'More customers or enquiries', area: 'growth' },
  sales: { label: 'Turn more enquiries into sales', area: 'growth' },
  repeat: { label: 'More repeat customers', area: 'growth' },
  brand: { label: 'A stronger, more trusted brand', area: 'brand' },
  time: { label: 'Save time with automation', area: 'ai' },
  launch: { label: 'Launch something new', area: 'content' },
  unsure: { label: 'Not sure yet', area: null },
};

// The question bank. Each business type answers its own 12 (CHECK_SETS), in the words of
// that business. q: the statement. impact 1-3: how much the gap costs. label: the strength
// when the answer is yes. why: why it matters. tip: a free fix they can do this week.
// paralox: how we fix it properly. fix: the service (SERVICES key).
// by: { type: 'statement' } or { type: { q, label, why, tip, paralox } } for that business.
export const CHECK_QUESTIONS = [
  /* ---------- Brand ---------- */
  {
    id: 'identity', area: 'brand', impact: 1, fix: 'branding', label: 'Consistent brand look',
    q: 'Our logo, colours and fonts look the same everywhere: social media, website, shop and print.',
    by: {
      restaurant: 'Our logo, colours and style look the same on the menu, signboard, delivery packaging and Instagram.',
      retail: 'Our logo and colours look the same on the shopfront, bags, price tags and social media.',
      ecommerce: 'Our logo, colours and style look the same on the website, packaging and every ad.',
      realestate: 'Our logo and style look the same on site boards, brochures, ads and social media.',
      education: 'Our logo and colours look the same on the building, prospectus, certificates and social media.',
      health: 'Our logo and style look the same at the reception, on price lists, products and social media.',
      b2b: 'Our logo and style look the same on the website, company profile, catalogue, vehicles and proposals.',
    },
    why: 'A consistent look makes a business look established, and people trust what they recognise.',
    tip: 'Pick one logo file, two colours and one font, and use only those on your next 10 posts.',
    paralox: 'A complete brand kit with ready-made templates, so every post and print looks like you.',
  },
  {
    id: 'different', area: 'brand', impact: 2, fix: 'branding', label: 'A clear reason to choose you',
    q: 'Customers can say in one sentence why they choose us over others.',
    by: {
      restaurant: { q: 'People can say in one sentence what we’re known for: a dish, the vibe or the view.', label: 'Known for something', tip: 'Pick the one dish or experience people mention most in reviews, and put it first on your menu, bio and signboard.' },
      services: { q: 'Clients can say in one sentence why they hire us instead of a cheaper option.' },
      realestate: { q: 'Buyers can say in one sentence why they’d choose our projects over others in the area.' },
      education: { q: 'Parents and students can say in one sentence why they choose us: results, lecturers or something else.', tip: 'Ask your last 10 enrolments why they chose you, and lead every ad and post with the top answer.' },
      health: { q: 'Clients can say in one sentence why they come to us and not the place down the road.' },
      b2b: { q: 'Buyers can say in one sentence why they order from us and not another supplier.' },
    },
    why: 'When customers can’t say why you’re different, they compare you on price alone.',
    tip: 'Ask five recent customers why they chose you, and use their exact words in your bio and ads.',
    paralox: 'A short positioning workshop, turned into your tagline, key messages and brand story.',
  },

  /* ---------- Website & search ---------- */
  {
    id: 'google', area: 'website', impact: 3, fix: 'website', label: 'Strong on Google',
    q: 'When people search our name on Google, they see our profile with photos and recent reviews.',
    by: {
      restaurant: { q: 'When people search “restaurants near me” or our name, our Google profile shows photos, opening hours, the menu and recent reviews.', tip: 'Update your Google Business Profile: opening hours, menu link, 10 food photos, and reply to your last 5 reviews.' },
      retail: { q: 'When people search for what we sell “near me”, they find our shop on Google with photos, hours and reviews.' },
      ecommerce: { q: 'Our products show up on Google when people search for what we sell, not only when they search our name.', label: 'Found on Google', why: 'Most online shoppers start with a Google search. If your products don’t show up, you pay for every visitor with ads.', tip: 'Write a proper title and two-line description for your 10 best-selling products, using the words customers search.', paralox: 'An online store built for Google: product pages, structured data and content that ranks.' },
      realestate: { q: 'When people search for homes, land or builders in our area, they find us on Google.' },
      education: { q: 'When students search for the courses we teach, they find us on Google with reviews and results.' },
      health: { q: 'When people search for our treatments “near me”, they find us on Google with photos and good reviews.' },
      b2b: { q: 'When buyers search Google for what we make or supply, they find our website.', why: 'B2B buyers research online before they contact a supplier. If they can’t find you, they shortlist others.', paralox: 'A website and Google profile built around what buyers search for, with product pages that rank.' },
    },
    why: 'Most people check Google before they call, visit or buy. An empty profile sends them to the next result.',
    tip: 'Claim your Google Business Profile, add 10 photos, and ask your last 5 happy customers for a review.',
    paralox: 'We set up and optimise your Google profile and build a site that ranks for what you sell.',
  },
  {
    id: 'mobile', area: 'website', impact: 2, fix: 'website', label: 'Fast mobile website',
    q: 'Our website loads fast and is easy to use on a phone.',
    by: {
      ecommerce: { q: 'Our store loads fast on a phone, and checkout takes less than a minute.', label: 'Fast mobile checkout' },
      services: { q: 'Our website loads fast on a phone and shows our services, our work and how to reach us.' },
    },
    why: 'Most visitors arrive on a phone. A slow or clumsy site sends them straight back to Google.',
    tip: 'Open your site on your phone on mobile data. If it takes over 3 seconds, list what feels slow.',
    paralox: 'A fast, mobile-first website that your team can update without a developer.',
  },
  {
    id: 'menu', area: 'website', impact: 2, fix: 'website', label: 'Menu and prices online',
    q: 'Our full menu with prices is online and easy to read on a phone, not just a blurry photo.',
    by: {
      health: { q: 'Our treatments and prices are listed online, so people know what to expect before they book.', label: 'Prices online', tip: 'Post your price list as a clear, readable image on Instagram and Google, and pin it.' },
    },
    why: 'People decide where to go before they leave home. No menu or prices online usually means they pick somewhere that has one.',
    tip: 'Type your menu with prices into your Google Business Profile and Instagram highlights this week.',
    paralox: 'A mobile menu or price page that you update in seconds, linked from Google, Instagram and a QR code.',
  },
  {
    id: 'catalog', area: 'website', impact: 2, fix: 'website', label: 'Products online',
    q: 'Our products and prices are online: on our website, a Facebook shop or a WhatsApp catalogue.',
    by: {
      b2b: { q: 'Our product range, specifications and certifications are online, on our website or in a downloadable catalogue.', label: 'Catalogue online', tip: 'Turn your price list or product sheet into one clean PDF and link it from your website and email signature.', paralox: 'A product catalogue on your website, with specs, downloads and a request-a-quote button.' },
    },
    why: 'Customers want to see what you have before they visit or message. If they can’t, they ask a competitor who shows it.',
    tip: 'Set up a WhatsApp Business catalogue with your top 20 products and prices.',
    paralox: 'A website or online catalogue with stock and prices, easy for your team to keep up to date.',
  },
  {
    id: 'listings', area: 'website', impact: 3, fix: 'website', label: 'Every project online',
    q: 'Every project or property is online with photos, price range, location and floor plans.',
    why: 'Buyers shortlist online. A project without clear details and photos rarely gets a site visit.',
    tip: 'Make one page or highlight per project: 10 photos, location pin, price range and a WhatsApp link.',
    paralox: 'A project website with listings, floor plans, maps and enquiry forms that go straight to your team.',
  },
  {
    id: 'courses', area: 'website', impact: 2, fix: 'website', label: 'Courses listed clearly',
    q: 'Our courses, schedules, entry requirements and fees are clearly listed online.',
    why: 'Students compare institutes online. Missing details mean calls you have to answer, or students who never call.',
    tip: 'Make one post or page per course: who it’s for, duration, next intake, fees and how to register.',
    paralox: 'A course website with intake dates, fees and online registration, easy to update every intake.',
  },
  {
    id: 'buy', area: 'website', impact: 3, fix: 'website', label: 'Easy to buy from',
    q: 'Customers can book, order or get a quote online without calling us.',
    by: {
      restaurant: { q: 'Customers can order online (delivery apps or our own site) and book a table without calling us.', label: 'Easy to order and book', tip: 'Make sure you’re on PickMe Food or Uber Eats, and add a table-booking WhatsApp link to your Instagram bio.' },
      retail: 'Customers can check stock and buy online or reserve an item without coming in first.',
      ecommerce: { q: 'Customers can pay online by card, or choose cash on delivery, without messaging us first.', label: 'Easy to pay' },
      services: 'Clients can book a call or request a quote online, without phoning us.',
      realestate: { q: 'Buyers can book a site visit or request a price list online, without calling us.', label: 'Easy to book a visit' },
      education: { q: 'Students can register or reserve a seat online, without calling or visiting.', label: 'Easy to register' },
      health: { q: 'Clients can book an appointment online at any time, without calling us.', label: 'Easy to book' },
      b2b: { q: 'Buyers can request a quote online and get it within one working day.', label: 'Fast quotes' },
    },
    why: 'Every extra step loses customers, especially in the evening when nobody answers the phone.',
    tip: 'Add a WhatsApp chat link with a pre-filled message to your website and Instagram bio.',
    paralox: 'Online booking, ordering or checkout that works around the clock.',
  },

  /* ---------- Content & media ---------- */
  {
    id: 'posting', area: 'content', impact: 2, fix: 'social', label: 'Regular social posting',
    q: 'We post useful content on social media at least three times a week.',
    by: {
      restaurant: 'We post specials, new dishes and events on Instagram or Facebook at least three times a week.',
      retail: 'We post new arrivals, offers and products in use at least three times a week.',
      services: 'We share useful posts (tips, behind the scenes, results) on LinkedIn or Instagram every week.',
      realestate: 'We post progress updates, new projects and area guides every week.',
      education: 'We post student results, lecturer tips and campus life every week.',
      health: 'We post tips, treatments and client results (with consent) at least three times a week.',
      b2b: { q: 'We post on LinkedIn every week: projects, products, certifications and team.', why: 'Buyers and decision makers check LinkedIn before a meeting. An active page makes you look reliable and current.' },
    },
    why: 'Regular posts keep you in front of people who aren’t ready to buy yet, so they think of you when they are.',
    tip: 'Use a simple weekly rhythm: one product or service post, one customer story, one tip.',
    paralox: 'We plan, design and post your content every month, with a report on what worked.',
  },
  {
    id: 'visuals', area: 'content', impact: 2, fix: 'ai_creative', label: 'Good photos and video',
    q: 'We have recent, good-quality photos of our products, place or team.',
    by: {
      restaurant: { q: 'We have recent, mouth-watering photos of our dishes, drinks and our space.', label: 'Appetising photos', tip: 'Shoot your 10 best sellers by a window in daylight, from above and at 45°, on a clean table.' },
      retail: 'We have clear, recent photos of our products and our shop.',
      ecommerce: { q: 'Every product has clear photos: on a plain background and in use.', label: 'Strong product photos', why: 'Online, the photo is the product. Weak photos mean fewer sales and more returns.' },
      services: 'We have recent, good-quality photos of our team and our work.',
      realestate: { q: 'We have professional photos, drone shots or 3D renders of our projects.', label: 'Project visuals' },
      health: 'We have recent photos of our space, team and results (with clients’ consent).',
      b2b: 'We have recent, good-quality photos of our products, factory or team.',
    },
    why: 'Visuals are the first thing people judge: on social media, on Google and in ads.',
    tip: 'Shoot 10 photos with your phone in daylight this week, against a clean background.',
    paralox: 'Professional and AI-generated visuals in your brand style, faster than a full shoot.',
  },
  {
    id: 'video', area: 'content', impact: 1, fix: 'video', label: 'Short video',
    q: 'We publish short videos (Reels, TikTok or Shorts) every month.',
    by: {
      restaurant: 'We post short videos of food being made, specials or the atmosphere every month.',
      retail: 'We post short videos of new arrivals and products in use every month.',
      ecommerce: 'We post short product videos (unboxing, how it works, before and after) every month.',
      realestate: { q: 'We have walkthrough or drone videos of our projects.', label: 'Walkthrough videos' },
      education: 'We post short videos of lecturers, classes or student stories every month.',
    },
    why: 'Short video reaches the most people on every platform right now.',
    tip: 'Record one 20-second video answering the question customers ask you most.',
    paralox: 'Reels and short videos made for each platform, from script to edit.',
  },
  {
    id: 'proof', area: 'content', impact: 2, fix: 'social', label: 'Proof you deliver',
    q: 'We show case studies, client results and testimonials on our website and social media.',
    by: {
      education: { q: 'We show student results, success stories and reviews on our website and social media.', label: 'Student results shown' },
      b2b: { q: 'We show our clients, past projects and certifications on our website and company profile.', label: 'Clients and certifications shown' },
    },
    why: 'People buy services they can’t see yet. Proof that you’ve done it before is what makes them say yes.',
    tip: 'Write up your best recent job in four lines: the problem, what you did, the result, a quote from the client.',
    paralox: 'Case studies, testimonial videos and results pages that do the selling for you.',
  },

  /* ---------- Marketing & numbers ---------- */
  {
    id: 'track', area: 'growth', impact: 3, fix: 'ads', label: 'You know your numbers',
    q: 'We know how many enquiries we got last month, and where they came from.',
    by: {
      restaurant: 'We know which days, dishes and channels (walk-ins, delivery apps, Instagram) bring most of our sales.',
      retail: 'We know how many customers came to the shop or messaged because of social media or Google.',
      ecommerce: { q: 'We know our conversion rate and how much it costs us to get each order.', label: 'You know your cost per order' },
      realestate: 'We know how many enquiries and site visits each ad, portal or channel brought last month.',
      education: 'We know where last intake’s students heard about us and what each enrolment cost us.',
      health: 'We know how many new clients we got last month and how they found us.',
    },
    why: 'Without these numbers you can’t tell which marketing works, so money goes to what doesn’t.',
    tip: 'For 30 days, ask every new enquiry “How did you hear about us?” and write the answer down.',
    paralox: 'Tracking and a simple monthly dashboard of where your enquiries and sales come from.',
  },
  {
    id: 'ads', area: 'growth', impact: 2, fix: 'ads', label: 'Ads that pay back',
    q: 'Our paid ads bring in customers, and we know what each one costs us.',
    by: {
      ecommerce: 'Our ads bring in sales, and we know the return on every rupee we spend.',
      realestate: 'Our ads bring in serious buyers, and we know what each site visit costs us.',
      education: 'Our intake campaigns bring in registrations, and we know the cost of each one.',
      b2b: 'We run LinkedIn or Google ads that reach buyers, and we know what each enquiry costs.',
    },
    why: 'Ads without tracking are guesswork. With tracking you put more money into what works.',
    tip: 'Instead of boosting posts, run one Meta ad with a WhatsApp goal, so every result can be counted.',
    paralox: 'Meta and Google ads run against your numbers, with cost per lead reported monthly.',
  },
  {
    id: 'reviews', area: 'growth', impact: 2, fix: 'social', label: 'Reviews handled',
    q: 'We ask happy customers for Google reviews and reply to every review, good or bad, within a few days.',
    by: {
      restaurant: 'We ask happy guests for reviews and reply to every Google and TripAdvisor review, good or bad, within a few days.',
    },
    why: 'Reviews decide where people go. Replies show new customers that you care, even when something went wrong.',
    tip: 'Make a QR code that links to your Google review page and put it at the counter or on the bill.',
    paralox: 'A review system that asks every happy customer for a review, with replies handled for you.',
  },
  {
    id: 'referrals', area: 'growth', impact: 2, fix: 'automation', label: 'Referrals on purpose',
    q: 'We ask happy clients for referrals and reviews as a routine, not only when we remember.',
    why: 'Referred clients close faster and pay more. Asking every time turns luck into a steady source of work.',
    tip: 'At the end of every project, send a short message asking for a review and one name who might need you.',
    paralox: 'An automatic follow-up that asks for reviews and referrals at the right moment.',
  },

  /* ---------- AI & automation ---------- */
  {
    id: 'reply', area: 'ai', impact: 3, fix: 'ai_agent', label: 'Fast replies',
    q: 'Every WhatsApp, Instagram and website message gets a reply within 15 minutes, even at night.',
    by: {
      restaurant: 'Every booking and order message on WhatsApp or Instagram gets a reply within 15 minutes, even during the dinner rush.',
      retail: 'Every “price?” and “available?” message gets a reply within 15 minutes, even after closing.',
      realestate: 'Every enquiry gets a reply within 15 minutes, with the price list and location sent straight away.',
      education: 'Every enquiry about courses and fees gets a reply within 15 minutes, even at night and on weekends.',
      health: 'Every booking message gets a reply within 15 minutes, even when we’re busy with clients.',
    },
    why: 'People message several businesses at once. The first to reply usually wins the sale.',
    tip: 'Set up WhatsApp Business quick replies and an away message with your prices or menu.',
    paralox: 'An AI agent that answers on WhatsApp, Instagram and your site 24/7 and passes hot leads to your team.',
  },
  {
    id: 'crm', area: 'ai', impact: 2, fix: 'automation', label: 'Leads tracked in one place',
    q: 'Every lead, quote and invoice is tracked in one system, not in chats, notebooks and spreadsheets.',
    by: {
      realestate: { q: 'Every buyer is tracked from enquiry to site visit to booking, with follow-up reminders.', label: 'Buyers tracked to booking' },
      education: { q: 'Every enquiry is followed up until they enrol, with reminders before each intake.', label: 'Enquiries followed to enrolment' },
    },
    why: 'Leads lost in chats are lost sales. One system shows exactly who to follow up today.',
    tip: 'Start one sheet: name, phone, what they want, date, next step. Check it every morning.',
    paralox: 'A CRM with automations, so quotes, invoices and follow-ups happen without copy and paste.',
  },
  {
    id: 'regulars', area: 'ai', impact: 2, fix: 'automation', label: 'Customers invited back',
    q: 'We keep customers’ numbers and invite them back with offers: a WhatsApp list, loyalty card or birthday offer.',
    by: {
      ecommerce: { q: 'Past customers get emails or WhatsApp messages with offers, so they buy again.', label: 'Repeat customers' },
      health: { q: 'Clients get reminders for their next appointment, and offers to rebook or buy a package.', label: 'Clients rebook' },
    },
    why: 'Winning back a past customer costs far less than finding a new one, and regulars spend more.',
    tip: 'Start a WhatsApp broadcast list of your regulars and send one offer a month.',
    paralox: 'Automatic loyalty, reminders and offers on WhatsApp and email, so customers come back on their own.',
  },
  {
    id: 'fresh', area: 'growth', impact: 2, fix: 'social', label: 'Something new to come back for',
    q: 'We launch something new regularly, like a new product, offer or service, and tell our customers about it.',
    by: {
      restaurant: { q: 'We add new dishes, specials or seasonal items at least once a month, so regulars have something new to try.', label: 'A menu that keeps changing', why: 'When the menu stays the same for months, regulars stop coming back as often. Something new gives them a reason to return and something to post about.', tip: 'Pick one dish to run as a “special of the month”. Post it on Instagram and WhatsApp on day one, and put it on a table card.' },
      retail: { q: 'We bring in new arrivals or collections often, and tell customers when they land.', label: 'New arrivals that bring people back', tip: 'Choose a fixed day for new arrivals, like every second Friday, and post a short “just in” video that morning.' },
      ecommerce: { q: 'We release new products, bundles or limited drops regularly, and email or message customers about them.', label: 'Regular new drops', tip: 'Plan one limited bundle for next month, with an end date, and send it to past customers first.' },
      health: { q: 'We introduce new treatments, packages or seasonal offers, and let our clients know.', label: 'New treatments and packages', tip: 'Create one seasonal package, like a festive glow or post-holiday detox, and message it to clients who haven’t visited in 60 days.' },
      education: { q: 'We add new courses, workshops or intakes during the year, and announce them to past students and parents.', label: 'New courses and workshops', tip: 'Run one short weekend workshop on a trending topic, and offer past students a returning-student price.' },
      services: { q: 'We add new packages or services as clients’ needs change, and tell existing clients about them.', label: 'New offers for existing clients' },
      b2b: { q: 'We launch new products or ranges and tell our trade customers and distributors about them.', label: 'New ranges, announced' },
    },
    why: 'Customers come back for something new. A business that never changes its offer slowly loses its regulars to newer places.',
    tip: 'Plan one new thing for next month, give it a launch date, and tell your customers on the day.',
    paralox: 'Launch content for every new product or dish: photos, short videos and posts, planned around your calendar.',
  },
  {
    id: 'abandoned', area: 'ai', impact: 2, fix: 'automation', label: 'Abandoned carts followed up',
    q: 'People who leave items in their cart get a reminder by email, SMS or WhatsApp.',
    why: 'Most online carts are left behind. A simple reminder brings a share of those sales back at almost no cost.',
    tip: 'Turn on the abandoned-cart email in your store settings (Shopify, WooCommerce and others have it built in).',
    paralox: 'Abandoned-cart and post-purchase messages on email and WhatsApp, set up and tested.',
  },
];

// 12 questions per business type, covering all five areas.
export const CHECK_SETS = {
  restaurant: ['identity', 'different', 'google', 'menu', 'buy', 'visuals', 'posting', 'fresh', 'track', 'reviews', 'reply', 'regulars'],
  retail: ['identity', 'different', 'google', 'catalog', 'buy', 'visuals', 'posting', 'fresh', 'track', 'ads', 'reply', 'regulars'],
  ecommerce: ['identity', 'different', 'google', 'mobile', 'buy', 'visuals', 'video', 'fresh', 'ads', 'reply', 'abandoned', 'regulars'],
  services: ['identity', 'different', 'google', 'mobile', 'buy', 'proof', 'posting', 'video', 'track', 'referrals', 'reply', 'crm'],
  realestate: ['identity', 'different', 'google', 'listings', 'buy', 'visuals', 'video', 'posting', 'track', 'ads', 'reply', 'crm'],
  education: ['identity', 'different', 'google', 'courses', 'buy', 'proof', 'posting', 'fresh', 'track', 'ads', 'reply', 'crm'],
  health: ['identity', 'different', 'google', 'menu', 'buy', 'visuals', 'posting', 'fresh', 'reviews', 'track', 'reply', 'regulars'],
  b2b: ['identity', 'different', 'google', 'catalog', 'buy', 'proof', 'visuals', 'posting', 'track', 'ads', 'reply', 'crm'],
  other: ['identity', 'different', 'google', 'mobile', 'buy', 'posting', 'visuals', 'video', 'track', 'ads', 'reply', 'crm'],
};

// Answers: A-D on the scale below (a 0, b 40, c 70, d 100). yes / unsure / no are from the
// older swipe version and still score, so saved enquiries keep working.
export const CHECK_ANSWERS = { a: 0, b: 0.4, c: 0.7, d: 1, yes: 1, unsure: 0.5, no: 0 };
export const CHECK_CHOICES = { a: 'Not yet', b: 'Partly, now and then', c: 'Mostly', d: 'Yes, completely' };

// For the report: each gap as a task (title), and how to check it worked (check).
const FIX_COPY = {
  identity: ['Use one look everywhere', 'Line up your last 10 posts side by side. Count how many use the same logo, colours and font.'],
  different: ['Say why people choose you', 'Ask three people who don’t know you to read your bio. Can they repeat your reason in one sentence?'],
  google: ['Show up on Google Maps', 'Search your business type plus your area on Google Maps. Note your position now and again in four weeks.'],
  mobile: ['Make your site fast on phones', 'Run your homepage through PageSpeed Insights on mobile. Aim for under 3 seconds to load.'],
  menu: ['Put your menu and prices online', 'Ask a friend to find your menu and a price from Google in under a minute.'],
  catalog: ['Put your products online', 'Count how many enquiries ask “price?” this week, then again after the catalogue is live.'],
  listings: ['Give every project its own page', 'Count enquiries that name a specific project, before and after.'],
  courses: ['List every course clearly', 'Count how many enquiries ask for basic details like fees or dates. That number should drop.'],
  buy: ['Make it one tap to contact you', 'Test your WhatsApp link on two phones, and count the chats it starts in seven days.'],
  posting: ['Plan your next week of posts', 'Count how many planned posts went live on time this week.'],
  visuals: ['Shoot better photos this week', 'Post the new photos and compare saves and shares with your last five posts.'],
  video: ['Post one short video a week', 'Compare reach and replies on your video with your last three photo posts.'],
  proof: ['Show the results you deliver', 'Share the case study with your next three leads and note which ones reply.'],
  track: ['Track where enquiries come from', 'After 30 days, see which channel brought the most enquiries and the most sales.'],
  ads: ['Run ads you can measure', 'Divide what you spent by the chats it started. That is your cost per enquiry: track it every week.'],
  reviews: ['Ask every happy customer for a review', 'Count your Google reviews today and again in four weeks.'],
  referrals: ['Ask for referrals on purpose', 'Count how many new leads this month came from a name a client gave you.'],
  reply: ['Automate your first reply', 'Send a test message during and after business hours. Check the timing and wording of both replies.'],
  crm: ['Track every lead in one place', 'Each morning, count leads with no next step. Get that number to zero.'],
  regulars: ['Invite customers back', 'Count how many people reply to or use the offer from each broadcast.'],
  abandoned: ['Follow up abandoned carts', 'Check your store report after two weeks: how many carts came back and paid.'],
  fresh: ['Launch something new every month', 'Compare visits or orders in the launch week with an ordinary week.'],
};

// A real idea to try, per question; a business type can have its own.
const IDEAS = {
  identity: { _: 'Make a one-page brand sheet (logo, two colours, one font, photo style) and pin it where your team makes posts and print.', restaurant: 'Redesign one thing customers hold, like the menu, takeaway bag or bill folder, in your brand colours. It shows up in their photos.' },
  different: { _: 'Turn your reason into a short line under your logo, like “Same-day delivery in Colombo” or “Family recipes since 1998”, and use it everywhere.', restaurant: 'Give your best-known dish a name and story, like “Amma’s crab curry”, and make it the hero of your menu and signboard.', services: 'Publish a simple guarantee, like “Reply in one hour” or “Fixed price, no surprises”. Cheaper competitors rarely match it.' },
  google: { _: 'Post a weekly update and new photos on your Google Business Profile. Active profiles tend to show higher on Maps.', restaurant: 'Add your menu, opening hours for poya and holidays, and a photo of every main dish to Google Maps.' },
  mobile: { _: 'Put your three most-asked answers (price, location, how to order) at the top of your homepage, with a big WhatsApp button.' },
  menu: { _: 'Put your price list on Google and Instagram, so people can decide before they message you.', restaurant: 'Make a QR menu with photos and prices that also opens your WhatsApp order chat.', health: 'List every treatment with duration and price, and a “most popular” tag on your top three.' },
  catalog: { _: 'Use WhatsApp Business catalogue and Instagram shopping, so people can browse products and prices without asking.', b2b: 'Make a downloadable price list or catalogue PDF behind a short form, so every download becomes a lead.' },
  listings: { _: 'Film a 60-second walkthrough of each project and pin it at the top of your Instagram and website.' },
  courses: { _: 'Add a free trial class or info session for every course. It is the easiest first step for a parent or student.' },
  buy: { _: 'Add pre-filled WhatsApp links like “Hi, I’d like to book a table” or “Price for…”, so starting a chat takes one tap.', restaurant: 'Take table bookings and takeaway orders on WhatsApp with one link in your bio, Google profile and Uber Eats or PickMe listing.' },
  posting: { _: 'Batch a month of posts in one afternoon: four product posts, four behind-the-scenes, four customer stories.', restaurant: 'Film the kitchen at lunch rush, plating close-ups, and staff favourites. Behind-the-scenes food content gets the most shares.' },
  visuals: { _: 'Shoot your top 10 products or services in daylight, on one clean background, and reuse them for posts, ads and your website.', restaurant: 'Shoot every dish from above in natural light, on the same table, so your menu and feed look like one brand.' },
  video: { _: 'Answer one customer question per week in a 20-second vertical video. Post it to Reels, TikTok and WhatsApp Status.' },
  proof: { _: 'Turn every finished job into a before-and-after post with a one-line client quote.', education: 'Share student results and short testimonial videos from parents after every exam season.' },
  track: { _: 'Add “How did you hear about us?” to your booking form or first WhatsApp reply, and tally it every Friday.' },
  ads: { _: 'Run one small Meta ad to people within 5 km, with a WhatsApp button, and compare cost per chat each week.', retail: 'Run a carousel ad of your new arrivals to people near your shop, with directions as the button.' },
  reviews: { _: 'Ask for a review at the happiest moment, right after a compliment, with a QR code or link ready.', restaurant: 'Put a small QR card on each table: “Enjoyed it? Tell Google.” Thank every reviewer by name in your replies.' },
  referrals: { _: 'Offer a simple thank-you for referrals, like a discount on the next job or a gift voucher, and tell clients about it.' },
  reply: { _: 'Set a WhatsApp away message with your hours, prices or menu link, so night-time messages still get an answer.', restaurant: 'Auto-reply with your menu, delivery areas and booking link. Most messages ask the same three things.' },
  crm: { _: 'Use labels in WhatsApp Business (new, quoted, won, lost) and review them every Monday.' },
  regulars: { _: 'Send a birthday or “we miss you” offer to customers who haven’t come back in 60 days.', restaurant: 'Start a digital stamp card: the 6th coffee or meal free. Collect numbers when people join.' },
  abandoned: { _: 'Add a small discount or free delivery to the second reminder for carts left over 24 hours.' },
  fresh: { _: 'Run a monthly launch: one new item, a short video, and a message to your regulars on day one.', restaurant: 'Try a “chef’s special” every Friday, or a seasonal menu for Avurudu, Ramadan and Christmas. Announce it to your WhatsApp list first.', retail: 'Do a “new in” day every two weeks and tell your VIP customers a day before everyone else.' },
};
for (const q of CHECK_QUESTIONS) { const c = FIX_COPY[q.id]; if (c) { q.task = c[0]; q.check = c[1]; } }

const BANK = Object.fromEntries(CHECK_QUESTIONS.map((q) => [q.id, q]));

/** One question as this business would say it: the base question with its overrides applied. */
function resolve(q, type) {
  const o = q.by?.[type];
  const { by, ...base } = q;
  const idea = IDEAS[q.id]?.[type] || IDEAS[q.id]?._;
  return typeof o === 'string' ? { ...base, idea, q: o } : { ...base, idea, ...(o || {}) };
}

/** The 12 questions for a business type, in order, in its own words. */
export function questionsFor(type) {
  return (CHECK_SETS[type] || CHECK_SETS.other).map((id) => resolve(BANK[id], type));
}

/** The statement as this business would say it. */
export const questionText = (q, type) => resolve(q, type).q;

/**
 * { score 0-100, status, areas: [{ key, label, score }], strengths: [question],
 *   gaps: [question], fixes: [question] (biggest first), services: [key] }
 * The score weighs each question by its impact. Older answers (from before the sets) are
 * scored on the questions they answered.
 */
export function scoreCheck(answers, type) {
  let qs = questionsFor(type);
  if (!type || !qs.some((q) => q.id in answers)) qs = CHECK_QUESTIONS.filter((q) => q.id in answers).map((q) => resolve(q, type));
  if (!qs.length) qs = questionsFor('other');
  const pts = (q) => CHECK_ANSWERS[answers[q.id]] ?? 0;
  const weighted = (list) => (list.length ? (list.reduce((t, q) => t + pts(q) * q.impact, 0) / list.reduce((t, q) => t + q.impact, 0)) * 100 : 0);
  // Each area is scored on its own questions; the total is the plain average of the five areas.
  const areas = Object.entries(CHECK_AREAS).map(([key, label]) => ({ key, label, raw: weighted(qs.filter((q) => q.area === key)) }));
  const score = Math.round(areas.reduce((t, x) => t + x.raw, 0) / areas.length);
  for (const x of areas) { x.score = Math.round(x.raw); delete x.raw; }
  const strengths = qs.filter((q) => pts(q) >= 1);
  const gaps = qs.filter((q) => pts(q) < 1);
  // Top fixes: the weakest answer in each of the lowest-scoring areas (ties: first in order),
  // then the remaining gaps, the costliest first.
  const cost = (q) => q.impact * (1 - pts(q));
  const lead = [];
  for (const x of [...areas].sort((p, q) => p.score - q.score)) {
    const worst = gaps.filter((q) => q.area === x.key).sort((p, q) => cost(q) - cost(p))[0];
    if (worst) lead.push(worst);
  }
  const fixes = [...lead.slice(0, 3), ...[...gaps].filter((q) => !lead.slice(0, 3).includes(q)).sort((p, q) => cost(q) - cost(p))];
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
