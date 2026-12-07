# Exports des workflows N8N

Sauvegarde versionnée des workflows `sokle.app.n8n.cloud`. Objet : donner un
diff lisible et un point de retour arrière à chaque séance N8N
(voir AUDIT_2026-11.md §4, constat 2).

| Fichier | Workflow | ID |
|---|---|---|
| `A1_trainers_brain.json` | A.1 THE TRAINER'S BRAIN (CORE RAG) | `5kapoWXtMBNfuxwa` |
| `A2_evaluator.json` | A.2 THE EVALUATOR - QCM Generator | `UCnvxBbADJ9s6HKK` |

## ⚠️ Ces exports sont masqués — ne pas les réimporter tels quels

La clé Supabase `service_role` est codée en clair dans les en-têtes HTTP de ces
workflows, côté N8N. Elle est remplacée ici par
`__REDACTED_SUPABASE_SERVICE_ROLE_KEY__` (12 occurrences par fichier) pour ne
pas la versionner.

Réimporter un de ces fichiers dans N8N casserait tous les appels PostgREST.
Pour un retour arrière, restaurer le workflow depuis l'historique de versions
de N8N (menu ⋮ → Versions), ou réinjecter ce JSON **après** avoir remis la
vraie clé dans les en-têtes `apikey` et `Authorization`.

À traiter séparément (hors périmètre R1/R2/R4) : déplacer cette clé dans une
credential N8N « Header Auth » au lieu de six valeurs en clair.

## Régénérer les exports

`GET https://sokle.app.n8n.cloud/api/v1/workflows/<id>` avec l'en-tête
`X-N8N-API-KEY` (clé dans `.mcp.json`, serveur `n8n`), puis masquage du JWT
avant commit.
