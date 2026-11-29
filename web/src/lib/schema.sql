create table if not exists entities (
  id text primary key,
  kind text not null check (kind in ('property', 'hauler', 'ptar')),
  name text not null,
  corporate_group_id text,
  plate text
);

create table if not exists jobs (
  job_id text primary key
    check (job_id ~ '^H[0-9]{2}$' or job_id ~ '^J[0-9]{3}$'),
  property_id text not null references entities(id),
  hauler_id text not null references entities(id),
  ptar_id text not null references entities(id),
  declared_m3 real check (declared_m3 is null or declared_m3 > 0),
  plate text not null,
  created_at timestamptz not null
);

create table if not exists events (
  idempotency_key text primary key,
  job_id text not null references jobs(job_id),
  event_type text not null
    check (event_type in ('picked_up', 'arrival_ping', 'plant_ack', 'dropoff_gps')),
  payload jsonb not null,
  client_ts timestamptz not null,
  server_ts timestamptz not null
);

create index if not exists events_job_id_idx on events (job_id, server_ts);
