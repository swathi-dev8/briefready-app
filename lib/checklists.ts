import { Kind, Tier } from "./types";
import { REL_CAP, REL_I } from "./lexicon";

export interface Slot {
  id: string;
  label: string;
  tier: Tier;
  kind: Kind;
  why: string;
  /** Any of these matching means the request speaks about this decision. */
  confirm: RegExp[];
  /** Capture group to quote instead of the whole match. */
  group?: number;
  /** Matches that mean the decision is mentioned but not settled. */
  unclear?: { re: RegExp; code: string; note: string }[];
  /** Only raised when this parent decision is mentioned. */
  dependsOn?: string;
  /** Phrases in the request that make this decision relevant. */
  triggers?: RegExp[];
  question: string;
  options?: string[];
  /** Standard check for every project of any type. */
  common?: boolean;
}

export interface ProjectType {
  id: string;
  name: string;
  detect: RegExp;
  slots: Slot[];
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
export const DATE_RE = new RegExp(
  String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:${MONTHS})\.?(?:\s+\d{4})?\b|\b(?:${MONTHS})\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b|\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b`,
  "i"
);
export const MONEY_RE =
  /(?:₹|\brs\.?|\binr\b|\busd\b|\$|€|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k\b|lakhs?\b|lacs?\b))?|\b\d[\d,]*\s?(?:rupees|dollars|usd|inr|bucks)\b/i;
const NUM = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)";

const g = (re: RegExp) => new RegExp(re.source, re.flags.replace("g", ""));

const COMMON: Slot[] = [
  {
    id: "deadline", label: "Deadline", tier: "BLOCKER", kind: "Date", common: true,
    why: "Without a calendar date the schedule and price cannot be set.",
    confirm: [DATE_RE],
    unclear: [
      { re: g(REL_I), code: "RELATIVE_DATE", note: "Relative date with no message date to anchor it." },
      { re: g(REL_CAP), code: "RELATIVE_DATE", note: "A named event, not a calendar date." },
    ],
    question: "What exact date should this be delivered or live by?",
  },
  {
    id: "budget", label: "Budget", tier: "IMPORTANT", kind: "Budget", common: true,
    why: "The budget decides how much can be built.",
    confirm: [MONEY_RE],
    unclear: [{ re: /\b(?:cheap|affordable|low[- ]cost|low budget|tight budget|flexible budget|negotiable|reasonable price)\b/i, code: "VAGUE_TERM", note: "A budget word with no figure." }],
    question: "What budget should we plan for?",
    options: ["Under a figure I will give", "Flexible within a range", "Not decided yet"],
  },
  {
    id: "done", label: "Definition of done", tier: "IMPORTANT", kind: "Constraint", common: true,
    why: "Without agreed acceptance criteria, sign-off turns into an argument.",
    confirm: [/\b(?:acceptance criteria|definition of done|considered (?:done|complete)|complete when|accepted when)\s*(?::|is|are|when)?\s+[^.;!?\n]{4,100}/i],
    unclear: [{re: /\b(?:acceptance criteria|definition of done|sign[- ]off|handover)\b/i, code: "INCOMPLETE", note: "Completion is mentioned but the criteria are not stated."}],
    question: "How will you decide that the work is finished and accepted?",
    options: ["I review and approve each stage", "A checklist we agree up front", "When it goes live"],
  },
  {
    id: "approver", label: "Who approves the work", tier: "NICE", kind: "Responsibility", common: true,
    why: "A named approver prevents feedback from several people contradicting each other.",
    confirm: [/\b(?:approv\w+|decision[- ]maker|final say|reviewed by)\b/i],
    question: "Who gives final approval?",
  },
  {
    id: "revisions", label: "Revision rounds", tier: "NICE", kind: "Constraint", common: true,
    why: "Unlimited changes are the usual source of scope creep.",
    confirm: [/\b\d+\s+(?:rounds? of )?revisions?\b|\brevision rounds?\b|\bunlimited revisions\b/i],
    question: "How many rounds of changes are included?",
    options: ["1", "2", "3", "Unlimited"],
  },
];

const CONTENT: Slot = {
  id: "content", label: "Who provides content (text, photos, logo)", tier: "IMPORTANT", kind: "Responsibility",
  why: "Late or missing content is a common reason projects slip.",
  confirm: [/\b(?:i|we|(?:the )?client)(?:['’]ll|\s+will|\s+can)?\s+(?:send|provide|share|supply|give)\s+[^.,;]{3,50}?(?=\s+(?:next|this|by|on|before|tomorrow|after|later)\b|[.,;!?]|$)/i, /\b(?:you|client)\s+(?:provide|supply|write)\s+[^.,;]{3,40}/i],
  question: "Who will provide the text, photos and logo, and by when?",
  options: ["I will provide everything", "You write the text, I give photos", "You source everything"],
};

const DESIGN_ASSETS: Slot = {
  id: "assets", label: "Brand assets (logo, colours, designs)", tier: "IMPORTANT", kind: "Constraint",
  why: "Existing brand rules change the amount of design work.",
  confirm: [/\b(?:i|we|client)(?:\s+already)?\s+(?:have|will (?:send|share|provide))\s+(?:a |the |our |my )?(?:logo|brand colou?rs?|brand guidelines|style guide|figma|mockups?|wireframes?)\b/i],
  unclear: [{re:/\b(?:logo|brand colou?rs?|brand guidelines|style guide|figma|mockups?|wireframes?)\b/i,code:"INCOMPLETE",note:"Brand assets are mentioned, but responsibility is not clear."}],
  question: "Do you have a logo, brand colours or designs we should follow?",
  options: ["Yes, I will share them", "Only a logo", "No, please create them"],
};

const SITE_SLOTS: Slot[] = [
  {
    id: "pages", label: "Pages and sections", tier: "BLOCKER", kind: "Deliverable",
    why: "The page list is the main driver of effort.",
    confirm: [new RegExp(String.raw`\b${NUM}[- ]pages?\b|\bpages?:\s*[^.]+|\b(?:home|about(?: us)?|contact(?: us)?|services|gallery|portfolio|blog|faq|pricing)\b[^.]{0,40}\b(?:page|section)s?\b`, "i")],
    unclear: [{ re: /\b(?:few|some|several|multiple) pages\b/i, code: "VAGUE_TERM", note: "No page count or list." }],
    question: "Which pages or sections should the site have?",
    options: ["One page", "3 to 5 pages", "6 or more pages"],
  },
  {
    id: "hosting", label: "Domain and hosting", tier: "IMPORTANT", kind: "Constraint",
    why: "Who owns the domain and hosting affects setup and handover.",
    confirm: [/\b(?:domain|hosting|hosted on|godaddy|namecheap|wordpress|wix|shopify|squarespace|webflow|vercel|netlify)\b/i],
    question: "Do you already have a domain and hosting?",
    options: ["I have both", "I have a domain only", "I need both", "Not sure"],
  },
  {
    id: "cms", label: "Editing content later", tier: "IMPORTANT", kind: "Constraint",
    why: "A site you can edit yourself needs a different build.",
    confirm: [/\b(?:cms|admin (?:panel|area)|edit (?:the )?content|update (?:it|content|the site) (?:myself|ourselves))\b/i],
    question: "Do you want to update the site content yourself after launch?",
    options: ["Yes, myself", "No, you will update it", "Not sure"],
  },
  DESIGN_ASSETS,
  CONTENT,
];

const ECOM_SLOTS: Slot[] = [
  {
    id: "products", label: "Number of products", tier: "BLOCKER", kind: "Constraint",
    why: "The product count changes catalogue setup and cost.",
    confirm: [new RegExp(String.raw`\b${NUM}\+?\s+(?:products?|items?|skus?)\b`, "i")],
    question: "Roughly how many products will the shop launch with?",
    options: ["Under 20", "20 to 100", "More than 100"],
  },
  {
    id: "payments", label: "Payment method", tier: "BLOCKER", kind: "Constraint",
    why: "Taking payments is the core of a shop and has legal and technical steps.",
    confirm: [/\b(?:payment gateway|online payments?|pay online|upi|cash on delivery|cod)\b/i],
    unclear: [{re:/\b(?:payments?|checkout|pay (?:me|us|directly))\b/i, code:"INCOMPLETE",note:"Payment is mentioned but its method is not settled."}],
    question: "Should customers pay online at checkout?",
    options: ["Yes, online payment", "Cash on delivery only", "Both"],
  },
  {
    id: "provider", label: "Payment provider", tier: "IMPORTANT", kind: "Constraint", dependsOn: "payments",
    why: "Each provider needs its own account, fees and set-up.",
    triggers: [/\bpayment gateway\b/i, /\bpay online\b/i, /\bcheckout\b/i],
    confirm: [/\b(?:razorpay|stripe|paypal|paytm|phonepe|cashfree|payu|ccavenue|instamojo)\b/i],
    question: "Which payment provider do you prefer?",
    options: ["Razorpay", "Stripe", "PayPal", "Not decided"],
  },
  {
    id: "refunds", label: "Refund handling", tier: "IMPORTANT", kind: "Constraint", dependsOn: "payments",
    why: "Online payment workflows need a decision about refunds.",
    triggers: [/\bpayment gateway\b/i, /\bonline payments?\b/i, /\bpay online\b/i],
    confirm: [/\b(?:refunds? (?:will|must|are|can) be [^.;!?\n]{3,80}|no refunds?)\b/i],
    question: "How should refunds and failed payments be handled?",
    options: ["Manual handling by the owner", "Automated refund workflow", "Not decided"],
  },
  {
    id: "shipping", label: "Shipping and delivery", tier: "IMPORTANT", kind: "Constraint",
    why: "Shipping rules affect checkout and integrations.",
    confirm: [/\b(?:shipping|courier|shiprocket|delhivery|dtdc|local pickup)\b/i],
    question: "How will orders be shipped, and to which regions?",
    options: ["India only", "International", "Local pickup only"],
  },
  {
    id: "tax", label: "Tax and invoices", tier: "NICE", kind: "Constraint",
    why: "Tax invoices may be required by law.",
    confirm: [/\b(?:gst|vat|tax invoices?|invoices?)\b/i],
    question: "Do you need GST or tax invoices on orders?",
  },
  ...SITE_SLOTS.filter((s) => s.id !== "pages"),
];

const WEBAPP_SLOTS: Slot[] = [
  {
    id: "auth", label: "Users and login", tier: "BLOCKER", kind: "Constraint",
    why: "Who can sign in, and as what, shapes the whole design.",
    confirm: [/\b(?:log ?in|sign[- ]?(?:in|up)|authentication|user roles?|admin and user|roles?)\b/i],
    question: "Who will use it, and do different users need different access?",
    options: ["One type of user", "Admin and normal users", "Several roles"],
  },
  {
    id: "signin", label: "Sign-in method", tier: "IMPORTANT", kind: "Constraint", dependsOn: "auth",
    why: "The sign-in method affects set-up and security.",
    triggers: [/\blog ?in\b/i, /\bsign[- ]?(?:in|up)\b/i],
    confirm: [/\b(?:google|otp|email and password|password|sso|magic link|oauth)\b/i],
    question: "How should people sign in?",
    options: ["Email and password", "Google sign-in", "Phone OTP"],
  },
  {
    id: "recovery", label: "Account recovery", tier: "IMPORTANT", kind: "Constraint", dependsOn: "auth",
    why: "Users may need a recovery path depending on the sign-in method.",
    triggers: [/\blog ?in\b/i, /\bsign[- ]?(?:in|up)\b/i],
    confirm: [/\b(?:forgot password|password reset|account recovery)\b/i],
    question: "How should users recover access if they cannot sign in?",
    options: ["Email or OTP recovery", "Admin helps users recover access", "Not decided"],
  },
  {
    id: "data", label: "Main records the app handles", tier: "BLOCKER", kind: "Constraint",
    why: "The data the app stores is the core of the build.",
    confirm: [/\b(?:track|manage|store|record|keep)\s+(?:the\s+|all\s+|our\s+|my\s+)?\w+(?:\s\w+)?/i],
    question: "What records should the app store, and who enters them?",
  },
  {
    id: "devices", label: "Devices and browsers", tier: "IMPORTANT", kind: "Constraint",
    why: "Phone support adds design and testing work.",
    confirm: [/\b(?:mobile[- ]friendly|responsive|desktop|chrome|safari|android|ios|tablet)\b/i],
    question: "Which devices must it work on?",
    options: ["Desktop only", "Desktop and phone", "Phone first"],
  },
  {
    id: "integrations", label: "Connections to other tools", tier: "IMPORTANT", kind: "Constraint",
    why: "Each integration adds work and an outside dependency.",
    confirm: [/\b(?:integrat\w+|api|whatsapp|email notifications?|sms|google (?:sheets|calendar)|zapier)\b/i],
    question: "Does it need to connect with other tools?",
    options: ["No", "Payments", "Email, SMS or WhatsApp", "Other (please list)"],
  },
  CONTENT,
];

const MOBILE_SLOTS: Slot[] = [
  {
    id: "platform", label: "Platforms", tier: "BLOCKER", kind: "Constraint",
    why: "Android, iOS or both changes the build and the cost.",
    confirm: [/\b(?:android|ios|iphone|ipad|both platforms|cross[- ]platform|flutter|react native)\b/i],
    question: "Which platforms should the app run on?",
    options: ["Android only", "iOS only", "Both"],
  },
  {
    id: "stores", label: "Store accounts and publishing", tier: "IMPORTANT", kind: "Responsibility",
    why: "Store accounts and review take time and have fees.",
    confirm: [/\b(?:play store|app store|publish|testflight|apk)\b/i],
    question: "Who will create the store accounts and publish the app?",
    options: ["I will", "You will, with my details", "Not decided"],
  },
  {
    id: "backend", label: "Backend and data", tier: "IMPORTANT", kind: "Constraint",
    why: "An existing backend saves work; a new one adds it.",
    confirm: [/\b(?:backend|api|server|firebase|supabase|database)\b/i],
    question: "Is there an existing backend or API, or must one be built?",
    options: ["Existing", "Must be built", "Not sure"],
  },
  {
    id: "offline", label: "Offline use", tier: "IMPORTANT", kind: "Constraint",
    why: "Offline support changes how data is stored.",
    confirm: [/\b(?:offline|online only|without internet)\b/i],
    question: "Should the app work without internet?",
    options: ["Yes", "No", "Only some screens"],
  },
  { ...WEBAPP_SLOTS[0], id: "auth" },
  { ...WEBAPP_SLOTS[1], id: "signin" },
  { ...WEBAPP_SLOTS[2], id: "recovery" },
];

const BRAND_SLOTS: Slot[] = [
  {
    id: "assets_list", label: "Items to deliver", tier: "BLOCKER", kind: "Deliverable",
    why: "The list of items is the scope.",
    confirm: [/\b(?:logo|business cards?|letterheads?|brand guidelines|packaging|social media kit|brochure|poster|flyer|banner|favicon)\b/i],
    question: "Which items should be delivered?",
    options: ["Logo only", "Logo and business card", "Full brand kit"],
  },
  {
    id: "formats", label: "File formats", tier: "IMPORTANT", kind: "Constraint",
    why: "Print and web need different files.",
    confirm: [/\b(?:png|svg|pdf|psd|eps|vector|print[- ]ready|cmyk|high[- ]res)\b/i],
    question: "Which file formats do you need?",
    options: ["Web (PNG, SVG)", "Print-ready PDF", "Both"],
  },
  {
    id: "concepts", label: "Number of concepts", tier: "IMPORTANT", kind: "Constraint",
    why: "More first concepts means more design time.",
    confirm: [new RegExp(String.raw`\b${NUM}\s+(?:concepts?|options|versions|directions)\b`, "i")],
    question: "How many concepts should be shown first?",
    options: ["1", "2", "3"],
  },
  {
    id: "brand_info", label: "Brand name, audience and references", tier: "IMPORTANT", kind: "Constraint",
    why: "Design needs a target audience and examples.",
    confirm: [/\b(?:brand name|tagline|target audience|competitors?|brand values|mood board|inspiration|references?)\b/i],
    question: "Can you share the brand name, who it is for, and examples you like?",
  },
];

const CONTENT_SLOTS: Slot[] = [
  {
    id: "pieces", label: "Number and type of pieces", tier: "BLOCKER", kind: "Deliverable",
    why: "The count is the scope.",
    confirm: [new RegExp(String.raw`\b${NUM}\s+(?:videos?|reels?|posts?|articles?|blogs?|blog posts|shorts|scripts?)\b`, "i")],
    question: "How many pieces do you need, and of what type?",
  },
  {
    id: "length", label: "Length", tier: "IMPORTANT", kind: "Constraint",
    why: "Length changes effort and cost.",
    confirm: [/\b\d+\s*(?:seconds?|secs?|minutes?|mins?|words?)\b/i],
    question: "How long should each piece be?",
    options: ["Under 1 minute / 500 words", "1 to 5 minutes / 1000 words", "Longer"],
  },
  {
    id: "material", label: "Script, footage or topics", tier: "IMPORTANT", kind: "Responsibility",
    why: "Raw material from the client decides how much creation is needed.",
    confirm: [/\b(?:script|footage|raw (?:video|files)|topics? list)\b/i],
    question: "Who supplies the script, footage or topics?",
    options: ["I do", "You create them", "Shared"],
  },
  {
    id: "platform_c", label: "Where it will be published", tier: "IMPORTANT", kind: "Constraint",
    why: "Each platform has its own format.",
    confirm: [/\b(?:youtube|instagram|linkedin|facebook|tiktok|twitter|website)\b/i],
    question: "Where will it be published?",
    options: ["YouTube", "Instagram", "LinkedIn", "Website"],
  },
];

export const TYPES: ProjectType[] = [
  { id: "ecommerce", name: "E-commerce website", detect: /\be-?commerce\b|\bonline (?:store|shop)\b|\bshopping cart\b|\bsell(?:ing)? (?:\w+ )?online\b|\bwebshop\b/i, slots: [...ECOM_SLOTS, ...COMMON] },
  { id: "mobile", name: "Mobile app", detect: /\bmobile app\b|\bandroid app\b|\bios app\b|\biphone app\b|\bflutter\b|\breact native\b/i, slots: [...MOBILE_SLOTS, CONTENT, ...COMMON] },
  { id: "webapp", name: "Web application", detect: /\bweb ?app\b|\bdashboard\b|\bportal\b|\bsaas\b|\badmin panel\b|\bcrm\b|\bmanagement system\b|\bbooking system\b/i, slots: [...WEBAPP_SLOTS, ...COMMON] },
  { id: "branding", name: "Branding and design", detect: /\blogo\b|\bbrand(?:ing)?\b|\bbrand identity\b|\bpackaging\b|\bbusiness card\b|\bposter\b|\bflyer\b/i, slots: [...BRAND_SLOTS, ...COMMON] },
  { id: "content", name: "Content or video", detect: /\bvideos?\b|\breels?\b|\bblog posts?\b|\bcopywriting\b|\bsocial media\b|\byoutube\b|\bvideo edit\w*/i, slots: [...CONTENT_SLOTS, ...COMMON] },
  { id: "website", name: "Website", detect: /\bweb ?sites?\b|\blanding page\b|\bweb pages?\b|\bportfolio site\b/i, slots: [...SITE_SLOTS, ...COMMON] },
  { id: "general", name: "General project", detect: /$^/, slots: [CONTENT, ...COMMON] },
];

export function detectType(text: string, override?: string): { type: ProjectType; phrase: string | null } {
  if (override) {
    const t = TYPES.find((x) => x.id === override);
    if (t) {
      const m = t.detect.exec(text);
      return { type: t, phrase: m ? m[0] : null };
    }
  }
  // Specific app types win outright; website, branding and content go to whichever is mentioned first.
  for (const id of ["ecommerce", "mobile", "webapp"]) {
    const t = TYPES.find((x) => x.id === id)!;
    const m = t.detect.exec(text);
    if (m) return { type: t, phrase: m[0] };
  }
  let best: { type: ProjectType; phrase: string; at: number } | null = null;
  for (const id of ["website", "branding", "content"]) {
    const t = TYPES.find((x) => x.id === id)!;
    const m = t.detect.exec(text);
    if (m && (!best || m.index < best.at)) best = { type: t, phrase: m[0], at: m.index };
  }
  if (best) return { type: best.type, phrase: best.phrase };
  return { type: TYPES[TYPES.length - 1], phrase: null };
}
