// Source findings and editorial recommendations are intentionally separate.
export const JOB_SOURCES = [
  { id: 'wef', title: 'WEF · Future of Jobs Report 2027', url: 'https://reports.weforum.org/docs/WEF_Future_of_Jobs_Report_2027.pdf', scope: 'Global employer expectations · 2027–2032', note: 'User-provided report, December 2026. Pages 6–8 and 22–29. More than 1,500 employers across 55 economies; not a Sri Lankan vacancy forecast.' },
  { id: 'anthropic', title: 'Anthropic · Economic Index', url: 'https://www.anthropic.com/research/economic-index-data-release-december-2026', scope: 'Observed Claude use · data through October 2026', note: 'Shows how Claude is used across tasks and occupations. Usage and exposure do not measure job losses or the entire AI market.' },
  { id: 'edb', title: 'Sri Lanka EDB · BPM services', url: 'https://www.srilankabusiness.com/bpm-services/', scope: 'Sri Lankan sector context', note: 'Describes cost competitiveness, skills and offshore services. A sector overview, not a hiring survey.' },
  { id: 'slasscom', title: 'SLASSCOM · 2026 industry report overview', url: 'https://slasscom.lk/resources/publications/compensation-benefits-report-2026', scope: 'Sri Lanka IT & BPM · public report overview', note: 'Covers AI/ML roles, changing skills and workforce practices. Only the public overview was used; no pay figures from the paid report are reproduced.' },
];
export const LOCAL_ROLE_ADVICE = {
  developer: ['Export software delivery', 'Competing only on coding hours may become harder when clients use AI too. Build evidence that you can own requirements, integration and reliable releases.', 'Deliver a small end-to-end feature with tests, deployment notes and a clear explanation of the customer problem.'],
  designer: ['Agencies and local brands', 'Low-priced image variations are easier to compare and substitute. Brand consistency and Sinhala/Tamil cultural judgment can help distinguish your work.', 'Create a local campaign case study showing concept, audience insight and checked language variants.'],
  writer: ['Content services and local publishing', 'Generic copy can face price pressure. Original interviews, sector knowledge and careful local-language editing offer a stronger service proposition.', 'Publish an interview-based sample with verified facts and a distinct editorial voice.'],
  marketer: ['SMEs, agencies and export clients', 'Clients need evidence of leads and sales as well as more content. AI can speed production, but attribution and understanding the customer still need ownership.', 'Build a small campaign measurement plan with an agreed business outcome and a realistic budget.'],
  accountant: ['Finance outsourcing and domestic businesses', 'Routine processing can be streamlined. Exception handling, controls and explaining figures to clients are practical ways to strengthen your contribution.', 'Create an anonymised reconciliation case study that explains an exception and the control that caught it.'],
  support: ['Contact centres and customer operations', 'Standard replies are exposed to automation. Escalation handling, product knowledge and clear client communication remain useful specialisms.', 'Design a support workflow with a clear handover from automated replies to a trained person.'],
  analyst: ['Business reporting and export analytics', 'Automated dashboards alone may be a weak differentiator. Combine data quality, a specific industry question and recommendations someone can act on.', 'Turn a public dataset into a decision brief, with assumptions and data limitations clearly stated.'],
  teacher: ['Schools, tuition and training', 'AI-generated lessons do not account for every student’s learning needs. Curriculum knowledge, local language and learner relationships remain central.', 'Adapt one lesson for different learning needs and record how you checked understanding.'],
  nurse: ['Care services', 'Documentation tools may help, but practical care and clinical accountability remain central. Verify local qualifications before considering a new care role.', 'Identify one documentation workflow to improve while retaining required clinical checks.'],
  electrician: ['On-site installation and maintenance', 'Digital tools may reduce quoting and diagnostic preparation. Physical installation, safety and site judgment still require competent people.', 'Document a safe troubleshooting process and identify a recognised practical training pathway.'],
  manager: ['Client delivery and operations', 'Faster reporting does not resolve competing priorities. Demonstrate that you can align clients and teams around measurable delivery outcomes.', 'Prepare a project brief with dependencies, acceptance criteria and a client communication plan.'],
  video: ['Creative production and agency services', 'Routine edits and captions may face price pressure. Story direction, local audience insight and dependable finishing can distinguish the service.', 'Build a short portfolio case study explaining your narrative choices and quality checks.'],
  qa: ['Outsourced software quality', 'Repeatable manual checks alone are a vulnerable service proposition. Broaden toward automation, exploratory testing and decisions about release risk.', 'Test a demo application with an automated API check and an exploratory test report.'],
  web: ['Freelance and agency websites', 'Template-only websites can face price pressure. Add value through business integrations, accessibility, maintenance and measurable customer journeys.', 'Build a demo enquiry or booking workflow and show how you verified reliability and accessibility.'],
  bpo: ['Back-office outsourcing', 'Repetitive data transfer is easier to automate. Seek supervised exposure to exception handling, data quality and process ownership.', 'Map a sample document workflow, including quality checks and exceptions that require escalation.'],
  automation: ['Business automation and IT services', 'A working demo is only the start. Clients need integration, output checks, ongoing support and a clear business case.', 'Build a workflow with a human approval step, failure handling and a simple evaluation set.'],
  apparel: ['Apparel export operations', 'AI can help prepare updates and analyse schedules. Buyer relationships, production constraints and handling exceptions require local operational knowledge.', 'Create a sample order tracker and explain how you would resolve a late material delivery.'],
  tourism: ['Hotels and travel operators', 'Booking messages can be assisted, while guest care and supplier coordination depend on real conditions. Combine digital tools with dependable local knowledge.', 'Build a sample guest journey with checked information and a plan for a disrupted booking.'],
  retail: ['Shops and distribution', 'Digital ordering and inventory tools change routine work. Product advice, service recovery and physical operations are useful skills to strengthen.', 'Practise a consultative sales conversation and build a simple stock reconciliation sheet.'],
  agriculture: ['Farms and field services', 'AI advice needs checking against local field conditions. Practical diagnostics, grower trust and accurate records are useful complements to digital tools.', 'Create a field record template and review its usefulness with an experienced practitioner.'],
};
export const WORK_CONTEXTS = {
  local: { label: 'Domestic employer / local clients', lk: 'Start with a real local workflow. Consider budget, Sinhala/Tamil/English needs, existing systems and who will maintain the solution.', global: 'Check local demand, working practices and employer adoption before choosing training.' },
  export: { label: 'Outsourcing / overseas clients', lk: 'Keep cost efficiency, but show the client a verified result: quality, turnaround time and dependable handover. Price and scope should reflect the outcome and review work, not just cheaper hours.', global: 'Agree on acceptance criteria, communication and accountability. AI access alone is unlikely to distinguish a service.' },
  freelance: { label: 'Freelance / own business', lk: 'Test a focused service with one customer before buying a large tool stack. Include revisions, tool costs, support and quality checks in your quote.', global: 'Validate a niche with a small paid pilot and define deliverables, review time and ongoing support.' },
};
export const CAREER_STAGES = {
  starting: { label: 'Student / starting out', advice: 'Build one demonstrable project and ask a practitioner to review it. Practise explaining your decisions without relying on AI; seek supervised work experience.' },
  working: { label: 'Already working', advice: 'Pilot one improvement inside your responsibilities. Record time, errors and quality before and after; discuss the findings with your manager or client.' },
  leading: { label: 'Leading a team / business', advice: 'Map tasks before changing staffing. Pilot with the team, budget for training and review, and decide who owns errors, escalation and client outcomes.' },
};
export function buildConsultation(role, market, context, stage) {
  const local = LOCAL_ROLE_ADVICE[role.id];
  return {
    heading: market === 'lk' ? `${role.title} in Sri Lanka` : `${role.title}: global perspective`,
    setting: market === 'lk' ? local[0] : role.field,
    outlook: market === 'lk' ? local[1] : `For ${role.title.toLowerCase()} work, distinguish repeatable digital tasks from judgment, relationships and accountability. Global trends are a starting point; verify demand in your target country.`,
    action: market === 'lk' ? local[2] : `Build a work sample demonstrating ${role.skills[0].toLowerCase()} and ${role.skills[1].toLowerCase()}. Explain your checks and the outcome.`,
    context: WORK_CONTEXTS[context][market === 'lk' ? 'lk' : 'global'],
    stage: CAREER_STAGES[stage].advice,
  };
}
