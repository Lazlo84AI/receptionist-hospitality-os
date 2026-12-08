-- =====================================================================
-- R1 : deblocage de la suppression d'un membre du staff
-- =====================================================================
-- Contexte : AUDIT_2026-11.md §2.b. `delete-staff` echoue systematiquement
-- (Postgres 23503) parce que les FK d'attribution vers auth.users,
-- public.profiles et public.staff_directory sont en ON DELETE NO ACTION.
--
-- Principe : une colonne d'attribution (qui a fait quoi) ne doit pas
-- bloquer la suppression d'un compte. L'historique est conserve, l'auteur
-- devient NULL. Les tables de liaison purement operationnelles
-- (task_members) sont supprimees en cascade.
--
-- NE PAS APPLIQUER AVEC `supabase db push` : supabase_migrations.schema_migrations
-- est desynchronise (audit §4). Ce fichier est applique a la main dans
-- l'editeur SQL Supabase.
--
-- Etat constate en base le 2026-12-07 (projet ypxmzacmwqqvlciwahzw) :
-- toutes les FK ci-dessous sont en NO ACTION, sans ON UPDATE, non deferrables.
-- =====================================================================


-- =====================================================================
-- SECTION 1 — MIGRATION (bloc a executer)
-- =====================================================================
-- Ne porte que sur les colonnes NULLABLE. Les colonnes NOT NULL sont
-- traitees en SECTION 4 (decision a prendre) : un ON DELETE SET NULL sur
-- une colonne NOT NULL ne bloque pas la creation de la contrainte, mais
-- fait echouer la suppression a l'execution (23502 au lieu de 23503).

BEGIN;

-- --- FK vers auth.users ---------------------------------------------
-- staff_directory.auth_user_id : nullable. C'est la FK qui casse le flux actuel.
ALTER TABLE public.staff_directory
  DROP CONSTRAINT staff_directory_auth_user_id_fkey;
ALTER TABLE public.staff_directory
  ADD CONSTRAINT staff_directory_auth_user_id_fkey
  FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- assistant_documents.uploaded_by : nullable.
ALTER TABLE public.assistant_documents
  DROP CONSTRAINT assistant_documents_uploaded_by_fkey;
ALTER TABLE public.assistant_documents
  ADD CONSTRAINT assistant_documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- task.updated_by : nullable.
ALTER TABLE public.task
  DROP CONSTRAINT task_updated_by_fkey;
ALTER TABLE public.task
  ADD CONSTRAINT task_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- --- FK vers public.profiles ----------------------------------------
-- activity_logs.user_id : nullable. Bloquait la cascade auth.users -> profiles
-- des qu'un log existait (1769 lignes en base).
ALTER TABLE public.activity_logs
  DROP CONSTRAINT activity_logs_user_id_fkey;
ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

-- --- FK vers public.staff_directory ---------------------------------
-- profiles.staff_directory_id : nullable.
ALTER TABLE public.profiles
  DROP CONSTRAINT profiles_staff_directory_id_fkey;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_staff_directory_id_fkey
  FOREIGN KEY (staff_directory_id) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

-- incidents.created_by : nullable.
ALTER TABLE public.incidents
  DROP CONSTRAINT incidents_created_by_fkey;
ALTER TABLE public.incidents
  ADD CONSTRAINT incidents_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

-- escalations.escalated_to : nullable.
ALTER TABLE public.escalations
  DROP CONSTRAINT escalations_escalated_to_fkey;
ALTER TABLE public.escalations
  ADD CONSTRAINT escalations_escalated_to_fkey
  FOREIGN KEY (escalated_to) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

-- task_members : table de liaison, pas d'attribution a conserver -> CASCADE.
ALTER TABLE public.task_members
  DROP CONSTRAINT task_members_user_id_fkey;
ALTER TABLE public.task_members
  ADD CONSTRAINT task_members_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id) ON DELETE CASCADE;

ALTER TABLE public.task_members
  DROP CONSTRAINT task_members_added_by_fkey;
ALTER TABLE public.task_members
  ADD CONSTRAINT task_members_added_by_fkey
  FOREIGN KEY (added_by) REFERENCES public.staff_directory(id) ON DELETE CASCADE;

COMMIT;


-- =====================================================================
-- SECTION 2 — BLOC DE TEST (BEGIN ... ROLLBACK, n'ecrit rien)
-- =====================================================================
-- A executer AVANT la section 1 pour verifier que la migration s'applique
-- sans erreur et produit bien l'etat attendu. Le ROLLBACK final annule tout.

/*
BEGIN;

-- --- la migration (copie de la section 1, sans BEGIN/COMMIT) --------
ALTER TABLE public.staff_directory DROP CONSTRAINT staff_directory_auth_user_id_fkey;
ALTER TABLE public.staff_directory ADD CONSTRAINT staff_directory_auth_user_id_fkey
  FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.assistant_documents DROP CONSTRAINT assistant_documents_uploaded_by_fkey;
ALTER TABLE public.assistant_documents ADD CONSTRAINT assistant_documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.task DROP CONSTRAINT task_updated_by_fkey;
ALTER TABLE public.task ADD CONSTRAINT task_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.activity_logs DROP CONSTRAINT activity_logs_user_id_fkey;
ALTER TABLE public.activity_logs ADD CONSTRAINT activity_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles DROP CONSTRAINT profiles_staff_directory_id_fkey;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_staff_directory_id_fkey
  FOREIGN KEY (staff_directory_id) REFERENCES public.staff_directory(id) ON DELETE SET NULL;
ALTER TABLE public.incidents DROP CONSTRAINT incidents_created_by_fkey;
ALTER TABLE public.incidents ADD CONSTRAINT incidents_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;
ALTER TABLE public.escalations DROP CONSTRAINT escalations_escalated_to_fkey;
ALTER TABLE public.escalations ADD CONSTRAINT escalations_escalated_to_fkey
  FOREIGN KEY (escalated_to) REFERENCES public.staff_directory(id) ON DELETE SET NULL;
ALTER TABLE public.task_members DROP CONSTRAINT task_members_user_id_fkey;
ALTER TABLE public.task_members ADD CONSTRAINT task_members_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id) ON DELETE CASCADE;
ALTER TABLE public.task_members DROP CONSTRAINT task_members_added_by_fkey;
ALTER TABLE public.task_members ADD CONSTRAINT task_members_added_by_fkey
  FOREIGN KEY (added_by) REFERENCES public.staff_directory(id) ON DELETE CASCADE;

-- --- verification 1 : etat des 9 FK touchees ------------------------
-- attendu : 7 x SET NULL, 2 x CASCADE (task_members)
SELECT con.conname,
       src.relname AS child,
       CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'c' THEN 'CASCADE'
            WHEN 'n' THEN 'SET NULL' END AS on_delete
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
WHERE con.conname IN (
  'staff_directory_auth_user_id_fkey','assistant_documents_uploaded_by_fkey',
  'task_updated_by_fkey','activity_logs_user_id_fkey','profiles_staff_directory_id_fkey',
  'incidents_created_by_fkey','escalations_escalated_to_fkey',
  'task_members_user_id_fkey','task_members_added_by_fkey')
ORDER BY child, con.conname;

-- --- verification 2 : les 6 FK NOT NULL restent en NO ACTION --------
-- attendu : 6 lignes, toutes NO ACTION (voir SECTION 4)
SELECT con.conname, src.relname AS child,
       CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'c' THEN 'CASCADE'
            WHEN 'n' THEN 'SET NULL' END AS on_delete
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
WHERE con.conname IN (
  'attachments_uploaded_by_fkey','checklists_created_by_fkey','comments_user_id_fkey',
  'escalations_escalated_by_fkey','reminders_created_by_fkey','shifts_user_id_fkey')
ORDER BY child;

-- --- verification 3 : aucune colonne mise en SET NULL n'est NOT NULL -
-- attendu : 0 ligne
SELECT table_name, column_name, is_nullable
FROM information_schema.columns
WHERE (table_schema, table_name, column_name) IN (
  ('public','staff_directory','auth_user_id'),
  ('public','assistant_documents','uploaded_by'),
  ('public','task','updated_by'),
  ('public','activity_logs','user_id'),
  ('public','profiles','staff_directory_id'),
  ('public','incidents','created_by'),
  ('public','escalations','escalated_to'))
  AND is_nullable = 'NO';

ROLLBACK;
*/


-- =====================================================================
-- SECTION 3 — RETOUR ARRIERE (FK remises a l'identique)
-- =====================================================================
-- Remet exactement l'etat constate le 2026-12-07 : FOREIGN KEY sans clause
-- ON DELETE (donc NO ACTION), sans ON UPDATE, non deferrable.

/*
BEGIN;

ALTER TABLE public.staff_directory DROP CONSTRAINT staff_directory_auth_user_id_fkey;
ALTER TABLE public.staff_directory ADD CONSTRAINT staff_directory_auth_user_id_fkey
  FOREIGN KEY (auth_user_id) REFERENCES auth.users(id);

ALTER TABLE public.assistant_documents DROP CONSTRAINT assistant_documents_uploaded_by_fkey;
ALTER TABLE public.assistant_documents ADD CONSTRAINT assistant_documents_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES auth.users(id);

ALTER TABLE public.task DROP CONSTRAINT task_updated_by_fkey;
ALTER TABLE public.task ADD CONSTRAINT task_updated_by_fkey
  FOREIGN KEY (updated_by) REFERENCES auth.users(id);

ALTER TABLE public.activity_logs DROP CONSTRAINT activity_logs_user_id_fkey;
ALTER TABLE public.activity_logs ADD CONSTRAINT activity_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id);

ALTER TABLE public.profiles DROP CONSTRAINT profiles_staff_directory_id_fkey;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_staff_directory_id_fkey
  FOREIGN KEY (staff_directory_id) REFERENCES public.staff_directory(id);

ALTER TABLE public.incidents DROP CONSTRAINT incidents_created_by_fkey;
ALTER TABLE public.incidents ADD CONSTRAINT incidents_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id);

ALTER TABLE public.escalations DROP CONSTRAINT escalations_escalated_to_fkey;
ALTER TABLE public.escalations ADD CONSTRAINT escalations_escalated_to_fkey
  FOREIGN KEY (escalated_to) REFERENCES public.staff_directory(id);

ALTER TABLE public.task_members DROP CONSTRAINT task_members_user_id_fkey;
ALTER TABLE public.task_members ADD CONSTRAINT task_members_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id);

ALTER TABLE public.task_members DROP CONSTRAINT task_members_added_by_fkey;
ALTER TABLE public.task_members ADD CONSTRAINT task_members_added_by_fkey
  FOREIGN KEY (added_by) REFERENCES public.staff_directory(id);

COMMIT;
*/


-- =====================================================================
-- SECTION 4 — DECISION A PRENDRE : les 6 FK sur colonnes NOT NULL
-- =====================================================================
-- NON APPLIQUE. Ne pas executer sans decision explicite.
--
-- Constat du 2026-12-07 : 6 colonnes visees par R1 sont NOT NULL en base.
-- Un ON DELETE SET NULL s'y cree sans erreur mais echoue a la suppression
-- (23502 not-null violation). Elles sont donc laissees en NO ACTION.
--
--   colonne                      | NOT NULL | lignes en base
--   -----------------------------+----------+---------------
--   shifts.user_id               | oui      | 1180
--   attachments.uploaded_by      | oui      |  156
--   comments.user_id             | oui      |  145
--   reminders.created_by         | oui      |   38
--   checklists.created_by        | oui      |    0
--   escalations.escalated_by     | oui      |    0
--
-- Consequence si on en reste la : la suppression reste bloquee (409
-- FK_VIOLATION, toast existant) pour tout membre ayant au moins un shift,
-- un commentaire, une piece jointe ou un rappel. En pratique : la plupart
-- des membres reels. Elle fonctionne pour un membre sans historique sur
-- ces 4 tables (c'est le cas du compte jetable du test R1).
--
-- Lecteurs de shifts.user_id (verifies le 2026-12-07) :
--   - SQL : public.rotate_permanent_shifts() — ne lit que
--     `user_id = staff_record.id` et insere avec un id non nul : une ligne
--     a user_id NULL ne correspond jamais, rien ne casse.
--   - Aucune vue ne reference shifts.
--   - src/pages/admin/TeamAnalytics.tsx:530 (select), :601 (jointure sur
--     staff_id -> service 'N/A' puis filtree par validServices : un shift
--     orphelin disparait des stats par service), :657 (deja garde par
--     `if (!s.user_id ...) return;`), :626-662 (agregat par user_id).
--   - src/hooks/useTeamShifts.ts:6 type `user_id: string` (non nullable) —
--     un NULL ne correspondrait a aucune entree de staffMap, le nom
--     s'afficherait vide.
--   - src/hooks/useShiftData.ts, src/pages/MyShifts.tsx, ShiftManagement.tsx,
--     useMyStatistics.ts : filtrent toujours sur le user_id courant, donc
--     ne voient jamais une ligne orpheline.
--
-- Option A (recommandee) — rendre ces colonnes nullables puis SET NULL.
--   Permet d'atteindre l'APRES de R1 (suppression possible avec historique).
--   Consequence visible a valider : un shift, un commentaire, une piece
--   jointe ou un rappel sans auteur s'affiche sans nom. Les stats par
--   service de TeamAnalytics perdent les shifts orphelins.
--
-- Option B — ne rien changer. La suppression reste impossible pour un
--   membre avec historique ; le chemin recommande reste la desactivation
--   (is_active = false).
--
-- SQL de l'option A (a coller seulement apres decision) :
/*
BEGIN;

ALTER TABLE public.shifts      ALTER COLUMN user_id      DROP NOT NULL;
ALTER TABLE public.attachments ALTER COLUMN uploaded_by  DROP NOT NULL;
ALTER TABLE public.comments    ALTER COLUMN user_id      DROP NOT NULL;
ALTER TABLE public.reminders   ALTER COLUMN created_by   DROP NOT NULL;
ALTER TABLE public.checklists  ALTER COLUMN created_by   DROP NOT NULL;
ALTER TABLE public.escalations ALTER COLUMN escalated_by DROP NOT NULL;

ALTER TABLE public.shifts DROP CONSTRAINT shifts_user_id_fkey;
ALTER TABLE public.shifts ADD CONSTRAINT shifts_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

ALTER TABLE public.attachments DROP CONSTRAINT attachments_uploaded_by_fkey;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

ALTER TABLE public.comments DROP CONSTRAINT comments_user_id_fkey;
ALTER TABLE public.comments ADD CONSTRAINT comments_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

ALTER TABLE public.reminders DROP CONSTRAINT reminders_created_by_fkey;
ALTER TABLE public.reminders ADD CONSTRAINT reminders_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

ALTER TABLE public.checklists DROP CONSTRAINT checklists_created_by_fkey;
ALTER TABLE public.checklists ADD CONSTRAINT checklists_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

ALTER TABLE public.escalations DROP CONSTRAINT escalations_escalated_by_fkey;
ALTER TABLE public.escalations ADD CONSTRAINT escalations_escalated_by_fkey
  FOREIGN KEY (escalated_by) REFERENCES public.staff_directory(id) ON DELETE SET NULL;

COMMIT;
*/
--
-- Retour arriere de l'option A :
/*
BEGIN;

ALTER TABLE public.shifts DROP CONSTRAINT shifts_user_id_fkey;
ALTER TABLE public.shifts ADD CONSTRAINT shifts_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id);
ALTER TABLE public.attachments DROP CONSTRAINT attachments_uploaded_by_fkey;
ALTER TABLE public.attachments ADD CONSTRAINT attachments_uploaded_by_fkey
  FOREIGN KEY (uploaded_by) REFERENCES public.staff_directory(id);
ALTER TABLE public.comments DROP CONSTRAINT comments_user_id_fkey;
ALTER TABLE public.comments ADD CONSTRAINT comments_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.staff_directory(id);
ALTER TABLE public.reminders DROP CONSTRAINT reminders_created_by_fkey;
ALTER TABLE public.reminders ADD CONSTRAINT reminders_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id);
ALTER TABLE public.checklists DROP CONSTRAINT checklists_created_by_fkey;
ALTER TABLE public.checklists ADD CONSTRAINT checklists_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.staff_directory(id);
ALTER TABLE public.escalations DROP CONSTRAINT escalations_escalated_by_fkey;
ALTER TABLE public.escalations ADD CONSTRAINT escalations_escalated_by_fkey
  FOREIGN KEY (escalated_by) REFERENCES public.staff_directory(id);

-- NOT NULL remis : echoue s'il existe deja une ligne sans auteur.
ALTER TABLE public.shifts      ALTER COLUMN user_id      SET NOT NULL;
ALTER TABLE public.attachments ALTER COLUMN uploaded_by  SET NOT NULL;
ALTER TABLE public.comments    ALTER COLUMN user_id      SET NOT NULL;
ALTER TABLE public.reminders   ALTER COLUMN created_by   SET NOT NULL;
ALTER TABLE public.checklists  ALTER COLUMN created_by   SET NOT NULL;
ALTER TABLE public.escalations ALTER COLUMN escalated_by SET NOT NULL;

COMMIT;
*/
