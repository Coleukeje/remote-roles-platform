/** Shared placement vocabulary. Kept free of server imports so both the
 *  staff panel and the trainee page can use it. */

export type EngagementType = "direct_hire" | "outsourced" | "contract" | "trial";

export type PlacementStatus =
  | "shared"
  | "interested"
  | "declined"
  | "submitted"
  | "interviewing"
  | "offer"
  | "placed"
  | "closed";

export const ENGAGEMENT_LABELS: Record<EngagementType, string> = {
  direct_hire: "Direct client hire",
  outsourced: "Outsourced role",
  contract: "Contract",
  trial: "Paid trial",
};

/** What each engagement type actually means for the trainee — most of them
 *  have never seen the distinction and it changes who pays them. */
export const ENGAGEMENT_BLURBS: Record<EngagementType, string> = {
  direct_hire: "You are hired and paid by the client directly.",
  outsourced: "You work for the client through Remote Roles Hub, and we pay you.",
  contract: "A fixed-term engagement with an agreed end date.",
  trial: "A short paid trial. If it goes well it becomes an ongoing role.",
};

export const STATUS_LABELS: Record<PlacementStatus, string> = {
  shared: "Shared with you",
  interested: "You said yes",
  declined: "You passed",
  submitted: "Submitted to client",
  interviewing: "Interviewing",
  offer: "Offer",
  placed: "Placed",
  closed: "Closed",
};

/** The order a live opportunity moves through. Declined and closed sit
 *  outside it — they end the line rather than advance it. */
export const PIPELINE: PlacementStatus[] = [
  "shared",
  "interested",
  "submitted",
  "interviewing",
  "offer",
  "placed",
];

export function pipelineIndex(status: PlacementStatus): number {
  return PIPELINE.indexOf(status);
}

export function isClosed(status: PlacementStatus): boolean {
  return status === "declined" || status === "closed";
}

/** Tone for each status, used for the badge. */
export function statusTone(status: PlacementStatus): "live" | "good" | "quiet" | "done" {
  if (status === "placed" || status === "offer") return "good";
  if (status === "declined" || status === "closed") return "quiet";
  if (status === "shared") return "live";
  return "done";
}
