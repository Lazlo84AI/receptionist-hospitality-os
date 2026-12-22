-- A5.4 : prevenir dans la cloche celui qui a envoye un document de l'assistant,
-- meme s'il a quitte la page.
--
-- assistant_documents.uploaded_by porte bien l'auteur de l'envoi (renseigne par
-- AssistantFloatingRAGUpload), donc la notification est possible sans ajouter
-- aucune colonne. knowledge_queries, elle, n'enregistre pas qui a envoye la
-- formation : aucune notification n'est possible de ce cote, et aucune colonne
-- n'a ete creee.
--
-- La fonction n'est volontairement PAS en SECURITY DEFINER : elle ne reclame
-- aucun privilege supplementaire. Les seuls passages a « completed » ou
-- « failed » viennent des noeuds Supabase de B.1, qui ecrivent avec la cle
-- service_role ; celle-ci n'est pas soumise a RLS. Le passage a « processing »,
-- ecrit depuis le navigateur par l'utilisateur, n'insere rien.
-- Par prudence, l'insertion est protegee : si elle echouait, la mise a jour du
-- document ne doit pas echouer avec elle.
--
-- Retour arriere : 20261211_a5_notif_document_assistant_rollback.sql

CREATE OR REPLACE FUNCTION public.notify_assistant_document_processed()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    -- Rien a notifier si l'auteur n'est pas connu ou si le statut n'a pas bouge.
    IF NEW.uploaded_by IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    BEGIN
        IF NEW.status = 'completed' THEN
            INSERT INTO public.notifications (
                user_id, notification_type, title, body, priority,
                entity_type, entity_id, action_required
            ) VALUES (
                NEW.uploaded_by, 'document_processed', '✅ Document enregistré',
                format('« %s » est enregistré : l''assistant peut l''utiliser.', NEW.document_name),
                'normal', 'assistant_document', NEW.id, false
            );
        ELSIF NEW.status = 'failed' THEN
            INSERT INTO public.notifications (
                user_id, notification_type, title, body, priority,
                entity_type, entity_id, action_required
            ) VALUES (
                NEW.uploaded_by, 'document_processed', 'Échec du traitement',
                format('Le document « %s » n''a pas pu être traité. Réessayez ou contactez le support.',
                       NEW.document_name),
                'urgent', 'assistant_document', NEW.id, false
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'notification du document % non inseree : %', NEW.id, SQLERRM;
    END;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_assistant_document_processed ON public.assistant_documents;

CREATE TRIGGER trg_notify_assistant_document_processed
AFTER UPDATE OF status ON public.assistant_documents
FOR EACH ROW
EXECUTE FUNCTION public.notify_assistant_document_processed();
