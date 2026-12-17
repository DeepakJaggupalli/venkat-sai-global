import { Images } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { jobCardsPagePath } from "@/modules/job-cards/layout";

/** "Job cards" on the Requirement posters list (published posters, while social.job_cards is on: the caller checks). */
export function JobCardsButton({ posterId }: { posterId: string }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={jobCardsPagePath(posterId)} data-testid="poster-job-cards">
        <Images aria-hidden="true" />
        Job cards
      </Link>
    </Button>
  );
}
