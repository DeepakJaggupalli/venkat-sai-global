import type { LandingCopy } from "@/components/public/landing";
import { flattenLandingCopy, type PageSections } from "@/modules/public-text/landing";

/** /partners: the landing copy and the page's own sections (the original text of scope "page:/partners"). */

export const PARTNERS_COPY: LandingCopy = {
  audience: "partners",
  faqAudience: "partners",
  breadcrumbs: [{ label: "Home", href: "/" }, { label: "Partners" }],
  eyebrow: "For recruitment partners",
  title: "Grow with a transparent recruitment network",
  intro:
    "Verified recruitment agencies and sourcing partners work on Venkat Sai requirements through their own portal — with terms agreed up front, candidate submissions and status tracking in one place.",
  primary: { label: "Become a recruitment partner", href: "/sign-up?intent=partner", id: "become_recruitment_partner" },
  secondary: { label: "Partner sign in", href: "/sign-in?returnTo=%2Frecruiter", id: "partner_sign_in" },
  highlights: ["Terms agreed up front", "Candidates attributed to your agency", "Status of every submission"],
  benefits: {
    title: "Why partner with Venkat Sai",
    items: [
      { title: "Requirements assigned to you", description: "Receive the requirements Venkat Sai assigns to your agency, with role details, numbers and deadlines." },
      { title: "One place to submit candidates", description: "Submit candidates against a requirement and follow each one through screening, interview and offer." },
      { title: "Clear attribution", description: "Candidates you submit are attributed to your agency for the period set out in your agreement, so effort is recognised." },
      { title: "Terms you can see", description: "Your agreed commercial terms, invoices and payments are visible in your portal." },
      { title: "Messages and announcements", description: "Talk to the Venkat Sai team in context and receive partner announcements in your portal." },
      { title: "A trusted brand", description: "Work under the Venkat Sai Global brand with verified employers and transparent processes." },
    ],
  },
  eligible: {
    title: "Who can become a partner",
    intro: "We work with organisations that recruit ethically and can evidence their registrations.",
    items: [
      "Recruiting agents registered on eMigrate for overseas recruitment",
      "Domestic placement and staffing agencies",
      "Sourcing partners in India's skilled-trade regions",
      "Overseas recruitment and manpower companies",
      "Trade-test and assessment centres",
      "Community and skill-development organisations",
    ],
  },
  steps: {
    title: "Onboarding in four steps",
    items: [
      { title: "Create your partner account", description: "Sign up as a recruitment partner and tell us about your organisation." },
      { title: "Verification", description: "Upload your registration documents. Our team checks them before your account is activated." },
      { title: "Agreement", description: "Review and accept the partner agreement, including commercial terms and the candidate-fee policy." },
      { title: "Start working", description: "Receive assigned requirements, submit candidates and track every outcome." },
    ],
  },
  cta: {
    heading: "Ready to work together?",
    body: "Create your partner account and start verification. It takes a few minutes to begin.",
    primary: { label: "Become a recruitment partner", href: "/sign-up?intent=partner", id: "become_recruitment_partner" },
    secondary: { label: "Talk to our partnerships team", href: "#partner-enquiry", id: "partner_enquiry" },
  },
  labels: { tourTitle: "Take a quick tour of the Recruitment Partner Portal", fitHint: "Tap everything that describes your organisation" },
};

export const PARTNERS_SECTIONS = {
  compliance: {
    eyebrow: "Verification and compliance",
    title: "Ethical recruitment is a condition of partnership",
    intro: "These rules protect candidates, employers and every partner in the network.",
    items: [
      {
        title: "Registrations checked",
        description: "Overseas recruiting agents must hold a valid eMigrate registration; we record and verify the certificate number before you work on overseas requirements, and it is shown on the jobs you recruit for.",
      },
      { title: "Organisation documents", description: "Company registration, tax registration and the identity of an authorised signatory are verified during onboarding." },
      { title: "No fees from candidates", description: "Partners must not collect any payment from candidates for Venkat Sai requirements. Breaches lead to suspension." },
      { title: "Data protection", description: "Candidate data is shared only for the requirement it was submitted to, and partners never see other partners' candidates or terms." },
    ],
  },
  terms: {
    eyebrow: "Commercial terms",
    title: "How partners are paid",
    intro: "Commercial terms are agreed with each partner in writing before work starts. In outline:",
    items: [
      { title: "Written agreement", description: "Fees, attribution period and payment terms are set out in your partner agreement and shown in your portal." },
      { title: "Paid on outcomes", description: "Fees relate to agreed outcomes on the requirements you work on — such as a candidate joining — as defined in your agreement." },
      { title: "Transparent invoicing", description: "Invoices and payments are recorded in the portal with GST-compliant documents where applicable." },
      { title: "Employer pays", description: "Recruitment is paid for by employers. Candidates are never charged." },
    ],
  },
} satisfies PageSections;

export const PARTNERS_ORIGINAL = flattenLandingCopy(PARTNERS_COPY, PARTNERS_SECTIONS);
