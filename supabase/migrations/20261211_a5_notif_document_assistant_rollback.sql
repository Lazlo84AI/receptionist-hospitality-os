-- RETOUR ARRIERE de 20261211_a5_notif_document_assistant.sql
--
-- Supprime le declencheur et sa fonction. assistant_documents n'avait aucun
-- declencheur avant A5 : l'etat d'origine est donc « aucun ».
-- Les notifications deja inserees ne sont pas supprimees ; pour les retirer :
--   delete from public.notifications where entity_type = 'assistant_document';

DROP TRIGGER IF EXISTS trg_notify_assistant_document_processed ON public.assistant_documents;
DROP FUNCTION IF EXISTS public.notify_assistant_document_processed();
