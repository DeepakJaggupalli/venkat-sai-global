import type { LandingCopy } from "@/components/public/landing";
import { flattenLandingCopy, type PageSections } from "@/modules/public-text/landing";

/** /employers: the landing copy and the page's own sections (the original text of scope "page:/employers"). */

export const EMPLOYERS_COPY: LandingCopy = {
  audience: "employers",
  faqAudience: "employers",
  breadcrumbs: [{ label: "Home", href: "/" }, { label: "Employers" }],
  eyebrow: "For employers",
  title: "Hire skilled people through one accountable partner",
  intro:
    "Share the roles, numbers and timelines. Venkat Sai sources, screens and trade-tests candidates for projects in India and overseas, and you follow every stage in the Employer Portal.",
  primary: { label: "Submit your workforce requirement", href: "/employers/request", id: "submit_workforce_requirement" },
  secondary: { label: "Create an employer account", href: "/sign-up?intent=employer", id: "employer_signup" },
  highlights: ["No account needed to start", "Reference number straight away", "Follow every stage in your portal"],
  benefits: {
    title: "Everything hiring needs, in one place",
    items: [
      { title: "Requirement-led sourcing", description: "Describe each role line by line — trade, positions, experience, salary and location — and we plan sourcing around it." },
      { title: "Skill checks before selection", description: "Trade tests and Venkat Sai skill assessments can be arranged before interviews, so you meet candidates who can do the work." },
      { title: "One portal for the pipeline", description: "Post jobs, review shortlists, schedule interviews and record offers in the Employer Portal with your team." },
      { title: "Overseas mobilisation support", description: "Documentation tracking and PDOT (Pre-Departure Orientation Training) coordination for candidates travelling abroad." },
      { title: "Verified organisations", description: "Employers are verified before jobs go live, which protects candidates and the reputation of every employer on the platform." },
      { title: "Fair to candidates", description: "Employers pay for recruitment services. Candidates are never charged to apply, be interviewed or be trade-tested." },
    ],
  },
  eligible: {
    title: "Who hires through Venkat Sai",
    intro: "Any organisation that needs skilled people, for one project or all year round.",
    items: [
      "Construction and infrastructure contractors",
      "Oil, gas, power and shipyard projects",
      "Factories and plants in India",
      "Employers and project companies abroad",
      "Facility and maintenance companies",
      "Companies offering internships and apprenticeships",
    ],
  },
  steps: {
    title: "From requirement to joining",
    items: [
      { title: "Share your requirement", description: "Use the requirement form or your Employer Portal. You receive a reference number straight away." },
      { title: "Agree the plan", description: "Our team confirms roles, terms, selection method and timelines with you." },
      { title: "Sourcing and screening", description: "We source candidates, check profiles and arrange trade tests where needed." },
      { title: "Interviews, offers and joining", description: "You interview and select; we coordinate offers, documentation and mobilisation." },
    ],
  },
  cta: {
    heading: "Tell us what you need",
    body: "Submit a workforce requirement in a few minutes. No account is needed to get started.",
    primary: { label: "Submit your workforce requirement", href: "/employers/request", id: "submit_workforce_requirement" },
    secondary: { label: "Sign in to the Employer Portal", href: "/sign-in?returnTo=%2Femployer", id: "employer_sign_in" },
  },
  labels: { tourTitle: "Take a quick tour of the Company Portal", fitHint: "Tap everything that describes your organisation", fitYes: "Great, we can help you hire. Tell us what you need!" },
};

export const EMPLOYERS_SECTIONS = {
  models: {
    eyebrow: "Hiring models",
    title: "However you need to hire",
    intro: "Choose the model that fits the work. One requirement can include many roles.",
    buttons: ["Submit your workforce requirement", "Post a requirement"],
  },
  enquiry: {
    eyebrow: "Talk to us",
    title: "Have a question first?",
    intro: "Ask about services, commercial terms or a specific project. If you already know the roles you need, the requirement form is the fastest route.",
  },
} satisfies PageSections;

export const EMPLOYERS_ORIGINAL = flattenLandingCopy(EMPLOYERS_COPY, EMPLOYERS_SECTIONS);
