/*
 * GST data type can be Nil (no bills that period), and every tracker row gets a Fee received tick.
 * Anyone who can edit the row can tick it; the amounts stay with the people who may see fees (in the app).
 */

alter table public.gst_filings drop constraint if exists gst_filings_data_type_check;
alter table public.gst_filings add constraint gst_filings_data_type_check
  check (data_type in ('bills', 'tally', 'excel', 'json', 'nil'));

alter table public.gst_filings add column if not exists fee_received boolean not null default false;
alter table public.tds_filings add column if not exists fee_received boolean not null default false;
alter table public.it_filings add column if not exists fee_received boolean not null default false;
alter table public.audits add column if not exists fee_received boolean not null default false;
alter table public.services add column if not exists fee_received boolean not null default false;
