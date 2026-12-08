-- =============================================================================
-- R1 (suite) — 2026-12-08
-- Debloquer la suppression d'un membre qui a cree un rappel.
--
-- CONSTAT (preuve, test du 2026-12-08)
--   delete-staff (version 2, deployee) renvoie :
--     HTTP 500 { "error": "Suppression staff_directory echouee :
--                          record \"new\" has no field \"updated_by\"" }
--   des que le membre supprime est l'auteur d'au moins un rappel.
--
-- CAUSE PROUVEE
--   1. reminders_created_by_fkey est passee en ON DELETE SET NULL (migration
--      20261207_r1_staff_delete_fk.sql, option A). Supprimer un membre declenche
--      donc un UPDATE sur public.reminders.
--   2. public.log_reminder_update() est un trigger AFTER UPDATE ON reminders.
--      Sa premiere instruction est :
--          v_user := COALESCE(NEW.updated_by, auth.uid());
--      Or la table public.reminders N'A PAS de colonne updated_by (verifie dans
--      information_schema.columns). plpgsql leve alors, a l'execution :
--          record "new" has no field "updated_by"
--   3. Le trigger etant AFTER UPDATE, l'erreur remonte et annule l'UPDATE, donc
--      le DELETE sur staff_directory qui l'a provoque.
--
-- PORTEE REELLE DU BUG (anterieur a R1)
--   Ce n'est pas un effet de bord de R1 : AUCUN update de public.reminders ne
--   peut aboutir, par qui que ce soit, depuis la creation de ce trigger. Toute
--   modification d'un rappel depuis l'application echoue de la meme facon.
--   R1 ne fait que le rendre visible, parce que la suppression d'un membre
--   provoque desormais un UPDATE sur reminders.
--
-- CORRECTIF MINIMAL
--   On reecrit la fonction a l'identique, en remplacant la seule expression
--   fautive par auth.uid(). Rien d'autre ne change : meme nom, meme trigger,
--   meme condition (remind_at modifie), meme ligne inseree dans activity_logs.
--   Aucune colonne n'est ajoutee a reminders (ce serait une consequence visible
--   non demandee).
--
-- A APPLIQUER A LA MAIN dans le SQL Editor Supabase (projet Decoeur).
-- NE PAS passer par supabase db push : schema_migrations est desynchronise.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Le correctif
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_reminder_update()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE v_user uuid;
BEGIN
  -- public.reminders n'a pas de colonne updated_by : l'ancienne version faisait
  -- COALESCE(NEW.updated_by, auth.uid()) et levait systematiquement
  -- « record "new" has no field "updated_by" ».
  v_user := auth.uid();

  IF NEW.remind_at IS DISTINCT FROM OLD.remind_at THEN
    INSERT INTO public.activity_logs (id, user_id, entity_type, entity_id, action, new_values, created_at)
    VALUES (
      gen_random_uuid(),
      v_user,
      'reminder',
      NEW.id,
      'reminder_updated',
      jsonb_build_object('from', OLD.remind_at, 'to', NEW.remind_at),
      now()
    );
  END IF;

  RETURN NEW;
END $function$;

-- -----------------------------------------------------------------------------
-- 2. Controle (lecture seule) — doit renvoyer une seule ligne : 0
--    0 = plus aucune reference a updated_by dans la fonction.
-- -----------------------------------------------------------------------------
SELECT count(*) AS references_updated_by_restantes
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'log_reminder_update'
  AND pg_get_functiondef(p.oid) LIKE '%updated_by%';

-- -----------------------------------------------------------------------------
-- 3. Test non destructif — doit renvoyer « UPDATE reminders OK ».
--    Avant le correctif ce bloc echoue avec
--    « record "new" has no field "updated_by" ».
--    Tout est annule par le ROLLBACK : aucune donnee n'est modifiee.
-- -----------------------------------------------------------------------------
-- BEGIN;
--   UPDATE public.reminders
--      SET updated_at = now()
--    WHERE id = (SELECT id FROM public.reminders LIMIT 1);
--   SELECT 'UPDATE reminders OK' AS resultat;
-- ROLLBACK;

-- -----------------------------------------------------------------------------
-- 4. Retour arriere, si besoin : restaure la version fautive telle quelle.
-- -----------------------------------------------------------------------------
-- CREATE OR REPLACE FUNCTION public.log_reminder_update()
-- RETURNS trigger
-- LANGUAGE plpgsql
-- AS $function$
-- DECLARE v_user uuid;
-- BEGIN
--   v_user := COALESCE(NEW.updated_by, auth.uid());
--   IF NEW.remind_at IS DISTINCT FROM OLD.remind_at THEN
--     INSERT INTO public.activity_logs (id, user_id, entity_type, entity_id, action, new_values, created_at)
--     VALUES (gen_random_uuid(), v_user, 'reminder', NEW.id, 'reminder_updated',
--             jsonb_build_object('from', OLD.remind_at, 'to', NEW.remind_at), now());
--   END IF;
--   RETURN NEW;
-- END $function$;
