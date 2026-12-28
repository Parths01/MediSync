-- Owner-scoped patient-entered list order; no data changes.
-- Information-schema guard also allows safe replay after an interrupted migration ledger write.
SET @ms_index_sql=IF(
  EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='health_measurements' AND index_name='ix_owner_measurement_source_time'),
  'SELECT 1',
  'ALTER TABLE health_measurements ADD INDEX ix_owner_measurement_source_time(patient_id,source,measured_at,id)'
);
PREPARE ms_index_stmt FROM @ms_index_sql;
EXECUTE ms_index_stmt;
DEALLOCATE PREPARE ms_index_stmt;
