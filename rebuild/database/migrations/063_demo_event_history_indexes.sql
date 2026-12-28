-- Several bounded history and aggregate queries now use creation ranges/order.
-- Indexes contain metadata keys only, not notification contents.
ALTER TABLE demo_event_outbox
 ADD INDEX idx_demo_event_owner_created (user_id,created_at,id),
 ADD INDEX idx_demo_event_created_type_status (created_at,event_type,status);
