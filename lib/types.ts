export type Status = "CONFIRMED" | "UNCLEAR" | "MISSING";
export type Tier = "BLOCKER" | "IMPORTANT" | "NICE";
export type Kind =
  | "Deliverable"
  | "Feature"
  | "Date"
  | "Budget"
  | "Responsibility"
  | "Constraint"
  | "Style"
  | "Other";

export interface Item {
  id: string;
  /** Editable statement shown to the user and used in the brief. */
  text: string;
  /** Name of the decision (slot) this item is about. */
  label: string;
  kind: Kind;
  status: Status;
  /** Exact text copied from the original request. Absent for MISSING items. */
  quote?: string;
  start?: number;
  end?: number;
  reason?: string;
  code?: string;
  /** Phrase (or rule) that made us raise a MISSING item. */
  raisedBy?: string;
  tier?: Tier;
  why?: string;
  slotId?: string;
  q?: { text: string; options?: string[] };
  rank?: number;
  source: "rules" | "model" | "user";
  edited?: boolean;
}

export interface SlotInfo {
  id: string;
  label: string;
  tier: Tier;
  why: string;
}

export interface Analysis {
  text: string;
  typeId: string;
  typeName: string;
  typePhrase: string | null;
  items: Item[];
  slots: SlotInfo[];
  stats: {
    mode: "rules" | "model+rules";
    quotesChecked: number;
    dropped: number;
    demoted: number;
    note?: string;
  };
}

/** A claim proposed by the language model, before any checking. */
export interface Claim {
  label: string;
  kind: Kind;
  status: "CONFIRMED" | "UNCLEAR";
  quote: string;
  reason?: string;
  slotId?: string;
}
