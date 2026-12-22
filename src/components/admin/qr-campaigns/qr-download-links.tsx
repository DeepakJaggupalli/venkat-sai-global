import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { campaignAdminPath } from "@/modules/qr-campaigns/labels";

/** Download the campaign's QR code as PNG (print shops, WhatsApp) or SVG (any size without blur). */
export function QrDownloadLinks({ id, code }: { id: string; code: string }) {
  const base = `${campaignAdminPath(id)}/qr`;
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm">
        <a href={`${base}?format=png`} download={`qr-${code}.png`}>
          <Download aria-hidden="true" />
          Download PNG
        </a>
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={`${base}?format=svg`} download={`qr-${code}.svg`}>
          <Download aria-hidden="true" />
          Download SVG
        </a>
      </Button>
    </div>
  );
}
