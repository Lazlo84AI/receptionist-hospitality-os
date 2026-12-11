-- R2-ter : fiabiliser la creation des cartes QCM
--
-- Cause prouvee : « HTTP Request QCM » de A.2 envoie une question par requete,
-- sans batching, donc 21 transactions simultanees. Le declencheur AFTER INSERT
-- FOR EACH ROW comptait les questions non rattachees sans aucun verrou : des
-- transactions concurrentes ne se voient pas. Mesure sur 15 passages de 21
-- insertions simultanees : 13 fois 1 carte, 1 fois 2 cartes, 1 fois 0 carte.
--
-- Deux changements, rien d'autre :
--   1. PERFORM pg_advisory_xact_lock(hashtext(NEW.document)) en premiere
--      instruction : les declencheurs du meme document se serialisent.
--   2. next_version lu sur le plus grand numero deja present dans les titres
--      « ... - QCM vN », au lieu de COUNT(*) + 1 qui retombait sur un titre
--      deja pris apres une suppression (ON CONFLICT DO NOTHING abandonnait
--      alors la creation en silence).
--
-- Retour arriere : 20261210_r2ter_qcm_trigger_lock_rollback.sql

CREATE OR REPLACE FUNCTION public.sync_training_questions_to_knowledge_queries()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    unused_questions_count integer;
    next_version integer;
    unused_question_ids uuid[];
BEGIN
    -- ═══════════════════════════════════════════════════════════════════
    -- VERROU : serialise les declencheurs portant sur le MEME document.
    -- Sans lui, les 21 transactions simultanees de A.2 ne se voient pas :
    -- soit aucune n'atteint 20 (aucune carte creee), soit plusieurs
    -- l'atteignent en meme temps (cartes en double).
    -- Le verrou est libere a la fin de la transaction.
    -- ═══════════════════════════════════════════════════════════════════
    PERFORM pg_advisory_xact_lock(hashtext(NEW.document));

    -- ═══════════════════════════════════════════════════════════════════
    -- PRIORITÉ 1 : si un QCM existe pour ce document avec moins de 20
    -- questions, on y ajoute la nouvelle question.
    -- ═══════════════════════════════════════════════════════════════════
    UPDATE knowledge_queries
    SET related_item_ids = COALESCE(related_item_ids, ARRAY[]::uuid[]) || NEW.id
    WHERE id = (
        SELECT id
        FROM knowledge_queries
        WHERE document_name = NEW.document
          AND formation_steps = 'qcm'
          AND COALESCE(array_length(related_item_ids, 1), 0) < 20
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE
    )
    AND COALESCE(array_length(related_item_ids, 1), 0) < 20
    AND NOT (NEW.id = ANY(COALESCE(related_item_ids, ARRAY[]::uuid[])));

    IF FOUND THEN
        RETURN NEW;
    END IF;

    -- ═══════════════════════════════════════════════════════════════════
    -- PRIORITÉ 2 : aucun QCM incomplet. La question reste en stock, et si
    -- le stock atteint 20 on cree une nouvelle carte v(N+1).
    -- ═══════════════════════════════════════════════════════════════════
    SELECT COUNT(*) INTO unused_questions_count
    FROM training_questions tq
    WHERE tq.document = NEW.document
      AND NOT EXISTS (
          SELECT 1 FROM knowledge_queries kq
          WHERE kq.document_name = NEW.document
            AND kq.formation_steps = 'qcm'
            AND tq.id = ANY(kq.related_item_ids)
      );

    IF unused_questions_count >= 20 THEN
        -- Plus grand numero de version deja pris, et non plus un COUNT :
        -- apres la suppression de « ... - QCM v2 », COUNT + 1 proposait
        -- « v2 » alors que « v3 » existait deja.
        SELECT COALESCE(MAX((regexp_match(document_title, ' - QCM v(\d+)$'))[1]::integer), 0)
          INTO next_version
        FROM knowledge_queries
        WHERE document_name = NEW.document
          AND formation_steps = 'qcm';

        next_version := next_version + 1;

        SELECT array_agg(id ORDER BY created_at ASC) INTO unused_question_ids
        FROM (
            SELECT tq.id, tq.created_at
            FROM training_questions tq
            WHERE tq.document = NEW.document
              AND NOT EXISTS (
                  SELECT 1 FROM knowledge_queries kq
                  WHERE kq.document_name = NEW.document
                    AND kq.formation_steps = 'qcm'
                    AND tq.id = ANY(kq.related_item_ids)
              )
            ORDER BY created_at ASC
            LIMIT 20
        ) unused_20;

        INSERT INTO knowledge_queries (
            document_title, document_name, document_url,
            thematic, formation_steps, kanban_status, status, related_item_ids
        ) VALUES (
            NEW.document || ' - QCM v' || next_version,
            NEW.document, NULL, NEW.thematic,
            'qcm', 'to_process', 'pending', unused_question_ids
        )
        ON CONFLICT (document_title) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;
