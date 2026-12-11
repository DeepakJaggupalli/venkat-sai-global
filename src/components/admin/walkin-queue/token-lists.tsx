import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { MaskedValue } from "@/components/shared/masked-value";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SelectOption } from "@/components/shared/types";
import { tokenAction, revealDoorPhoneAction } from "@/modules/walkin-queue/actions";
import type { DeskToken } from "@/modules/walkin-queue/queries";
import { actionsFor, waitedMinutes } from "@/modules/walkin-queue/rules";
import { TOKEN_ACTION_LABELS, TOKEN_SOURCE_LABELS, TOKEN_STATUS_LABELS, TOKEN_STATUS_TONE, type TokenAction } from "@/modules/walkin-queue/schemas";

import { LinkDoorDialog } from "./link-door-dialog";

type RowProps = {
  dayId: string;
  slotTitles: Record<string, string>;
  slotOptions: SelectOption[];
  defaultTrade: string;
  canContact: boolean;
  /** The queue is open: the rows get their buttons. */
  open: boolean;
  now: Date;
};

/** Called people are handled on their counter card; here only the moves that make sense in a list. */
const LIST_ACTIONS: readonly TokenAction[] = ["skip", "back_to_waiting", "cancel"];

function TokenRow({ token, props }: { token: DeskToken; props: RowProps }) {
  const { dayId, slotTitles, slotOptions, defaultTrade, canContact, open, now } = props;
  const actions = open ? actionsFor(token.status).filter((a) => LIST_ACTIONS.includes(a)) : [];
  const doorWalkin = token.source === "door" && !token.bookingId && token.phoneMasked;
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between" data-testid="token-row" data-number={token.number} data-status={token.status}>
      <div className="flex min-w-0 items-start gap-4">
        <span className="w-14 shrink-0 font-heading text-2xl font-bold text-foreground tabular-nums">{token.number}</span>
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-foreground">
            {token.firstName ?? <span className="text-muted-foreground">Name cleared</span>}
            {token.bookingCode ? (
              <span className="ml-2 text-xs text-muted-foreground" translate="no">
                {token.bookingCode}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {TOKEN_SOURCE_LABELS[token.source]}
            {token.slotId && slotTitles[token.slotId] ? ` · ${slotTitles[token.slotId]}` : ""}
            {token.status === "waiting" ? ` · waiting ${waitedMinutes(token.queuedAt, now)} min` : ""}
            {token.counter && token.status !== "waiting" ? ` · ${token.counter}` : ""}
          </p>
          {token.status !== "waiting" ? (
            <StatusBadge size="sm" tone={TOKEN_STATUS_TONE[token.status]}>
              {TOKEN_STATUS_LABELS[token.status]}
            </StatusBadge>
          ) : null}
          {doorWalkin ? (
            canContact ? (
              <MaskedValue masked={token.phoneMasked!} label="mobile number" kind="phone" onReveal={revealDoorPhoneAction.bind(null, { dayId, tokenId: token.id })} />
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="door-phone-masked">
                {token.phoneMasked}
              </p>
            )
          ) : null}
        </div>
      </div>
      {open && (actions.length || doorWalkin) ? (
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {doorWalkin && token.status !== "cancelled" ? <LinkDoorDialog dayId={dayId} tokenId={token.id} number={token.number} slotOptions={slotOptions} defaultTrade={defaultTrade} /> : null}
          {actions.map((action) => (
            <ActionButton
              key={action}
              action={tokenAction.bind(null, { dayId, tokenId: token.id, action })}
              variant={action === "cancel" ? "ghost" : "outline"}
              testId={`row-${action}`}
              confirm={action === "cancel" ? { title: `Cancel token ${token.number}?`, description: "Use this for a token given by mistake or twice. It cannot be undone.", confirmLabel: "Cancel token", destructive: true } : undefined}
            >
              {TOKEN_ACTION_LABELS[action]}
              <span className="sr-only"> (token {token.number})</span>
            </ActionButton>
          ))}
        </div>
      ) : null}
    </li>
  );
}

/** A list of tokens with their row buttons, or an empty state. */
export function TokenList({ tokens, empty, testId, ...props }: RowProps & { tokens: DeskToken[]; empty: string; testId: string }) {
  if (!tokens.length) return <EmptyState title={empty} size="sm" variant="plain" icon={null} />;
  return (
    <ul className="divide-y divide-border" data-testid={testId}>
      {tokens.map((t) => (
        <TokenRow key={t.id} token={t} props={props} />
      ))}
    </ul>
  );
}
