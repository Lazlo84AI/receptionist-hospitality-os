-- RETOUR ARRIERE de 20261210_r2ter_qcm_trigger_lock.sql
--
-- Restaure la fonction telle qu'elle etait le 2026-12-10 avant R2-ter :
-- sans pg_advisory_xact_lock, et avec next_version = COUNT(QCM) + 1.
-- A n'appliquer que pour revenir en arriere : cette version laisse la
-- creation des cartes QCM exposee a la course entre les transactions
-- simultanees de A.2 (mesure : 2 echecs sur 15 passages).

CREATE OR REPLACE FUNCTION public.sync_training_questions_to_knowledge_queries()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    unused_questions_count integer;
    existing_qcms_count integer;
    next_version integer;
    unused_question_ids uuid[];
BEGIN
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
        SELECT COUNT(*) INTO existing_qcms_count
        FROM knowledge_queries
        WHERE document_name = NEW.document
          AND formation_steps = 'qcm';

        next_version := existing_qcms_count + 1;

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
