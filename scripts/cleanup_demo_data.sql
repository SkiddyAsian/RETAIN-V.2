-- One-off cleanup of seeded demo data and named junk test accounts.
-- DO NOT run this from app boot. Review the preview counts, then run it by hand.
--
-- Removes:
--   agents whose email ends in @northwind.example or @premiumpalace.example
--   agents named nate higgers, phillip dz nuts, or asdfgh
--   every row tied to those agent ids: sessions, sign-ins, policies, payouts,
--   payout notes, chargebacks, retention clients, recruits and recruit steps,
--   recruit board rows for those recruits, KPIs, expenses, goals, CRM, messages,
--   documents, worksheets, imports, carriers, comp, prefs, assistant threads,
--   VA accounts sponsored by those agents, and their work orders
--   teams that have no remaining member after those agents are removed
--
-- Does not remove:
--   the owner account thrivelife.nguyen@gmail.com
--   any agent whose email is not a demo domain and whose name is not one of the junk names
--   rows owned by those remaining agents
--   commission_schedule_products or commission_schedule_rates
--
-- Preview counts. Run these SELECTs first and confirm the numbers.

SELECT 'demo_or_junk_agents' AS item, COUNT(*) AS n
FROM agents
WHERE lower(email) != 'thrivelife.nguyen@gmail.com'
  AND (
    lower(email) LIKE '%@northwind.example'
    OR lower(email) LIKE '%@premiumpalace.example'
    OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')
  );

SELECT 'owner_account' AS item, COUNT(*) AS n
FROM agents
WHERE lower(email) = 'thrivelife.nguyen@gmail.com';

SELECT 'policies' AS item, COUNT(*) AS n FROM policies WHERE agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
SELECT 'payouts' AS item, COUNT(*) AS n FROM payouts WHERE agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
SELECT 'chargebacks' AS item, COUNT(*) AS n FROM chargebacks WHERE agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
SELECT 'retention_clients' AS item, COUNT(*) AS n FROM retention_clients WHERE agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
SELECT 'recruits' AS item, COUNT(*) AS n FROM recruits WHERE owner_agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
SELECT 'commission_schedule_products' AS item, COUNT(*) AS n FROM commission_schedule_products;

-- Deletes start here. Stop if the preview includes the owner or a real agent.

DELETE FROM va_work_order_comments WHERE work_order_id IN (
  SELECT id FROM va_work_orders WHERE agent_id IN (
    SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
  )
);
DELETE FROM va_work_orders WHERE agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
DELETE FROM va_sessions WHERE va_id IN (
  SELECT id FROM va_accounts WHERE sponsor_agent_id IN (
    SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
  )
);
DELETE FROM va_accounts WHERE sponsor_agent_id IN (
  SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))
);
DELETE FROM document_sends WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM document_links WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM client_documents WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM payout_notes WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM payouts WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM chargebacks WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM retention_clients WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM recruit_board WHERE recruit_id IN (SELECT id FROM recruits WHERE owner_agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))));
DELETE FROM recruit_steps WHERE recruit_id IN (SELECT id FROM recruits WHERE owner_agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh'))));
DELETE FROM recruits WHERE owner_agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM assistant_actions WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM assistant_messages WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM assistant_threads WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM messages WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM consent_events WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM email_outbox WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM policies WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM daily_kpis WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM expenses WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM crm_tasks WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM crm_contacts WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM worksheets WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM import_changes WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM import_presets WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM agent_carriers WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM carrier_levels WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM carrier_advance WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM commission_rates WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM custom_values WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM custom_fields WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM user_prefs WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM goals WHERE owner_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM comp_access WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM report_reminders WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM email_verifications WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM password_resets WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM agent_sessions WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM agent_sign_ins WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM owner_invite_uses WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM owner_invites WHERE created_by IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')))
  OR upline_agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM admin_audit WHERE actor_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM team_invites WHERE created_by IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM team_members WHERE agent_id IN (SELECT id FROM agents WHERE lower(email) != 'thrivelife.nguyen@gmail.com' AND (lower(email) LIKE '%@northwind.example' OR lower(email) LIKE '%@premiumpalace.example' OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')));
DELETE FROM carrier_products WHERE team_id IN (
  SELECT id FROM teams
  WHERE id NOT IN (SELECT team_id FROM team_members)
    AND (slug = 'premium-palace' OR parent_team_id IN (SELECT id FROM teams WHERE slug = 'premium-palace'))
);
DELETE FROM goals WHERE scope = 'team' AND owner_id IN (
  SELECT id FROM teams
  WHERE id NOT IN (SELECT team_id FROM team_members)
    AND (slug = 'premium-palace' OR parent_team_id IN (SELECT id FROM teams WHERE slug = 'premium-palace'))
);
DELETE FROM team_invites WHERE team_id IN (
  SELECT id FROM teams
  WHERE id NOT IN (SELECT team_id FROM team_members)
    AND (slug = 'premium-palace' OR parent_team_id IN (SELECT id FROM teams WHERE slug = 'premium-palace'))
);
DELETE FROM teams
WHERE id NOT IN (SELECT team_id FROM team_members)
  AND (slug = 'premium-palace' OR parent_team_id IN (SELECT id FROM teams WHERE slug = 'premium-palace'));
DELETE FROM agents
WHERE lower(email) != 'thrivelife.nguyen@gmail.com'
  AND (
    lower(email) LIKE '%@northwind.example'
    OR lower(email) LIKE '%@premiumpalace.example'
    OR lower(trim(name)) IN ('nate higgers', 'phillip dz nuts', 'asdfgh')
  );
