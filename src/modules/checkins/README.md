# Worker check-ins (`src/modules/checkins`)

Safety check-ins 7 and 30 days after a CV reaches "departed": `service.ts` (creation, WhatsApp send link, answers, handled), `tasks.ts` (`checkins.create`, daily). Table `worker_checkins`. Admin: /admin/checkins (candidates.manage). Worker: /checkin/<code>.

`i18n.ts` translates the check-in page (catalogue `checkin`, en/hi/te, `?lang=` switch; Hindi and Telugu await native-speaker review); the contract question lives in `src/modules/contract-checks`.
