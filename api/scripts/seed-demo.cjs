// LOCAL ONLY. Fills the whole portal with realistic-looking people and work, so every page has something to show.
//   add:    docker compose exec -T api node - < api/scripts/seed-demo.cjs
//   remove: docker compose exec -T api node - remove < api/scripts/seed-demo.cjs
// Everything it creates has an id starting with "de000000-", which is how "remove" finds it again.
// Adding also clears the plain placeholder rows older test runs left ("Seed task.", "Test notice: ...", "Test 4").
const { PrismaClient } = require('@prisma/client');

if (!/@(db|localhost|127\.0\.0\.1):/.test(process.env.DATABASE_URL || '')) throw new Error('Not a local database.');
const prisma = new PrismaClient();
const PREFIX = 'de000000-';
const REMOVE = process.argv.includes('remove');

// ---------- small helpers ----------
let seed = 20261218;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const chance = (p) => rand() < p;
const pick = (list) => list[Math.floor(rand() * list.length)];
const hex = (n) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');
const id = () => `${PREFIX}${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`;
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const NOW = Date.now();
const DAY = 86_400_000;
// A moment `days` ago at a working hour in India (IST = UTC+5:30).
const ago = (days, hour = int(9, 19), minute = int(0, 59)) => {
  const d = new Date(NOW - days * DAY);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute) - 330 * 60_000);
};
const dateOnly = (ms) => { const d = new Date(ms); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
const chunks = async (rows, fn, size = 500) => { for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size)); };

// ---------- pools ----------
const PEOPLE = [
  ['Ananya Sharma', 'Developer', 'F'], ['Rahul Verma', 'Developer', 'M'], ['Kavya Reddy', 'Developer', 'F'], ['Arjun Malhotra', 'Developer', 'M'],
  ['Ishita Kapoor', 'Designer', 'F'], ['Vivek Joshi', 'Designer', 'M'], ['Meera Pillai', 'Marketing', 'F'], ['Siddharth Rao', 'Marketing', 'M'],
  ['Neha Agarwal', 'QA Engineer', 'F'], ['Karan Singh', 'QA Engineer', 'M'], ['Pooja Mishra', 'Support', 'F'], ['Aditya Kulkarni', 'Support', 'M'],
  ['Divya Menon', 'HR', 'F'], ['Rohit Bansal', 'Sales', 'M'], ['Shruti Desai', 'Sales', 'F'], ['Harsh Vardhan', 'DevOps', 'M'],
  ['Tanvi Chauhan', 'Content Writer', 'F'], ['Manish Yadav', 'Developer', 'M'], ['Simran Kaur', 'Designer', 'F'], ['Nikhil Bhatt', 'Developer', 'M'],
  ['Riya Banerjee', 'Marketing', 'F'], ['Abhishek Tiwari', 'Developer', 'M'], ['Payal Saxena', 'Support', 'F'], ['Yash Gupta', 'Intern', 'M'],
  ['Aditi Joshi', 'Intern', 'F'], ['Varun Nambiar', 'Developer', 'M'], ['Sanya Arora', 'Content Writer', 'F'], ['Dev Patel', 'QA Engineer', 'M'],
];
const CITIES = [['Jaipur', 'Rajasthan', '302017'], ['Pune', 'Maharashtra', '411045'], ['Bengaluru', 'Karnataka', '560034'], ['Hyderabad', 'Telangana', '500081'], ['Noida', 'Uttar Pradesh', '201301'], ['Indore', 'Madhya Pradesh', '452010'], ['Lucknow', 'Uttar Pradesh', '226010'], ['Ahmedabad', 'Gujarat', '380015'], ['Chandigarh', 'Chandigarh', '160022'], ['Kolkata', 'West Bengal', '700091'], ['Nagpur', 'Maharashtra', '440010'], ['Bhopal', 'Madhya Pradesh', '462016']];
const STREETS = ['12, Shanti Nagar', 'B-204, Green Park Apartments', '45, Gandhi Road', '7/3, Lake View Colony', 'Plot 18, Sector 9', 'Flat 301, Sunrise Residency', '22, Civil Lines', '9, MG Road'];
const BLOOD = ['A+', 'B+', 'O+', 'AB+', 'O-', 'B-', 'A-'];

const TASKS = {
  Developer: ['Fix the login redirect loop on Safari', 'Add pagination to the payments list', 'Move image uploads to pre-signed S3 URLs', 'Write API tests for the refund flow', 'Upgrade Prisma to the latest minor version', 'Bring the dashboard load time under 2 seconds', 'Add rate limiting to the contact form', 'Fix the timezone bug in meeting reminders', 'Build a CSV export for the employee list', 'Set up error alerts for the API', 'Review and merge the Nandi onboarding PR', 'Fix the crash when mic permission is denied', 'Add retry to the push notification sender', 'Clean up unused npm packages', 'Add search to the Storage page', 'Write a migration for the new role names', 'Fix the broken pagination on mobile', 'Make the session expire after 30 days of no use'],
  Designer: ['Design the Diwali offer banner for Nandi', 'Create onboarding screens for Vasuki', 'Redesign the pricing section on the website', 'Prepare Play Store screenshots for 6.7 inch phones', 'Make a logo lockup for dark backgrounds', 'Design empty states for the portal', 'Create a LinkedIn carousel for the launch', 'Update the brand colour guide', 'Design the NandiRank certificate template', 'Make icons for the new Payouts page', 'Design a 404 page that matches the website'],
  Marketing: ['Plan the January campaign calendar', 'Write 5 Instagram captions for Nandi tips', 'Collect 10 customer testimonials', 'Check keywords for "voice assistant in Hindi"', 'Send the weekly newsletter', 'Prepare the Play Store listing text', 'Reach out to 20 college clubs for NandiRank', 'Record a 30 second demo reel of Vasuki', 'Update the press kit with new screenshots', 'Run the WhatsApp broadcast for the offer'],
  'QA Engineer': ['Test the payment flow on 5 Android phones', 'Regression test the Tasks page', 'Write test cases for offer letters', 'Check all emails in Gmail, Outlook and Apple Mail', 'Test the app with a slow 3G connection', 'Verify the refund report matches Razorpay', 'Test the meeting room with 8 people', 'Retest the 12 issues marked fixed this week'],
  Support: ['Reply to the pending Nandi support emails', 'Update the refund FAQ', 'Call 5 customers whose activation failed', 'Tag and close resolved bug reports', 'Write a help article for resetting the activation code', 'Check the Support inbox every 2 hours and reply', 'Prepare the weekly support summary'],
  HR: ['Send offer letters to the 3 shortlisted candidates', 'Update the leave policy document', 'Schedule interviews for the QA role', 'Collect joining documents from the new hires', 'Prepare the onboarding checklist', 'Update responsibilities for each role', 'Shortlist 15 resumes for the design intern role'],
  Sales: ['Follow up with 15 leads from the website form', 'Prepare a proposal for the school app enquiry', 'Update the CRM sheet with this week\'s calls', 'Schedule 4 product demos', 'Call every lead that asked for a quote last week', 'Prepare the pricing deck for coaching institutes'],
  DevOps: ['Renew the SSL certificate', 'Check that the daily database backup restores', 'Find idle resources to cut the server bill', 'Set up alerts for disk usage above 80 percent', 'Rotate the API keys used by the portal', 'Write the steps to restore the server from scratch', 'Move logs older than 30 days to cheap storage'],
  'Content Writer': ['Write a blog post: how Nandi helps with daily routines', 'Proofread the terms and privacy pages', 'Write 3 case studies for the website', 'Write the NandiRank exam tips guide', 'Rewrite the Careers page copy', 'Write the release notes for Vasuki 1.2'],
  Intern: ['Test the signup flow and note every problem', 'Collect competitor pricing in a sheet', 'Read the onboarding guide and list what is unclear', 'Find 30 colleges with active coding clubs', 'Resize the 20 product photos for the website'],
};
const TASK_NOTES = ['Please finish this by the due date and attach a short proof (a screenshot or a link) when done.', 'Take your time to do it properly. If anything is unclear, ask in the comments.', 'This is needed before the weekend release. Add a screenshot as proof.', 'Share the link or a short note about what you changed when you hand it in.', 'Keep it simple and test it once on your phone before submitting.', 'Check the old version first, then make the change. Mention what was different.'];
const PROOF_TEXT = ['Done. Tested on Chrome and Safari, works fine.', 'Completed and checked on my phone as well. Screenshot attached in the link.', 'All finished. I also fixed a small spacing issue I found on the way.', 'Done, please have a look. Happy to change anything.', 'Finished and verified with 3 test accounts.', 'Completed. Notes are in the document linked above.'];
const PROOF_LINK = ['https://github.com/nandivex/portal/pull/', 'https://github.com/nandivex/nandi-app/pull/', 'https://www.figma.com/file/nx', 'https://docs.google.com/document/d/nx'];
const APPROVE_NOTE = ['Looks good, approved.', 'Nice work, thanks.', 'Approved. Clean and on time.', 'Good. This is exactly what we wanted.', 'Approved, thank you.'];
const REJECT_NOTE = ['The mobile view is missing in the screenshot. Please add it and submit again.', 'Link does not open. Please share it with view access.', 'Almost there. The last step is still not done, please finish it.', 'Please test it once more, I still see the problem on Safari.', 'The proof does not show the final result. Add a screenshot of the finished page.'];
const COMMENTS = [['Which phone model should I test on?', 'Please use any Android 12 or newer. A Redmi or Samsung is fine.'], ['Can I get one more day for this?', 'Yes, new due date is fine. Please update when you are close.'], ['Should this also change the old users?', 'Only new users for now.'], ['I am blocked on access to the staging server.', 'Access has been given, please check again.']];

const WORK = {
  Developer: ['Fixed the login redirect on Safari', 'Reviewed two pull requests', 'Wrote tests for the refund API', 'Worked on the payments list pagination', 'Fixed a timezone issue in reminders', 'Updated the Prisma queries for speed', 'Deployed the portal to staging', 'Helped QA reproduce a crash'],
  Designer: ['Finished the offer banner', 'Exported assets for the Android team', 'Worked on the pricing section layout', 'Updated icons for the portal', 'Made 3 social media posts', 'Reviewed the new screens with the developers'],
  Marketing: ['Scheduled this week\'s Instagram posts', 'Replied to comments and DMs', 'Prepared the newsletter draft', 'Shared the offer with 4 WhatsApp groups', 'Checked campaign numbers', 'Wrote captions for the reel'],
  'QA Engineer': ['Tested the payment flow on 3 phones', 'Logged 4 new issues', 'Retested fixed issues', 'Wrote test cases for the meeting room', 'Checked emails in Gmail and Outlook'],
  Support: ['Replied to 18 support emails', 'Closed 6 resolved bug reports', 'Called 3 customers about activation', 'Updated the FAQ', 'Checked the Support inbox through the day'],
  HR: ['Sent 2 offer letters', 'Scheduled interviews for next week', 'Collected joining documents', 'Updated the leave policy', 'Shortlisted 10 resumes'],
  Sales: ['Called 12 leads from the website', 'Sent 3 proposals', 'Held a product demo', 'Updated the CRM sheet', 'Followed up on pending quotes'],
  DevOps: ['Checked server load and logs', 'Restored a backup to test it', 'Renewed a certificate', 'Cleaned up old log files', 'Updated server packages'],
  'Content Writer': ['Wrote the first draft of a blog post', 'Proofread the terms page', 'Edited release notes', 'Researched keywords for the next article'],
  Intern: ['Tested the signup flow', 'Filled the competitor sheet', 'Read the onboarding guide', 'Helped with photo resizing'],
};
const NEXT = ['Continue the same work tomorrow', 'Start on the next task in the list', 'Finish the pending review comments', 'Test everything once more and submit', 'Follow up on the open items'];
const BLOCKERS = ['Waiting for the final copy from content', 'Need access to the Play Console', 'Staging server was down for 2 hours', 'Waiting for design approval', 'Internet was slow in the afternoon'];
const REVIEW_NOTES = ['Good update, thanks.', 'Please add a bit more detail next time.', 'Nice progress this week.', 'Noted. I will get you the access today.'];

const AREAS = {
  Nandi: ['Voice stops after 2 minutes on Android 13', 'Wake word triggers on TV audio', 'Hindi commands are not recognised in noisy rooms', 'Reminder sounds twice at the same time'],
  Vasuki: ['Ring animation stutters on low-end phones', 'Notification does not open the right chat', 'Voice picker shows the wrong default'],
  NandiRank: ['Result page shows a wrong rank when marks are tied', 'Timer resets after a page reload', 'Certificate PDF is cut off on A4', 'Trainer cannot see the payout balance'],
  Portal: ['Tasks page is slow with many people', 'The bell shows old notifications', 'Date picker opens behind the dialog', 'Search in Storage ignores capital letters', 'Standup page loses text if the tab sleeps'],
  Website: ['Contact form shows no success message', 'Logo is blurry on retina screens', 'Careers page link is broken in the footer', 'Pricing page overflows on small phones'],
  Billing: ['Invoice shows the wrong GST number', 'Refund is not reflected in the report'],
  'Android app': ['App crashes on Samsung A series after the update', 'Back button exits the app instead of going back'],
  Servers: ['CPU spikes around 3 AM every night', 'Disk is 80 percent full on the logs volume'],
  Email: ['Welcome email lands in spam on Gmail', 'Reset link expires too early'],
  Design: ['Button radius is different across pages', 'Dark mode contrast is too low in tables'],
};
const ENV = ['Chrome 131 on Windows 11', 'Safari on iPhone 14', 'Redmi Note 12, Android 13', 'Samsung Galaxy A34, Android 14', 'Firefox on Ubuntu', 'Edge on Windows 10', 'Pixel 7, Android 15'];
const FIX_NOTES = ['Fixed in the latest build. Please check.', 'Root cause was a missing null check. Patched and tested.', 'Changed the query and added a test. Please verify.', 'Deployed the fix to production.'];
const SEND_BACK = ['Still happening on my phone. Please look again.', 'Works now but the second case is still broken.'];

const ANNOUNCE = [
  ['Office closed on Friday', 'The office will stay closed this Friday for a local holiday. Please plan your work accordingly and post your standup from home.'],
  ['New standup timing from Monday', 'From Monday the daily standup window opens at 5 PM and closes at 11 PM. Please post before you log off.'],
  ['Welcome our new teammates', 'Please welcome the people who joined this week. Say hello and help them with the first few tasks.'],
  ['Please update your profile photo', 'Everyone, please add a clear profile photo. It helps in meetings and on the Employees page.'],
  ['Server maintenance on Sunday', 'We will update the servers on Sunday from 2 AM to 4 AM. The portal and apps may be down for a few minutes.'],
  ['Nandi 1.4 is live', 'The new Nandi version is on the Play Store. Update your phones and report anything odd under Issues.'],
  ['Team lunch this Saturday', 'We are having a team lunch this Saturday at 1 PM. Reply in the meeting chat if you are coming.'],
  ['Reminder: submit proof for pending tasks', 'Some tasks are waiting for proof. Please hand them in this week so they can be reviewed.'],
  ['Diwali holidays', 'The office is closed for Diwali from Thursday to Sunday. Wishing everyone and their families a happy Diwali.'],
  ['Security reminder', 'Please do not share your password or activation codes on chat. Use the reset link if you forget your password.'],
  ['Monthly all-hands next week', 'We will hold the monthly all-hands on Wednesday at 4 PM. Bring one thing you are proud of from this month.'],
  ['New laptop policy', 'If your laptop is slower than usual, tell HR. We are replacing old machines this quarter.'],
];

const MEETINGS = [['Daily standup', 15], ['Sprint planning', 60], ['Nandi release review', 45], ['Design sync', 30], ['Marketing weekly', 30], ['Support review', 30], ['One-on-one: product', 30], ['NandiRank roadmap', 60], ['Candidate interview: QA role', 45], ['Monthly all-hands', 60], ['Bug triage', 30], ['Vasuki launch plan', 45], ['Client call: school app', 40]];
const AGENDA = ['1. What we did yesterday\n2. What is planned today\n3. Blockers', '1. Review open tasks\n2. Pick work for the week\n3. Assign owners', '1. Demo of the new build\n2. Open bugs\n3. Release decision'];

const BUG_TITLES = {
  nandi: ['App closes when I say hello', 'Voice does not respond in the car', 'Reminder did not ring', 'Activation code not accepted', 'Battery drains fast overnight', 'Hindi words are written wrong', 'Cannot change the voice'],
  vasuki: ['Chat history disappeared after update', 'Voice cuts in the middle', 'Ring looks blank on my phone', 'Cannot sign in again', 'Sound is too quiet'],
};
const DEVICES = ['Redmi Note 11', 'Samsung Galaxy M31', 'OnePlus Nord CE 3', 'Realme 9 Pro', 'Vivo Y22', 'Pixel 6a', 'Samsung Galaxy S22', 'iQOO Z7', 'Motorola G54', 'Oppo A78'];
const CUSTOMERS = ['Aman Gupta', 'Pallavi Joshi', 'Sandeep Rawat', 'Nisha Thakur', 'Rakesh Pandey', 'Lakshmi Iyer', 'Gurpreet Singh', 'Mohammed Faiz', 'Sunita Devi', 'Amit Chopra', 'Deepika Nair', 'Vikas Dubey', 'Anjali Mehra', 'Tarun Khanna', 'Swati Jain', 'Imran Shaikh', 'Bhavna Patel', 'Ramesh Naidu', 'Komal Sinha', 'Ajay Rathore', 'Preeti Chawla', 'Sachin Pawar', 'Rekha Kumari', 'Naveen Reddy', 'Madhuri Kale', 'Ashok Mahto', 'Farah Khan', 'Jatin Arora', 'Shalini Bose', 'Pranav Kulkarni'];
const COMPANIES = ['Sharma Coaching Centre', 'Green Valley School', 'Bright Minds Academy', 'Urban Cafe Co.', 'Kapoor Textiles', 'Medico Plus Clinic', 'Starlight Events', 'Fresh Basket Grocers', 'Apex Fitness Club', 'TechNova Solutions', 'Lotus Realty', 'Rao & Sons Traders', null, null, null];
// Each topic has messages that fit it, so a row never says one thing and asks for another.
const ENQUIRIES = {
  'Mobile app development': ['We need a mobile app for our grocery store with ordering and delivery tracking. What would the timeline be?', 'Our school wants a parent communication app. Could we get a demo this week?', 'I run a gym and want an app for class booking and payments. What is the rough cost?'],
  'Website development': ['I want a simple website for my clinic with appointment booking. Please call me to discuss.', 'We need a new website for our textile business with a product catalogue and a WhatsApp enquiry button.', 'Our old website is slow and not mobile friendly. Can you rebuild it?'],
  'Nandi for my business': ['Interested in using Nandi for our customer care team. Do you have a business plan?', 'Can Nandi be used by our 12 field staff for daily reminders? Please share pricing for a team.'],
  'NandiRank for my institute': ['We run a coaching institute with around 400 students and want to take our tests online. Can you share how NandiRank works and the cost?', 'Our college wants to hold monthly mock tests with rank lists. Is there a plan for institutes?'],
  'AI voice assistant': ['Can you build an AI assistant that answers customer questions in Hindi and English?', 'We want a voice assistant for our reception that answers common questions. Is this something you build?'],
  'Support and maintenance': ['Looking for a team to maintain our existing website. It is built in WordPress and is slow.', 'Our app has some crashes after the last Android update. Do you offer a monthly support plan?'],
  Partnership: ['We would like to partner with you for college workshops. Please let us know who to speak to.', 'We are a small agency and want to resell your apps to our clients. Is there a partner programme?'],
  'Something else': ['I have an idea for an app and would like to discuss if it is possible. Please call me.', 'Not sure which of your services fits us. Could someone call and explain?'],
};
const TOPICS = Object.keys(ENQUIRIES);
const BUDGETS = ['Under ₹50,000', '₹50,000 – ₹1,50,000', '₹1,50,000 – ₹5,00,000', 'Above ₹5,00,000', 'Not sure yet'];
const SKILLS = { CAREER: ['React and Node.js', 'UI and UX design', 'Digital marketing', 'Flutter and Android', 'QA and testing', 'Content writing'], INTERNSHIP: ['Web development', 'Graphic design', 'Social media', 'Content writing', 'Data entry and research'] };

const IPS = ['103.48.196.', '49.36.112.', '106.215.88.', '152.58.34.', '223.185.12.'];
const UAS = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1', 'Mozilla/5.0 (Linux; Android 14; SM-A346E) Chrome/131.0 Mobile Safari/537.36', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Safari/605.1.15'];

const startsWithPrefix = { startsWith: PREFIX };

async function removeAll() {
  const out = {};
  for (const [name, model] of [['issue', prisma.issue], ['announcement', prisma.announcement], ['meeting', prisma.meeting], ['bugReport', prisma.bugReport], ['contactMessage', prisma.contactMessage], ['careerInterest', prisma.careerInterest], ['hrDocument', prisma.hrDocument], ['loginEvent', prisma.loginEvent], ['user', prisma.user]]) {
    out[name] = (await model.deleteMany({ where: { id: startsWithPrefix } })).count;
  }
  return out;
}

(async () => {
  const gone = await removeAll();
  if (REMOVE) return console.log('removed', JSON.stringify(gone));

  // Old placeholder rows from earlier test runs.
  const junk = {
    tasks: (await prisma.task.deleteMany({ where: { OR: [{ description: { startsWith: 'Seed task' } }, { description: 'Finish this and hand in a short proof.' }] } })).count,
    issues: (await prisma.issue.deleteMany({ where: { description: { startsWith: 'Steps: open the page, try the action' } } })).count,
    announcements: (await prisma.announcement.deleteMany({ where: { body: { startsWith: 'Test notice:' } } })).count,
    meetings: (await prisma.meeting.deleteMany({ where: { title: { startsWith: 'Test' } } })).count,
  };

  const managers = await prisma.user.findMany({ where: { role: { in: ['Founder', 'Co-Founder', 'Admin'] }, NOT: { id: startsWithPrefix } }, select: { id: true, name: true } });
  if (!managers.length) throw new Error('No Founder, Co-Founder or Admin found.');
  const boss = () => pick(managers);

  // ---- roles ----
  const roleNames = [...new Set(PEOPLE.map((p) => p[1]))];
  for (const name of roleNames) await prisma.role.upsert({ where: { nameKey: name.toLowerCase() }, create: { id: id(), name, nameKey: name.toLowerCase() }, update: {} });

  // ---- people ----
  const people = PEOPLE.map(([name, role, gender], i) => {
    const [first, ...rest] = name.split(' ');
    const joined = ago(int(20, 520), 10);
    const city = pick(CITIES);
    const active = ago(rand() * 4, int(9, 21));
    return { id: id(), name, role, gender, email: `${first.toLowerCase()}.${rest.join('').toLowerCase()}@nandivex.com`, joined, city, active, invited: i >= PEOPLE.length - 2 };
  });
  await prisma.user.createMany({
    data: people.map((p, i) => ({
      id: p.id, name: p.name, email: p.email, role: p.role, passwordHash: 'x', mustChangePassword: p.invited,
      canAssignTasks: i === 0 || i === 4, isHr: p.role === 'HR', status: p.invited ? 'INVITED' : 'ACTIVE',
      joiningDate: dateOnly(p.joined), designation: p.role === 'Intern' ? 'Intern' : `${p.role}${i % 5 === 0 ? ' (Senior)' : ''}`,
      reportingContact: boss().name, createdAt: p.joined, lastLoginAt: p.invited ? null : p.active, lastActiveAt: p.invited ? null : p.active,
    })),
  });
  await prisma.profile.createMany({
    data: people.map((p) => {
      const [city, state, pincode] = p.city;
      const addr = { line1: pick(STREETS), line2: '', city, state, pincode, country: 'India' };
      return {
        userId: p.id, dateOfBirth: dateOnly(Date.UTC(int(1993, 2004), int(0, 11), int(1, 28))), gender: p.gender === 'F' ? 'Female' : 'Male', bloodGroup: pick(BLOOD),
        phone: `+91 ${pick(['98', '97', '96', '99', '88', '70', '63'])}${int(10000000, 99999999)}`, emergencyName: pick(['Suresh', 'Rakesh', 'Anita', 'Sunita', 'Mahesh']) + ' ' + p.name.split(' ').pop(),
        emergencyRelation: pick(['Father', 'Mother', 'Brother', 'Spouse']), emergencyPhone: `+91 ${pick(['98', '99', '94'])}${int(10000000, 99999999)}`, currentAddress: addr, permanentAddress: addr,
      };
    }),
  });

  const active = people.filter((p) => !p.invited);

  // ---- logins ----
  const logins = [];
  for (const p of active) for (let d = 0; d < 45; d++) {
    if (chance(0.7) && d < 40) logins.push({ id: id(), userId: p.id, success: !chance(0.05), ip: pick(IPS) + int(2, 250), userAgent: pick(UAS), createdAt: ago(d + rand() * 0.3, int(8, 20)) });
  }
  await chunks(logins, (rows) => prisma.loginEvent.createMany({ data: rows }));

  // ---- tasks ----
  const tasks = [], items = [], subs = [], subItems = [], comments = [];
  for (const p of active) {
    const pool = shuffle(TASKS[p.role] || TASKS.Developer);
    const count = int(9, 16);
    for (let n = 0; n < count; n++) {
      const title = pool[n % pool.length] + (n >= pool.length ? ' (round 2)' : '');
      const created = ago(rand() * 75, int(9, 18));
      const due = dateOnly(created.getTime() + int(2, 9) * DAY);
      const by = boss();
      const r = rand();
      const status = r < 0.18 ? 'PENDING' : r < 0.28 ? 'SUBMITTED' : r < 0.36 ? 'REJECTED' : r < 0.9 ? 'APPROVED' : 'PENDING';
      // Things already past their date should not stay open and untouched forever, except a few that are "missed".
      const taskId = id();
      const done = status === 'APPROVED' ? new Date(Math.min(NOW - DAY, created.getTime() + int(1, 8) * DAY)) : null;
      tasks.push({ id: taskId, title, description: pick(TASK_NOTES), assigneeId: p.id, createdById: by.id, dueDate: due, assignedAt: created, status, completedAt: done, createdAt: created, updatedAt: done || created });
      if (chance(0.6)) items.push({ id: id(), taskId, role: 'BRIEF', kind: 'TEXT', text: pick(TASK_NOTES), createdAt: created });
      if (chance(0.25)) items.push({ id: id(), taskId, role: 'BRIEF', kind: 'LINK', url: pick(PROOF_LINK) + int(10, 400), description: 'Reference', createdAt: created });
      if (status !== 'PENDING') {
        const attempts = status === 'REJECTED' ? 1 : status === 'APPROVED' && chance(0.2) ? 2 : 1;
        for (let a = 1; a <= attempts; a++) {
          const at = new Date(created.getTime() + a * int(1, 3) * DAY);
          const last = a === attempts;
          const decision = last ? (status === 'APPROVED' ? 'APPROVED' : status === 'REJECTED' ? 'REJECTED' : null) : 'REJECTED';
          const subId = id();
          const reviewed = decision ? new Date(at.getTime() + int(1, 20) * 3_600_000) : null;
          subs.push({ id: subId, taskId, attempt: a, note: chance(0.5) ? pick(PROOF_TEXT) : null, submittedAt: at, decision, reviewNote: decision === 'APPROVED' ? pick(APPROVE_NOTE) : decision === 'REJECTED' ? pick(REJECT_NOTE) : null, reviewedById: decision ? by.id : null, reviewedAt: reviewed });
          subItems.push({ id: id(), taskId, role: 'PROOF', submissionId: subId, kind: 'LINK', url: pick(PROOF_LINK) + int(10, 400), description: 'Proof', createdAt: at });
          if (chance(0.7)) subItems.push({ id: id(), taskId, role: 'PROOF', submissionId: subId, kind: 'TEXT', text: pick(PROOF_TEXT), createdAt: at });
        }
      }
      if (chance(0.12)) {
        const [q, ans] = pick(COMMENTS);
        comments.push({ id: id(), taskId, authorId: p.id, authorName: p.name, body: q, createdAt: new Date(created.getTime() + 3_600_000 * int(2, 20)) });
        comments.push({ id: id(), taskId, authorId: by.id, authorName: by.name, body: ans, createdAt: new Date(created.getTime() + 3_600_000 * int(21, 40)) });
      }
    }
  }
  await chunks(tasks, (rows) => prisma.task.createMany({ data: rows }));
  await chunks(subs, (rows) => prisma.taskSubmission.createMany({ data: rows }));
  await chunks([...items, ...subItems], (rows) => prisma.taskItem.createMany({ data: rows }));
  await chunks(comments, (rows) => prisma.taskComment.createMany({ data: rows }));

  // ---- daily updates ----
  const updates = [], updateItems = [];
  for (const p of active) {
    const pool = WORK[p.role] || WORK.Developer;
    for (let d = 1; d <= 42; d++) {
      const day = new Date(NOW - d * DAY);
      const dow = new Date(day.getTime() + 330 * 60_000).getUTCDay();
      if (dow === 0 || !chance(dow === 6 ? 0.3 : 0.86)) continue;
      const uid = id();
      const reviewed = chance(0.6);
      const by = boss();
      updates.push({ id: uid, userId: p.id, date: dateOnly(day.getTime()), plan: chance(0.8) ? pick(NEXT) : null, blockers: chance(0.12) ? pick(BLOCKERS) : null, reviewedById: reviewed ? by.id : null, reviewedAt: reviewed ? ago(d - 0.3 > 0 ? d - 0.3 : 0.1, 11) : null, reviewNote: reviewed && chance(0.3) ? pick(REVIEW_NOTES) : null, createdAt: ago(d, int(17, 21)), updatedAt: ago(d, int(17, 22)) });
      shuffle(pool).slice(0, int(2, 4)).forEach((title, position) => updateItems.push({ id: id(), updateId: uid, title, status: chance(0.82) ? 'DONE' : chance(0.7) ? 'IN_PROGRESS' : 'BLOCKED', position }));
    }
  }
  await chunks(updates, (rows) => prisma.dailyUpdate.createMany({ data: rows }));
  await chunks(updateItems, (rows) => prisma.updateItem.createMany({ data: rows }));

  // ---- issues ----
  const everyone = [...people.filter((p) => !p.invited).map((p) => ({ id: p.id, name: p.name })), ...managers];
  const issues = [], issueEvents = [], issueComments = [];
  for (let n = 0; n < 150; n++) {
    const area = pick(Object.keys(AREAS));
    const title = pick(AREAS[area]);
    const created = ago(rand() * 80, int(9, 20));
    const reporter = pick(everyone);
    const fixer = pick(active);
    const r = rand();
    const status = r < 0.3 ? 'OPEN' : r < 0.45 ? 'REVIEW' : 'CLOSED';
    const iid = id();
    const assignee = status === 'OPEN' && chance(0.6) ? pick(active) : null;
    const closedAt = status === 'CLOSED' ? new Date(created.getTime() + int(1, 9) * DAY) : null;
    issues.push({
      id: iid, title, area, status, priority: pick(['NORMAL', 'NORMAL', 'NORMAL', 'URGENT', 'LOW']),
      description: `${title}.\n\nWhat I did: opened the ${area} and tried the same thing twice.\nWhat I expected: it should work the first time.\nWhat happened: ${title[0].toLowerCase() + title.slice(1)}.\nSeen on: ${pick(ENV)}.`,
      reporterId: reporter.id, reporterName: reporter.name, fixerId: status === 'OPEN' ? null : fixer.id, fixerName: status === 'OPEN' ? null : fixer.name,
      assigneeId: assignee?.id ?? null, assigneeName: assignee?.name ?? null, createdAt: created, closedAt,
    });
    if (status !== 'OPEN') {
      const fixedAt = new Date(created.getTime() + int(1, 5) * DAY);
      issueEvents.push({ id: id(), issueId: iid, kind: 'FIXED', byName: fixer.name, note: pick(FIX_NOTES), createdAt: fixedAt });
      if (status === 'CLOSED') issueEvents.push({ id: id(), issueId: iid, kind: 'APPROVED', byName: reporter.name, note: 'Checked, it works now.', createdAt: closedAt });
      if (chance(0.15)) issueEvents.push({ id: id(), issueId: iid, kind: 'SENT_BACK', byName: reporter.name, note: pick(SEND_BACK), createdAt: new Date(fixedAt.getTime() + 3_600_000 * 5) });
    }
    if (chance(0.3)) issueComments.push({ id: id(), issueId: iid, authorId: fixer.id, authorName: fixer.name, body: pick(['Looking into this now.', 'I can reproduce it on my side too.', 'Is this happening for everyone or only some accounts?', 'Added to this week\'s list.']), createdAt: new Date(created.getTime() + 3_600_000 * int(1, 30)) });
  }
  await prisma.issue.createMany({ data: issues });
  await prisma.issueEvent.createMany({ data: issueEvents });
  await prisma.issueComment.createMany({ data: issueComments });

  // ---- announcements ----
  const ann = ANNOUNCE.map(([title, body], i) => {
    const by = boss();
    return { id: id(), title, body, createdById: by.id, createdByName: by.name, createdAt: ago(3 + i * 6 + rand() * 3, 10) };
  });
  await prisma.announcement.createMany({ data: ann });
  const reads = ann.flatMap((a) => active.filter(() => chance(0.75)).map((p) => ({ announcementId: a.id, userId: p.id, readAt: new Date(a.createdAt.getTime() + int(1, 60) * 3_600_000) })));
  await chunks(reads, (rows) => prisma.announcementRead.createMany({ data: rows }));

  // ---- meetings ----
  const meetings = [], attendees = [];
  for (let n = 0; n < 48; n++) {
    const [title, minutes] = pick(MEETINGS);
    const future = n < 14;
    const day = future ? -(n * 0.9 + 0.3) : 0.5 + (n - 14) * 0.9;
    const starts = ago(day, int(10, 17), pick([0, 15, 30]));
    const by = boss();
    const mid = id();
    const status = future && chance(0.12) ? 'pending' : 'approved';
    meetings.push({ id: mid, title, startsAt: starts, minutes, link: `https://meet.google.com/${hex(3)}-${hex(4)}-${hex(3)}`.replace(/[0-9]/g, (c) => 'abcdefghij'[c]), agenda: pick(AGENDA), notes: !future && chance(0.4) ? 'Notes: decisions were shared in the chat. Owners will update their tasks.' : null, createdById: by.id, createdByName: by.name, status, endedAt: future ? null : new Date(starts.getTime() + minutes * 60_000), createdAt: new Date(starts.getTime() - 2 * DAY) });
    const group = shuffle(active).slice(0, int(3, 10));
    for (const u of new Set([by.id, ...group.map((g) => g.id)])) attendees.push({ meetingId: mid, userId: u });
  }
  await prisma.meeting.createMany({ data: meetings });
  await prisma.meetingAttendee.createMany({ data: attendees });

  // ---- bug reports, enquiries, careers ----
  const bugs = [];
  for (let n = 0; n < 70; n++) {
    const product = chance(0.6) ? 'nandi' : 'vasuki';
    const c = pick(CUSTOMERS);
    bugs.push({ id: id(), product, title: pick(BUG_TITLES[product]), details: pick(['It started after the last update. I tried restarting the phone but it is the same.', 'Happens every time I open the app in the morning. Please check.', 'Not sure what changed, it was working fine last week.', 'I have attached my details below. Please let me know if you need anything else.']), email: `${c.toLowerCase().replace(/[^a-z]+/g, '.')}${int(1, 99)}@${pick(['gmail.com', 'gmail.com', 'yahoo.in', 'outlook.com', 'hotmail.com'])}`, name: c, activationCode: product === 'nandi' && chance(0.7) ? `NDI-${hex(4).toUpperCase()}-${hex(4).toUpperCase()}` : null, appVersion: pick(['1.3.2', '1.4.0', '1.4.1', '1.2.9']), device: pick(DEVICES), osVersion: `Android ${int(11, 15)}`, status: pick(['NEW', 'NEW', 'IN_PROGRESS', 'RESOLVED', 'RESOLVED', 'RESOLVED']), createdAt: ago(rand() * 70, int(8, 23)) });
  }
  await prisma.bugReport.createMany({ data: bugs });

  const sources = (await prisma.contactSource.findMany({ select: { label: true } })).map((s) => s.label);
  const msgs = [];
  for (let n = 0; n < 130; n++) {
    const c = pick(CUSTOMERS);
    const topic = pick(TOPICS);
    msgs.push({ id: id(), name: c, email: `${c.toLowerCase().replace(/[^a-z]+/g, '.')}${int(1, 99)}@${pick(['gmail.com', 'gmail.com', 'yahoo.in', 'outlook.com'])}`, phone: `+91 ${pick(['98', '99', '97', '88', '70'])}${int(10000000, 99999999)}`, company: pick(COMPANIES), topic, budget: pick(BUDGETS), source: sources.length ? pick(sources) : null, message: pick(ENQUIRIES[topic]), status: chance(0.7) ? 'DONE' : 'NEW', createdAt: ago(rand() * 90, int(8, 23)) });
  }
  await prisma.contactMessage.createMany({ data: msgs });

  const seen = new Set(), interest = [];
  for (let n = 0; n < 70; n++) {
    const kind = chance(0.55) ? 'INTERNSHIP' : 'CAREER';
    const c = pick(CUSTOMERS);
    const email = `${c.toLowerCase().replace(/[^a-z]+/g, '.')}${int(1, 99)}@gmail.com`;
    const area = pick(SKILLS[kind]);
    if (seen.has(`${email}${kind}${area}`)) continue;
    seen.add(`${email}${kind}${area}`);
    interest.push({ id: id(), name: c, email, kind, area, links: chance(0.5) ? `https://www.linkedin.com/in/${c.toLowerCase().replace(/[^a-z]+/g, '-')}` : null, createdAt: ago(rand() * 60, int(8, 23)) });
  }
  await prisma.careerInterest.createMany({ data: interest });

  // ---- HR letters ----
  const hr = [];
  const OFFER_ROLES = ['Developer', 'Designer', 'QA Engineer', 'Marketing', 'Content Writer', 'Intern', 'Support', 'Sales'];
  const STAT = ['draft', 'sent', 'sent', 'viewed', 'accepted', 'accepted', 'accepted', 'declined', 'withdrawn'];
  for (let n = 0; n < 28; n++) {
    const c = pick(CUSTOMERS);
    const role = pick(OFFER_ROLES);
    const status = pick(STAT);
    const created = ago(rand() * 85, int(10, 18));
    const joins = new Date(created.getTime() + int(10, 30) * DAY).toISOString().slice(0, 10);
    const till = new Date(created.getTime() + 10 * DAY).toISOString().slice(0, 10);
    const sent = status === 'draft' ? null : new Date(created.getTime() + 3_600_000 * 4);
    const answered = status === 'accepted' || status === 'declined' ? new Date(created.getTime() + int(1, 5) * DAY) : null;
    hr.push({
      id: id(), kind: 'offer', name: c, email: `${c.toLowerCase().replace(/[^a-z]+/g, '.')}${int(1, 99)}@gmail.com`,
      fields: { location: pick(['Remote', 'Remote', 'Jaipur', 'Hybrid, Noida']), validTill: till, designation: role, joiningDate: joins, compensation: role === 'Intern' ? 'Unpaid internship with a certificate and a letter of recommendation.' : 'No salary for the first two months.' },
      body: `Dear ${c},\n\nWe are pleased to offer you the position of ${role} at NandiVex Technologies. We look forward to building with you.\n\nJoining date: ${joins}\n\nYour employment is subject to the company rules, policies and terms. This offer is open till ${till}.\n\nWe look forward to welcoming you.`,
      status, respondBy: dateOnly(Date.parse(till)), createdById: boss().id, createdAt: created, sentAt: sent, viewedAt: ['viewed', 'accepted', 'declined'].includes(status) ? new Date(created.getTime() + 3_600_000 * 9) : null,
      respondedAt: answered, responseName: status === 'accepted' ? c : null, declineReason: status === 'declined' ? pick(['I accepted another offer.', 'The timing does not work for me.', 'Moving to another city.']) : null,
    });
  }
  await prisma.hrDocument.createMany({ data: hr });

  console.log('removed placeholders', JSON.stringify(junk));
  console.log(`added ${people.length} people, ${tasks.length} tasks (${subs.length} submissions), ${updates.length} daily updates, ${issues.length} issues, ${ann.length} announcements, ${meetings.length} meetings, ${bugs.length} bug reports, ${msgs.length} enquiries, ${interest.length} career sign-ups, ${hr.length} HR letters, ${logins.length} sign-ins`);
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
