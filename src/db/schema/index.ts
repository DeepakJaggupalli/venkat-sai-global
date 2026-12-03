/**
 * Schema barrel — the single entry point used by the Drizzle client and drizzle-kit.
 * Order mirrors the layering in docs/DATA_MODEL.md (a file may only import from earlier layers).
 */
export * from "./_constants";
export * from "./taxonomy"; // 1
export * from "./core"; // 2
export * from "./identity"; // 3
export * from "./organizations"; // 4
export * from "./system"; // 5
export * from "./employers"; // 6
export * from "./partners"; // 7
export * from "./candidates"; // 8
export * from "./operations"; // 9
export * from "./jobs"; // 10
export * from "./training"; // 11
export * from "./recruitment"; // 12
export * from "./commercial"; // 13
export * from "./notifications"; // 14
export * from "./content"; // 15
export * from "./analytics"; // 16
export * from "./cv-submissions"; // 17
export * from "./resume-requests"; // 18
export * from "./push"; // 19
export * from "./referrals"; // 20 (refer-a-friend rewards)
export * from "./bookings"; // 21 (trade test and training seat bookings)
export * from "./worker-reviews"; // 22 (reviews from placed workers)
export * from "./issued-documents"; // 23 (interns, certificates and letters for interns and trainees)
export * from "./online-tests"; // 24 (online tests for courses)
export * from "./upi-payments"; // 25 (payments by UPI QR)
export * from "./worker-checkins"; // 26 (safety check-ins after departure)
export * from "./employer-feedback"; // 27 (employer feedback on placed workers)
export * from "./skill-videos"; // 28 (skill video links from workers and staff)
