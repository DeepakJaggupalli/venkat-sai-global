/**
 * Brand constants (client-safe). Editable presentation content (contact details, hero copy,
 * social links, grievance officer...) lives in the CMS site settings, NOT here.
 * Never add statistics, licences, client names or partnership claims to this file.
 */
export const BRAND = {
  name: "Venkat Sai Global",
  shortName: "Venkat Sai",
  category: "The Global Opportunity Network",
  statement: "One Platform. Every Opportunity. One Trusted Destination.",
  tagline: "Discover. Learn. Qualify. Work. Grow.",
  legalEntity: "Venkat Sai Welding Works and Testing Center",
  headquarters: "Auto Nagar, Visakhapatnam, Andhra Pradesh, India",
  promise: "We bring opportunities, employers, skills, training and careers together through one trusted platform.",
} as const;

export const DEFAULT_SEO = {
  title: `Overseas Jobs in UAE, Saudi Arabia & Qatar | ${BRAND.name}`,
  description:
    "Overseas jobs in the UAE, Saudi Arabia, Qatar, the Gulf and Europe for Indian welders, fitters and electricians. Trade tests in Visakhapatnam. Free to apply.",
} as const;
