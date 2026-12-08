// supabase/functions/delete-staff/index.ts
//
// Edge Function : delete-staff
// ----------------------------
// Supprime un membre du staff de maniere propre, en cascade sur auth.users + profiles
// + staff_directory. Remplace l'ancien `supabase.from('staff_directory').delete()` cote
// front qui laissait auth.users + profiles orphelins (login encore possible).
//
// Securite :
//   - verify_jwt = true (defaut Supabase) : seul un user authentifie peut appeler
//   - Re-check serveur du role : l'appelant doit avoir hierarchy='Manager' OU service='direction'
//     (le gate UI front n'est pas une garantie suffisante pour une operation destructive)
//
// Body attendu (au moins un des deux IDs requis) :
//   {
//     auth_user_id?: string,        // si la personne a un compte Sokle
//     staff_directory_id?: string,  // si la personne a une ligne staff_directory
//   }
//
// Branches gerees :
//   A. auth_user_id + staff_directory_id  -> cas standard (membre lie)
//   B. auth_user_id seul                  -> profile orphelin sans sd (ex: Shami)
//   C. staff_directory_id seul            -> sd sans auth (ex: Remy)
//
// Ordre des operations (R1, 2026-12-07 — voir AUDIT_2026-11.md §2.b) :
//   1. Retrait de staff_directory_id des tableaux task.assigned_to.
//      assigned_to n'a aucune FK (uuid[]), donc rien ne l'aurait nettoye : garder
//      l'id d'un membre supprime laisse des cartes attribuees a un fantome.
//   2. profiles.staff_directory_id = NULL pour ce membre.
//   3. DELETE staff_directory
//   4. auth.admin.deleteUser(auth_user_id)
//      -> cascade automatique vers profiles via FK profiles.id -> auth.users.id (ON DELETE CASCADE)
//
// Pourquoi cet ordre : l'ordre precedent (auth.users d'abord) echouait systematiquement,
// parce que staff_directory.auth_user_id -> auth.users est en NO ACTION. Postgres
// renvoyait 23503 des l'etape 1 et RIEN n'etait supprime. Il faut supprimer l'enfant
// (staff_directory) avant le parent (auth.users).
//
// Prerequis base : migration supabase/migrations/20261207_r1_staff_delete_fk.sql
// (FK d'attribution en ON DELETE SET NULL, task_members en ON DELETE CASCADE).
// Sans elle, la suppression reste bloquee en 23503 des qu'un historique existe.
//
// Gestion FK violation :
//   - Les FK vers staff_directory.id portees par des colonnes NOT NULL restent en
//     NO ACTION (shifts.user_id, comments.user_id, attachments.uploaded_by,
//     reminders.created_by, checklists.created_by, escalations.escalated_by) :
//     un ON DELETE SET NULL y echouerait a l'execution (23502).
//   - Si une donnee liee existe -> Postgres retourne code 23503.
//   - On catch et on remonte { code: 'FK_VIOLATION' } -> le front affichera un toast clair.
//     A ce stade auth.users n'a pas encore ete touche : pas d'etat intermediaire.
//
// Audit :
//   - Log dans system_events avec event_type='staff_deleted' (succes) ou 'staff_deleted_partial'
//     (cas ou staff_directory a ete supprime mais auth.admin.deleteUser a echoue).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req) => {
  // Preflight CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // -- 1. Parse body ------------------------------------------------------
    const { auth_user_id, staff_directory_id } = await req.json()

    if (!auth_user_id && !staff_directory_id) {
      return json(
        { error: 'Au moins un des deux IDs est requis : auth_user_id ou staff_directory_id.' },
        400
      )
    }

    // -- 2. Identification de l'appelant via son JWT ------------------------
    const authHeader = req.headers.get('Authorization') ?? ''
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Header Authorization manquant ou invalide.' }, 401)
    }

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: userData, error: userErr } = await supabaseUser.auth.getUser()
    if (userErr || !userData?.user) {
      return json({ error: 'Authentification echouee.' }, 401)
    }
    const callerId = userData.user.id

    // -- 3. Verification du role de l'appelant (re-check serveur) -----------
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const { data: callerProfile, error: profileErr } = await supabaseAdmin
      .from('profiles')
      .select('hierarchy, service')
      .eq('id', callerId)
      .maybeSingle()

    if (profileErr) {
      return json({ error: `Erreur lecture profile appelant : ${profileErr.message}` }, 500)
    }
    if (!callerProfile) {
      return json({ error: 'Profil appelant introuvable.' }, 403)
    }

    const isManager   = callerProfile.hierarchy === 'Manager'
    const isDirection = callerProfile.service   === 'direction'
    if (!isManager && !isDirection) {
      return json({ error: 'Action reservee aux Managers et a la Direction.' }, 403)
    }

    // -- 4. Retrait de l'id des tableaux task.assigned_to -------------------
    // assigned_to est un uuid[] sans aucune FK : rien ne l'aurait nettoye.
    // array_remove cote applicatif, avec regroupement des cartes par tableau
    // resultant -> une requete par valeur distincte, pas une par carte.
    // Aucune notification n'est emise : trg_notify_task_assigned est AFTER INSERT
    // uniquement, et les triggers AFTER UPDATE de task sont tous gardes par un
    // changement de status. Seul task.updated_at bouge.
    let tasksCleaned = 0
    if (staff_directory_id) {
      const { data: taskRows, error: taskSelErr } = await supabaseAdmin
        .from('task')
        .select('id, assigned_to')
        .contains('assigned_to', [staff_directory_id])

      if (taskSelErr) {
        return json({ error: `Lecture task.assigned_to echouee : ${taskSelErr.message}` }, 500)
      }

      const groups = new Map<string, { ids: string[]; assignedTo: string[] }>()
      for (const row of taskRows ?? []) {
        const next = ((row.assigned_to ?? []) as string[]).filter(
          (id) => id !== staff_directory_id
        )
        const key = JSON.stringify(next)
        const group = groups.get(key)
        if (group) group.ids.push(row.id)
        else groups.set(key, { ids: [row.id], assignedTo: next })
      }

      for (const group of groups.values()) {
        const { error: taskUpdErr } = await supabaseAdmin
          .from('task')
          .update({ assigned_to: group.assignedTo })
          .in('id', group.ids)

        if (taskUpdErr) {
          return json(
            { error: `Nettoyage de task.assigned_to echoue : ${taskUpdErr.message}` },
            500
          )
        }
        tasksCleaned += group.ids.length
      }
    }

    // -- 5. Detachement de profiles.staff_directory_id ----------------------
    // Fait explicitement, meme apres passage de la FK en ON DELETE SET NULL :
    // la fonction doit rester correcte si la migration n'est pas encore appliquee.
    if (staff_directory_id) {
      const { error: detachErr } = await supabaseAdmin
        .from('profiles')
        .update({ staff_directory_id: null })
        .eq('staff_directory_id', staff_directory_id)

      if (detachErr) {
        return json({ error: `Detachement du profil echoue : ${detachErr.message}` }, 500)
      }
    }

    // -- 6. Suppression staff_directory (si staff_directory_id fourni) ------
    let sdDeleted = false
    if (staff_directory_id) {
      const { error: delSdErr } = await supabaseAdmin
        .from('staff_directory')
        .delete()
        .eq('id', staff_directory_id)

      if (delSdErr) {
        const isFkViolation =
          (delSdErr as any).code === '23503' || /foreign key/i.test(delSdErr.message)

        if (isFkViolation) {
          // auth.users n'a pas encore ete touche : on trace, mais rien n'est casse.
          await supabaseAdmin.from('system_events').insert({
            event_type: 'staff_deleted_partial',
            payload: {
              auth_user_id: auth_user_id ?? null,
              staff_directory_id,
              auth_deleted: false,
              sd_deleted: false,
              tasks_cleaned: tasksCleaned,
              fk_error: delSdErr.message,
            },
            created_by: callerId,
          })

          return json(
            {
              error:
                'Ce membre est lie a des donnees (shifts, taches, incidents...). ' +
                'Desactivez-le plutot via is_active=false.',
              code: 'FK_VIOLATION',
              partial: { auth_deleted: false },
            },
            409
          )
        }

        return json({ error: `Suppression staff_directory echouee : ${delSdErr.message}` }, 500)
      }
      sdDeleted = true
    }

    // -- 7. Suppression auth.users (si auth_user_id fourni) -----------------
    // Cascade automatique vers profiles via FK profiles.id -> auth.users.id
    let authDeleted = false
    if (auth_user_id) {
      const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(auth_user_id)
      if (delAuthErr) {
        // staff_directory est peut-etre deja supprime : etat partiel a tracer.
        await supabaseAdmin.from('system_events').insert({
          event_type: 'staff_deleted_partial',
          payload: {
            auth_user_id,
            staff_directory_id: staff_directory_id ?? null,
            auth_deleted: false,
            sd_deleted: sdDeleted,
            tasks_cleaned: tasksCleaned,
            auth_error: delAuthErr.message,
          },
          created_by: callerId,
        })

        return json({ error: `Suppression auth.users echouee : ${delAuthErr.message}` }, 500)
      }
      authDeleted = true
    }

    // -- 8. Audit succes ----------------------------------------------------
    await supabaseAdmin.from('system_events').insert({
      event_type: 'staff_deleted',
      payload: {
        auth_user_id: auth_user_id ?? null,
        staff_directory_id: staff_directory_id ?? null,
        auth_deleted: authDeleted,
        sd_deleted: sdDeleted,
        tasks_cleaned: tasksCleaned,
      },
      created_by: callerId,
    })

    return json({ success: true, auth_deleted: authDeleted, sd_deleted: sdDeleted })
  } catch (err: any) {
    console.error('delete-staff error:', err)
    return json({ error: err?.message ?? 'Internal error' }, 500)
  }
})
