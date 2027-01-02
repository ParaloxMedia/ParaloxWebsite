# Jobs 2027: career paths and consultation guide

This file drives the consultation on /jobs-2027. Edit the words here; the page reads them as they are.
Percentages are never written here: each path shows the live figure for its jobs (the `jobs:` codes,
O*NET-SOC) from src/data/jobExposure.json, built from the Anthropic Economic Index.

How a block is written:
- `# field: id` starts a study or work field. `## path: Title` starts one of its career paths.
- `# stage: id` is advice for where the person is: year of study or years of experience.
- `# where: code` is a job in "Where to go in 2027". `# aliases` lists job titles people type.
- Lines are `key: value`. Lists are separated with `;`.
- `wef` names the WEF Future of Jobs Report 2027 industry profile shown for the field (src/data/wef2027.json).
- `best-for` says which stage a path suits: early, mid or senior. The consultation prefers paths
  with a lower share of work machines already do, then the ones that fit the person's stage.

# field: graphic-design
title: Graphic design
wef: Media, entertainment and sport
study: Graphic design; Visual communication; Multimedia design
lk: Sri Lankan agencies, brands and export studios still hire designers, but low-priced social posts and resizing are the first work clients now make with AI. Designers who own the idea, the brand and Sinhala/Tamil/English copy stay in demand.

## path: Brand and art direction
jobs: 27-1011
best-for: mid; senior
choose-if: You like leading the idea more than producing every file, and you can explain why a design works for a business.
learn: Brand strategy; Art direction for shoots and AI imagery; Presenting and defending ideas to clients
first-step: Rebrand one real local business end to end: research, concept, logo system, three campaign pieces and a one-page rationale.

## path: UI and product design
jobs: 15-1255
best-for: early; mid
choose-if: You enjoy solving how people use an app or website, not only how it looks.
learn: User research and testing; Figma design systems; Accessibility; Working with developers
first-step: Redesign one screen of a Sri Lankan app or government website, test it with five people and show before and after.

## path: Motion, 3D and video design
jobs: 27-1014; 27-4032
best-for: early; mid
choose-if: You like storytelling in time: animation, reels and product films.
learn: After Effects or Blender; Storyboarding; Editing rhythm; AI video tools with a human finish
first-step: Make a 30-second animated ad for a local product, from storyboard to final sound.

## path: Production graphic design
jobs: 27-1024
best-for: early
choose-if: You want to start working quickly and build speed and craft inside a studio.
learn: Print and digital production; Typography; Fast AI-assisted layouts you check by eye
first-step: Build a portfolio of ten finished, printed or published pieces, each with the brief it answered.

# field: computer-science
title: Computer science and software engineering
wef: Information and technology services
study: Computer science; Software engineering; Information systems
lk: Sri Lanka's IT export companies hire for delivery, not hours of typing code. Writing routine code is now the most AI-exposed part of the job, so graduates who can own requirements, testing, security and a working release get hired first.

## path: Software engineer who owns the product
jobs: 15-1252
best-for: early; mid
choose-if: You like building whole features and talking to the people who use them.
learn: System design basics; Testing and code review; Reading and checking AI-written code; Talking to clients
first-step: Ship one small app with real users, tests, deployment notes and a short write-up of the trade-offs you made.

## path: Cloud, DevOps and systems
jobs: 15-1244; 15-1241
best-for: mid; senior
choose-if: You like keeping systems running, fast and safe more than writing new features.
learn: Linux and networking; AWS, Azure or GCP; CI/CD pipelines; Monitoring and incident response
first-step: Deploy an app with automated builds, backups and an alert you have tested by breaking it on purpose.

## path: Cybersecurity
jobs: 15-1212
best-for: early; mid
choose-if: You enjoy finding how things break and explaining risk to others.
learn: Networking; Secure coding; Security tools and logs; A recognised entry certificate
first-step: Complete a beginner security lab series and write up two findings in plain language for a manager.

## path: Engineering lead or solutions architect
jobs: 11-3021; 15-1241
best-for: senior
choose-if: You already ship reliably and want to own decisions, people and client outcomes.
learn: Architecture decisions; Estimating and planning; Leading reviews; Client communication
first-step: Write an architecture proposal for a real project: options, costs, risks and your recommendation.

# field: ai-engineering
title: AI engineering and machine learning
wef: Information and technology services
study: Artificial intelligence; Machine learning; AI engineering
lk: Sri Lankan companies and export clients want AI that works inside their real processes. A demo is easy; integrating it, measuring it and supporting it is where the jobs are.

## path: Applied AI engineer
jobs: 15-1299; 15-1252
best-for: early; mid
choose-if: You like turning models into products that a business uses every day.
learn: APIs for large language models; Retrieval and tool use; Evaluation sets; Cost and failure handling
first-step: Build an AI assistant for one real workflow with a human approval step and a test set that measures it.

## path: Machine learning engineer
jobs: 15-2051
best-for: early; mid
choose-if: You enjoy data, training and measuring models more than building the app around them.
learn: Python and PyTorch; Model evaluation; Data pipelines; MLOps basics
first-step: Train and evaluate a model on a public Sri Lankan dataset and explain where it fails.

## path: AI research
jobs: 15-1221
best-for: mid; senior
choose-if: You like mathematics and reading papers, and you are ready for a master's or PhD path.
learn: Linear algebra and probability; Reading and reproducing papers; Writing clearly about results
first-step: Reproduce one recent paper's main result and publish your notes and code.

## path: AI product and solutions lead
jobs: 11-3021; 13-1111
best-for: senior
choose-if: You understand the technology and want to decide what gets built and why.
learn: Product discovery; Business cases and ROI; Risk, privacy and governance; Leading delivery
first-step: Write a one-page AI proposal for a local company: the problem, the measure of success, cost and risks.

# field: data-science
title: Data science and statistics
wef: Information and technology services
study: Data science; Statistics; Mathematics; Business analytics
lk: Banks, telcos, apparel exporters and analytics firms in Sri Lanka hire for decisions, not dashboards. Routine queries and reports are highly exposed; framing the right question and explaining the answer is not.

## path: Decision scientist
jobs: 15-2051
best-for: mid; senior
choose-if: You like answering "what should we do?" with evidence.
learn: Experiment design; Causal thinking; Storytelling with data; Domain knowledge in one industry
first-step: Turn one public dataset into a two-page decision brief with a clear recommendation and its limits.

## path: Machine learning engineer
jobs: 15-2051; 15-1299
best-for: early; mid
choose-if: You enjoy building models that run in production.
learn: Python; Model evaluation; Data pipelines; Deploying and monitoring models
first-step: Deploy a small prediction model behind an API and show how you would know it has gone wrong.

## path: Statistician or research analyst
jobs: 15-2041
best-for: early; mid
choose-if: You like rigour, surveys and research more than business dashboards.
learn: Statistical modelling; R or Python; Survey design; Writing methods clearly
first-step: Analyse a public survey, check its sampling and write up what it can and cannot tell us.

## path: Data engineer
jobs: 15-1243; 15-1242
best-for: early
choose-if: You like building the pipes that make data reliable.
learn: SQL in depth; Cloud data tools; Data quality checks; Orchestration
first-step: Build a pipeline that loads, cleans and tests a public dataset every day.

# field: it-networking
title: IT, networking and support
wef: Telecommunications
study: Information technology; Networking; IT support
lk: Every Sri Lankan business now depends on its systems. First-line support is being automated fastest; networks, security and on-site infrastructure still need trusted people.

## path: Network and cloud infrastructure
jobs: 15-1241; 15-1244
best-for: early; mid
choose-if: You like making systems fast, connected and reliable.
learn: Networking certificates; Cloud basics; Scripting; Documentation
first-step: Set up a small office network and cloud backup in a lab and document it for someone else.

## path: Cybersecurity
jobs: 15-1212
best-for: early; mid
choose-if: You want to protect systems and people.
learn: Security fundamentals; Logs and monitoring; Incident response; A recognised certificate
first-step: Run a home lab, detect a simulated attack and write the incident report.

## path: IT manager
jobs: 11-3021
best-for: senior
choose-if: You want to own technology decisions, budgets and a team.
learn: IT budgeting; Vendor management; Risk and policy; Leading people
first-step: Write a one-year IT plan for a small company: risks, costs and priorities.

# field: business
title: Business and management
wef: Professional services
study: Business management; Human resource management; Logistics; Entrepreneurship
lk: Sri Lankan firms need people who can run operations and teams. Admin, reporting and routine HR paperwork are highly exposed; leading people, sales and operations are not.

## path: Operations manager
jobs: 11-1021
best-for: mid; senior
choose-if: You like making things run: people, stock, schedules and problems.
learn: Process improvement; Budgets; Leading a team; Using AI to cut admin
first-step: Map one real process at work or in a family business, remove a step and measure the time saved.

## path: HR and people management
jobs: 11-3121
best-for: mid; senior
choose-if: You care about hiring, developing and keeping good people.
learn: Employment law basics; Interviewing; Performance management; People analytics
first-step: Design a fair interview process for one role, with questions and a scoring guide.

## path: Sales and business development
jobs: 11-2022
best-for: early; mid
choose-if: You enjoy meeting people, negotiating and closing.
learn: Consultative selling; CRM tools; Negotiation; Understanding client finances
first-step: Sell something real, however small, and track every conversation and what you learned.

## path: Management consultant or analyst
jobs: 13-1111
best-for: early; mid
choose-if: You like structured problem solving and presenting recommendations.
learn: Problem structuring; Financial analysis; Presentations; Industry research
first-step: Analyse one Sri Lankan company's public report and present three recommendations.

# field: accounting
title: Accounting and finance
wef: Professional services
study: Accounting; Finance; CA/CIMA/ACCA
lk: Finance outsourcing in Sri Lanka is growing, but routine bookkeeping and reconciliations are the first tasks automated. Professionals who handle exceptions, controls, tax judgment and advice keep their value.

## path: Financial controller or finance manager
jobs: 11-3031
best-for: mid; senior
choose-if: You want to own the numbers, the controls and the decisions behind them.
learn: Controls and audit; Management reporting; Cash flow; Leading a finance team
first-step: Build a monthly management pack for a small business with three insights, not only figures.

## path: Accountant and auditor
jobs: 13-2011
best-for: early; mid
choose-if: You like accuracy, standards and professional sign-off.
learn: A professional qualification; Audit judgment; Data tools for finance; Explaining figures
first-step: Reconcile a sample set of accounts, find the exception and write how you would fix the control.

## path: Tax advisor
jobs: 13-2082
best-for: mid; senior
choose-if: You like rules, detail and advising clients on decisions.
learn: Sri Lankan tax law; Client advisory; Case research
first-step: Write a plain-language tax guide for a Sri Lankan freelancer and have a practitioner check it.

## path: Financial analyst
jobs: 13-2051
best-for: early
choose-if: You enjoy markets, models and investment decisions.
learn: Financial modelling; Valuation; Excel and Python; Writing investment notes
first-step: Value one company listed on the Colombo Stock Exchange and write a one-page note.

# field: marketing
title: Marketing and communication
wef: Media, entertainment and sport
study: Marketing; Mass communication; Public relations; Digital marketing
lk: Sri Lankan brands and agencies are moving budgets to digital, and AI now writes much of the routine copy and reporting. Strategy, customer insight, partnerships and measuring real sales are where people stay essential.

## path: Marketing manager or strategist
jobs: 11-2021
best-for: mid; senior
choose-if: You want to own the plan, the budget and the results.
learn: Brand and positioning; Budgets and attribution; Leading agencies and teams
first-step: Write a three-month marketing plan for a local brand with a budget and the one number that proves it worked.

## path: Brand and partnerships
jobs: 11-2011
best-for: mid
choose-if: You like people, deals, events and influencer relationships.
learn: Negotiation; Sponsorship and events; Brand guidelines; Creator marketing
first-step: Plan and run one small event or collaboration and report what it achieved.

## path: Performance marketing specialist
jobs: 13-1161
best-for: early
choose-if: You like numbers, ads and testing what works.
learn: Meta and Google Ads; Analytics; Experiment design; Landing pages
first-step: Run a small paid campaign for a real product and report cost per result honestly.

## path: PR and communications
jobs: 27-3031
best-for: early; mid
choose-if: You write well and enjoy handling reputation and media.
learn: Writing for media; Crisis communication; Stakeholder relations
first-step: Write a press release and a crisis statement for a fictional Sri Lankan company.

# field: media
title: Media, film and photography
wef: Media, entertainment and sport
study: Film and television; Photography; Journalism; Media production
lk: Sri Lankan production houses, agencies and creators need more video than ever. AI speeds up rough cuts and captions; directing, shooting on location and storytelling for a local audience still need people.

## path: Director or producer
jobs: 27-2012
best-for: mid; senior
choose-if: You want to lead the story, the team and the client.
learn: Directing; Budgets and scheduling; Client pitching; AI tools in pre-production
first-step: Produce a short film or ad from script to release, with a budget and a team.

## path: Camera and photography
jobs: 27-4021; 27-4031
best-for: early; mid
choose-if: You love being on set and on location.
learn: Cinematography; Lighting; Drone and gimbal work; Colour
first-step: Shoot a one-day product campaign for a local brand, stills and video.

## path: Video editor and post-production
jobs: 27-4032
best-for: early
choose-if: You like shaping the story in the edit.
learn: Premiere or DaVinci Resolve; Sound; Colour grading; AI-assisted editing with a human finish
first-step: Recut one existing ad three ways for different platforms and explain each choice.

## path: Journalist or content producer
jobs: 27-3023
best-for: early; mid
choose-if: You like finding stories, interviewing people and checking facts.
learn: Reporting and interviewing; Fact-checking; Writing for digital; Ethics
first-step: Report one original local story with two interviews and verified facts.

# field: engineering
title: Engineering
wef: Engineering, construction and built environment
study: Civil engineering; Mechanical engineering; Electrical engineering; Quantity surveying
lk: Construction, energy and manufacturing in Sri Lanka depend on engineers on site. Drafting and calculations get faster with AI tools, but sign-off, site judgment and safety stay with people.

## path: Civil and site engineer
jobs: 17-2051
best-for: early; mid
choose-if: You like building real things and working on site.
learn: Site supervision; Structural basics; Project controls; Health and safety
first-step: Document one site visit: progress, risks and what you would change.

## path: Electrical and energy engineer
jobs: 17-2071
best-for: early; mid
choose-if: You are drawn to power, solar and electrical systems.
learn: Power systems; Solar design; Safety standards; Automation and control
first-step: Design a rooftop solar system for a house and estimate its payback.

## path: Mechanical and industrial engineer
jobs: 17-2141; 17-2112
best-for: early; mid
choose-if: You like machines, factories and making production better.
learn: CAD; Lean manufacturing; Maintenance planning; Automation
first-step: Find one bottleneck in a production line or workshop and propose a fix with numbers.

## path: Engineering manager
jobs: 11-3051
best-for: senior
choose-if: You want to lead projects, budgets and teams.
learn: Project management; Contracts; Leading teams; Risk
first-step: Plan one project's schedule, budget and risk register.

# field: health
title: Medicine, nursing and health sciences
wef: Healthcare
study: Medicine; Nursing; Pharmacy; Physiotherapy; Biomedical science
lk: Health care in Sri Lanka and abroad needs hands-on professionals. AI helps with notes and research, but care, diagnosis and accountability stay with qualified people. Check registration rules for the country you plan to work in.

## path: Nursing
jobs: 29-1141
best-for: early; mid
choose-if: You want to care for patients directly.
learn: Clinical skills; Patient communication; Digital health records; Registration exams for your target country
first-step: Shadow a ward or clinic and keep a reflective log of what you learned.

## path: Doctor
jobs: 29-1216; 29-1215
best-for: early; mid; senior
choose-if: You are committed to a long training path and clinical responsibility.
learn: Clinical reasoning; Using AI tools safely; Communication; A specialty
first-step: Pick one specialty and talk to two doctors working in it about their days.

## path: Physiotherapy and allied health
jobs: 29-1123
best-for: early; mid
choose-if: You want hands-on work helping people recover.
learn: Rehabilitation; Anatomy; Patient coaching
first-step: Shadow a physiotherapist for a week and write up three cases.

## path: Health services manager
jobs: 11-9111
best-for: senior
choose-if: You want to run clinics, departments or health programmes.
learn: Health operations; Budgets; Quality and safety; Leading teams
first-step: Map one patient journey in a clinic and find where time is lost.

# field: law
title: Law
wef: Professional services
study: Law; LLB
lk: Sri Lankan law firms and companies use AI for research and first drafts, which squeezes routine legal work. Advocacy, negotiation and advising clients on judgment calls remain people's work.

## path: Lawyer and advocate
jobs: 23-1011
best-for: mid; senior
choose-if: You enjoy argument, advocacy and taking responsibility for advice.
learn: Advocacy; Negotiation; Using AI for research and checking it; A practice area
first-step: Prepare and argue a moot case, then write what you would do differently.

## path: Corporate and compliance counsel
jobs: 23-1011; 13-1111
best-for: mid
choose-if: You want to help companies make decisions safely.
learn: Contracts; Data protection and compliance; Business basics
first-step: Review a sample contract and write a one-page risk note for a manager.

## path: Paralegal and legal operations
jobs: 23-2011
best-for: early
choose-if: You want to start in legal work while you qualify.
learn: Legal research tools; Document management; AI tools and their limits
first-step: Build a research memo on one question and check every source.

# field: education
title: Education and teaching
wef: Education, training and employment services
study: Education; Teaching; Early childhood education
lk: Schools and tuition in Sri Lanka are adopting AI for lesson material. Teaching a real classroom, supporting each learner and building trust with parents stay human.

## path: School teacher
jobs: 25-2031; 25-2021
best-for: early; mid
choose-if: You want to teach and guide children and teenagers.
learn: Classroom management; Differentiated teaching; Using AI for materials and checking it
first-step: Teach one lesson three ways for different learners and record what worked.

## path: Learning designer or corporate trainer
jobs: 13-1151
best-for: mid
choose-if: You like designing courses for adults and companies.
learn: Instructional design; E-learning tools; Measuring learning
first-step: Build a short online course for one workplace skill and test it with five people.

## path: School leader
jobs: 11-9032
best-for: senior
choose-if: You want to lead a school or department.
learn: Leadership; Curriculum planning; Budgets; Working with parents
first-step: Write a one-year improvement plan for one department.

# field: hospitality
title: Hospitality and tourism
wef: Travel and tourism
study: Hospitality management; Tourism; Culinary arts; Events
lk: Tourism is one of Sri Lanka's biggest earners. Booking, replies and itineraries are increasingly automated; guest care, chefs, guides and events stay hands-on.

## path: Chef and culinary
jobs: 35-1011
best-for: early; mid
choose-if: You love food and working in a kitchen.
learn: Culinary techniques; Food safety; Menu costing; Leading a kitchen
first-step: Design and cost a five-dish menu using Sri Lankan ingredients.

## path: Hotel and operations management
jobs: 11-9081
best-for: mid; senior
choose-if: You want to run a hotel, resort or restaurant.
learn: Operations; Revenue management; Guest experience; Leading teams
first-step: Map the guest journey at one hotel and fix one weak point.

## path: Events and experiences
jobs: 13-1121
best-for: early; mid
choose-if: You like planning weddings, conferences and tours.
learn: Event planning; Supplier negotiation; Budgets; Digital promotion
first-step: Plan a small event end to end, with a budget and a supplier list.

# stage: student-early
title: First or second year of study
favour: early
headline: You have time to choose well. Pick the path with the strongest human core, then build proof of it, not only marks.
actions: Choose one path from your report and talk to two people already doing it; Build one small real project this term; Learn to use AI tools for your subject, and learn to check their output
plan: Month 1: talk to two practitioners and pick a direction; Month 2: start one portfolio project; Month 3: finish it and ask for feedback from a professional

# stage: student-final
title: Final year of study
favour: early
headline: Your first job is the goal. Show employers you can do the human part of the work, with AI handling the routine.
actions: Turn your final project into a portfolio piece employers can see; Apply for internships in your chosen path now; Prepare to explain, in interviews, how you use AI and how you check it
plan: Month 1: polish two portfolio projects; Month 2: apply to ten roles or internships in your path; Month 3: practise interviews and follow up every application

# stage: graduate
title: Just graduated
favour: early
headline: Get in the door, then move toward the work with a strong human core as fast as you can.
actions: Take a role where you learn from experienced people, even if the title is junior; Keep one portfolio project going outside work; Volunteer for client-facing or problem-solving tasks early
plan: Month 1: apply widely and keep a log; Month 2: land a role or an internship; Month 3: ask for the task nobody else wants that involves clients or judgment

# stage: pro-early
title: Working, under 2 years
favour: early
headline: You are still shaping your role. Move toward tasks that need judgment, people and responsibility.
actions: Automate your most routine task with AI and show your manager the time saved; Ask to join client calls or reviews; Pick one skill from your recommended path and learn it this quarter
plan: Month 1: track your week and find the routine hours; Month 2: automate one and measure it; Month 3: use the time for one higher-value task and report the result

# stage: pro-mid
title: Working, 2 to 5 years
favour: mid
headline: You know the work. Now own outcomes, not only tasks, and become the person who checks and directs AI.
actions: Take ownership of one process or client end to end; Become your team's go-to person for using AI well; Start building toward your recommended path with one visible project
plan: Month 1: propose an AI-assisted workflow for your team; Month 2: run it with quality checks; Month 3: present the results and ask for the next responsibility

# stage: pro-senior
title: Working, 5 to 10 years
favour: mid
headline: Your experience is your edge. Lead the change in your field instead of waiting for it.
actions: Map your team's tasks into routine and judgment work; Lead one AI pilot with clear quality checks; Mentor juniors on how to work with AI responsibly
plan: Month 1: map your team's tasks; Month 2: pilot one change with a measure of success; Month 3: share the results with leadership and propose the next step

# stage: pro-lead
title: Working, over 10 years
favour: senior
headline: Your judgment, relationships and accountability are the least exposed parts of work. Lead with them.
actions: Own decisions about where AI is used in your team or business; Build the business case, budget and risk plan; Keep your network strong: people hire and buy from people they trust
plan: Month 1: review where your team's time goes; Month 2: decide one change and who owns its results; Month 3: measure it and set the plan for the year

# stage: switching
title: Changing career
favour: early
headline: Change toward a path with a strong human core, and bring what you already know with you.
actions: List the skills from your current job that carry over; Take one short course in your new path and build one project; Talk to three people already doing the job you want
plan: Month 1: choose the path and the course; Month 2: finish the course and start a project; Month 3: apply with the project and your transferable experience

# where: 47-2111
degree: no
lk: Solar, construction and building maintenance are growing in Sri Lanka, and electricians are needed abroad too.

# where: 47-2152
degree: no
lk: Every new building and hotel needs plumbing; skilled plumbers are in demand at home and in the Gulf.

# where: 49-3023
degree: no
lk: Vehicles, hybrids and EVs all need trained technicians.

# where: 35-1011
degree: no
lk: Tourism and hotels keep chefs in demand, in Sri Lanka and overseas.

# where: 49-9071
degree: no
lk: Factories, hotels and apartments need people who can fix things on site.

# where: 29-2061
degree: no
lk: Care work is growing at home and abroad; check the qualification each country asks for.

# where: 39-9011
degree: no
lk: Childcare and early education need trusted people.

# where: 29-1141
degree: yes
lk: Nurses are needed in Sri Lanka and in many countries recruiting from here.

# where: 29-1123
degree: yes
lk: Physiotherapy demand grows with an ageing population and sports.

# where: 17-2051
degree: yes
lk: Infrastructure and construction need engineers on site.

# where: 17-2071
degree: yes
lk: Solar and energy projects need electrical engineers.

# where: 11-9111
degree: yes
lk: Private hospitals and clinics are expanding.

# where: 11-2022
degree: yes
lk: Every growing company needs people who can win clients.

# where: 11-3121
degree: yes
lk: Companies need people leaders as work changes.

# where: 27-2012
degree: yes
lk: Video demand from brands and creators keeps growing.

# aliases
software engineer; software developer; developer; programmer; coder; full stack developer; backend developer; frontend developer => 15-1252 | computer-science
associate software engineer; intern software engineer => 15-1252 | computer-science
qa engineer; software tester; quality assurance => 15-1253 | computer-science
web developer; wordpress developer => 15-1254 | computer-science
ui designer; ux designer; ui/ux designer; product designer => 15-1255 | graphic-design
graphic designer; designer; visual designer; creative designer => 27-1024 | graphic-design
art director; creative director => 27-1011 | graphic-design
animator; motion designer; 3d artist => 27-1014 | graphic-design
ai engineer; machine learning engineer; ml engineer; prompt engineer => 15-1299 | ai-engineering
data scientist => 15-2051 | data-science
data analyst; business intelligence analyst; bi analyst => 15-2051 | data-science
data engineer => 15-1243 | data-science
devops engineer; cloud engineer; site reliability engineer => 15-1244 | computer-science
network engineer; system administrator; sysadmin => 15-1244 | it-networking
it support; helpdesk; technical support => 15-1232 | it-networking
cybersecurity analyst; security engineer => 15-1212 | it-networking
business analyst => 15-1211 | business
project manager; product manager; scrum master => 11-1021 | business
hr executive; human resources executive; recruiter => 13-1071 | business
operations executive; operations manager => 11-1021 | business
management trainee => 13-1111 | business
data entry operator; bpo executive; back office executive => 43-9021 | business
call centre agent; call center agent; customer service executive; customer support => 43-4051 | business
office assistant; admin executive; secretary => 43-6014 | business
receptionist; front office executive => 43-4081 | hospitality
accountant; accounts executive; auditor => 13-2011 | accounting
bookkeeper; accounts assistant => 43-3031 | accounting
financial analyst; investment analyst => 13-2051 | accounting
bank officer; bank teller; banking assistant => 43-3071 | accounting
digital marketer; digital marketing executive; seo specialist; marketing executive => 13-1161 | marketing
social media manager; social media executive => 13-1161 | marketing
marketing manager; brand manager => 11-2021 | marketing
content writer; copywriter => 27-3043 | marketing
pr executive; public relations => 27-3031 | marketing
sales executive; sales representative => 41-4012 | marketing
video editor; editor => 27-4032 | media
photographer => 27-4021 | media
videographer; cameraman; camera operator => 27-4031 | media
journalist; reporter => 27-3023 | media
translator => 27-3091 | media
teacher; school teacher => 25-2031 | education
lecturer => 25-1022 | education
nurse => 29-1141 | health
doctor; medical officer => 29-1216 | health
pharmacist => 29-1051 | health
lawyer; attorney; attorney-at-law => 23-1011 | law
civil engineer => 17-2051 | engineering
electrical engineer => 17-2071 | engineering
mechanical engineer => 17-2141 | engineering
quantity surveyor => 17-2051 | engineering
architect => 17-1011 | engineering
chef; cook => 35-1011 | hospitality
electrician => 47-2111 |
plumber => 47-2152 |
mechanic => 49-3023 |
tuk tuk driver; three wheeler driver; taxi driver => 53-3054 |
driver; lorry driver; truck driver => 53-3032 |
garment machine operator; sewing machine operator => 51-6031 |
cashier => 41-2011 |
shop assistant; sales assistant => 41-2031 |
security guard => 33-9032 |
farmer => 11-9013 |
ai consultant; ai specialist; ai strategist; ai automation specialist; ai implementation consultant => 13-1111 + 15-1221 | ai-engineering
ai product manager => 11-1021 + 15-1221 | ai-engineering
ai researcher; research scientist => 15-1221 | ai-engineering
ai trainer; data annotator; data labeller; data labeler => 15-1299 + 43-9021 | ai-engineering
consultant; management consultant; business consultant; strategy consultant => 13-1111 | business
it consultant; technology consultant; erp consultant; sap consultant; salesforce consultant => 15-1211 | computer-science
marketing consultant => 13-1111 + 13-1161 | marketing
hr consultant => 13-1111 + 13-1071 | business
financial consultant; financial advisor; financial planner; wealth manager => 13-2052 | accounting
loan officer; credit officer => 13-2072 | accounting
insurance agent; insurance advisor => 41-3021 | marketing
real estate agent; property agent; realtor => 41-9022 | marketing
content creator; youtuber; influencer; tiktoker; vlogger => 27-3043 + 27-4032 | media
podcaster => 27-3043 + 27-2012 | media
community manager => 27-3031 + 13-1161 | marketing
performance marketer; growth marketer; email marketer => 13-1161 | marketing
technical writer => 27-3042 | marketing
product owner => 11-1021 + 15-1211 | business
solutions architect; software architect => 15-1252 + 15-1211 | computer-science
cloud architect => 15-1244 + 15-1211 | computer-science
mobile app developer; app developer; android developer; ios developer; flutter developer => 15-1252 | computer-science
game developer => 15-1252 + 27-1014 | computer-science
ux researcher => 15-1255 + 13-1161 | graphic-design
interior designer => 27-1025 | graphic-design
fashion designer => 27-1022 | graphic-design
illustrator; artist; painter artist => 27-1013 | graphic-design
film director; director; producer => 27-2012 | media
musician; singer => 27-2042 | media
statistician => 15-2041 | data-science
economist => 19-3011 | business
ceo; founder; entrepreneur; business owner; managing director => 11-1011 | business
sales manager => 11-2022 | marketing
hr manager => 11-3121 | business
training manager; trainer; corporate trainer => 13-1151 | education
logistics executive; logistics coordinator; supply chain executive; supply chain analyst => 13-1081 | business
procurement executive; purchasing officer; procurement manager => 11-3061 | business
compliance officer => 13-1041 | business
event planner; event manager; wedding planner => 13-1121 | hospitality
travel agent => 41-3041 | hospitality
flight attendant; air hostess; cabin crew => 53-2031 |
pilot => 53-2011 |
bus driver => 53-3052 |
uber driver; pickme driver; ride hailing driver; cab driver => 53-3054 |
delivery rider; delivery driver; courier; food delivery rider => 43-5021 |
paralegal; legal assistant => 23-2011 | law
tutor; private tutor; home tutor => 25-3041 | education
primary teacher; primary school teacher => 25-2021 | education
psychologist; counsellor; counselor; therapist => 19-3033 | health
social worker => 21-1021 |
physiotherapist; physical therapist => 29-1123 | health
dentist => 29-1021 | health
veterinarian; vet => 29-1131 | health
pharmacy assistant => 29-2052 | health
caregiver; carer; nursing assistant => 31-1131 | health
fitness trainer; gym instructor; personal trainer; yoga instructor => 39-9031 |
hairdresser; barber; beautician => 39-5012 |
police officer => 33-3051 |
firefighter => 33-2011 |
construction worker; labourer; laborer; mason => 47-2061 |
carpenter => 47-2031 |
welder => 51-4121 |
painter => 47-2141 |
waiter; waitress; steward => 35-3031 | hospitality
bartender => 35-3011 | hospitality
housekeeper; cleaner; maid => 37-2012 |
childcare worker; nanny => 39-9011 |
farm worker; agricultural worker; plantation worker; tea plucker => 45-2092 |
tractor driver => 45-2091 |
gardener; landscaper => 37-3011 |
