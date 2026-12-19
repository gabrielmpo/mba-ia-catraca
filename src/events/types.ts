export type EventStatus = "draft" | "published" | "cancelled";

export type EventRecord = {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
};

export type EventFormValues = {
  name: string;
  startsAt: string;
  location: string;
  capacity: string;
  price: string;
};

export type ParsedEventInput = {
  name: string;
  startsAt: Date;
  location: string;
  capacity: number;
  priceCents: number;
};
