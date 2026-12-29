ALTER TABLE demo_patient_identity
 ADD COLUMN portrait_theme ENUM('coral','ocean','forest') NULL,
 ADD COLUMN portrait_style ENUM('round','square','diamond') NULL,
 ADD COLUMN portrait_accent ENUM('none','star','leaf') NULL,
 ADD CONSTRAINT demo_patient_portrait_recipe CHECK (
 (portrait_theme IS NULL AND portrait_style IS NULL AND portrait_accent IS NULL)
 OR (portrait_theme IS NOT NULL AND portrait_style IS NOT NULL AND portrait_accent IS NOT NULL)
 );
