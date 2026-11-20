-- Existing database prerequisite, LOCAL TESTING / OWNER REVIEW ONLY.
-- Execute as its own committed statement; never bundle with002 in one transaction.
-- No production execution is authorized by this file.
ALTER TYPE public.user_department ADD VALUE IF NOT EXISTS 'PR-FR';
