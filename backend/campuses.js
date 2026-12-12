export async function campusApi({db,request,path,user,json,value,body,RequestError,env}) {
  const [,id,action,subject]=path
  const method=request.method
  const read=()=>body(request,9000)
  const bind=(database,sql,args)=>database.prepare(sql).bind(...args)
  const first=(sql,...args)=>bind(db,sql,args).first()
  const rows=async(sql,...args)=>(await bind(db,sql,args).all()).results
  const run=(sql,...args)=>bind(db,sql,args).run()
  const fail=(status,message)=>{throw new RequestError(status,message)}
  const platformAdmin=String(env.PLATFORM_ADMIN_IDS || '').split(',').some(candidate=>candidate.trim()===user)
  const success=()=>json({ok:true})
  async function authCampus(institution,admin=false) {
    const membership=await first(`SELECT m.role FROM campus_memberships m JOIN institutions i ON i.id=m.institution
      WHERE m.institution=? AND m.student=? AND m.state='verified' AND i.state='approved'`,institution,user)
    if(!membership || admin && membership.role!=='campus_admin')fail(403,'Verified campus access is required.')
    return membership
  }
  if(!id&&method==='GET') return json({
    platformAdmin, institutions:await rows(`SELECT i.id,i.name,i.domain,i.state,m.state AS membership,m.role,m.discoverable FROM institutions i
      LEFT JOIN campus_memberships m ON m.institution=i.id AND m.student=? WHERE i.state='approved' OR i.requested_by=? OR ?::boolean
      ORDER BY i.name LIMIT 100`,user,user,platformAdmin),
  })
  if(!id&&method==='POST'){
    const input=await read()
    const domain=value(input,'domain',253,true).toLowerCase()
    if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))fail(400,'Enter the institution’s email domain.')
    const result=await run(`INSERT INTO institutions(id,name,domain,requested_by) VALUES (?,?,?,?)
      ON CONFLICT(domain) DO NOTHING`,crypto.randomUUID(),value(input,'name',150,true),domain,user)
    if(!result.meta.changes)fail(409,'This domain already has an institution request.')
    return success()
  }
  if(id==='directory'&&method==='GET'){
    const verified=await first(`SELECT 1 FROM campus_memberships m JOIN institutions i ON i.id=m.institution WHERE m.student=?
      AND m.state='verified' AND i.state='approved'`,user)
    if(!verified)fail(403,'Join a verified campus to use intercollege discovery.')
    const term=(new URL(request.url).searchParams.get('q') || '').slice(0,120).trim().replace(/[!%_]/g,'!$&')
    return json({students:await rows(`SELECT p.name,i.name AS institution,m.role,p.details::jsonb->>'skills' AS skills
      FROM campus_memberships m JOIN institutions i ON i.id=m.institution JOIN profiles p ON p.id=m.student
      WHERE i.state='approved' AND m.state='verified' AND m.discoverable AND p.id<>?
      AND concat_ws(' ',p.name,p.details::jsonb->>'skills',i.name) ILIKE ? ESCAPE '!' ORDER BY p.name,i.name LIMIT 70`,user,'%'+term+'%')})
  }
  const institution=await first('SELECT * FROM institutions WHERE id=?',id)
  if(!institution)fail(404,'Campus unavailable.')
  if(action==='verify-institution'&&method==='PUT'){
    if(!platformAdmin)fail(403,'Only platform administrators can verify institutions.')
    const input=await read()
    if(!['approved','declined'].includes(input?.decision))fail(400,'Choose a review decision.')
    if(input.decision==='approved' && input.verified!==true)fail(400,'Confirm independent institutional verification first.')
    const owner=input.decision==='approved'?value(input,'administrator',100,true):institution.requested_by
    await db.transaction(async tx=>{
      if(input.decision==='approved'){
        const account=await tx.prepare('SELECT email FROM accounts WHERE id=?').bind(owner).first()
        if(!account || account.email.split('@').at(-1)!==institution.domain)fail(400,'Choose the independently verified administrator from the institution domain.')
      }
      const result=await tx.prepare("UPDATE institutions SET state=? WHERE id=? AND state='pending'").bind(input.decision,id).run()
      if(!result.meta.changes)fail(409,'This request has already been reviewed.')
      if(input.decision==='approved')await tx.prepare(`INSERT INTO campus_memberships(institution,student,role,state) VALUES (?,?,'campus_admin','verified')
        ON CONFLICT(institution,student) DO UPDATE SET role='campus_admin',state='verified',discoverable=false`).bind(id,owner).run()
      await tx.prepare('INSERT INTO campus_audit(institution,actor,subject,decision) VALUES (?,?,?,?)').bind(id,user,owner,'institution_'+input.decision).run()
    })
    return success()
  }
  if(institution.state!=='approved')fail(404,'Campus unavailable.')
  if(action==='join'&&method==='POST'){
    const account=await first('SELECT email FROM accounts WHERE id=?',user)
    if(account?.email.split('@').at(-1)!==institution.domain)fail(403,'Your account email must use this institution’s domain.')
    const input=await read()
    const role=input?.role==='faculty'?'faculty':'student'
    const result=await run(`INSERT INTO campus_memberships(institution,student,role,state) VALUES (?,?,?,'pending')
      ON CONFLICT(institution,student) DO NOTHING`,id,user,role)
    if(!result.meta.changes)fail(409,'You already have a membership record for this campus.')
    return success()
  }
  if(action==='visibility'&&method==='PUT'){
    await authCampus(id)
    await run("UPDATE campus_memberships SET discoverable=? WHERE institution=? AND student=? AND state='verified'",(await read()).discoverable===true,id,user)
    return success()
  }
  if(action==='membership'&&method==='PUT'){
    await authCampus(id,true)
    const input=await read()
    const decision=input?.decision
    if(!['verified','declined','revoked'].includes(decision))fail(400,'Choose a membership decision.')
    if(decision==='verified'&&input.verified!==true)fail(400,'Confirm independent identity and role verification first.')
    await db.transaction(async tx=>{
      const result=await tx.prepare(`UPDATE campus_memberships SET state=?,discoverable=false
        WHERE institution=? AND student=? AND role<>'campus_admin' AND state=?
        AND EXISTS(SELECT 1 FROM campus_memberships actor WHERE actor.institution=? AND actor.student=?
          AND actor.role='campus_admin' AND actor.state='verified')`).bind(decision,id,subject,decision==='revoked'?'verified':'pending',id,user).run()
      if(!result.meta.changes)fail(409,'This membership cannot be changed.')
      await tx.prepare('INSERT INTO campus_audit(institution,actor,subject,decision) VALUES (?,?,?,?)').bind(id,user,subject,'membership_'+decision).run()
    })
    return success()
  }
  const member=await authCampus(id)
  if(!action&&method==='GET'){
    const clubs=await rows(`SELECT c.id,c.title,c.description,EXISTS(SELECT 1 FROM campus_club_members m WHERE m.club=c.id AND m.student=?) AS joined
      FROM campus_clubs c WHERE c.institution=? ORDER BY c.title LIMIT 100`,user,id)
    const applicants=member.role==='campus_admin'?await rows(`SELECT m.student,p.name,m.role,m.state,a.email FROM campus_memberships m
      JOIN accounts a ON a.id=m.student LEFT JOIN profiles p ON p.id=m.student WHERE m.institution=? AND m.role<>'campus_admin'
      AND m.state IN ('pending','verified') ORDER BY m.created_at LIMIT 100`,id):[]
    return json({name:institution.name,role:member.role,clubs,applicants})
  }
  if(action==='clubs'&&!subject&&method==='POST'){
    const input=await read()
    const club=crypto.randomUUID()
    await db.transaction(async tx=>{
      await tx.prepare('INSERT INTO campus_clubs(id,institution,owner,title,description) VALUES (?,?,?,?,?)')
        .bind(club,id,user,value(input,'title',100,true),value(input,'description',1000,true)).run()
      await tx.prepare('INSERT INTO campus_club_members VALUES (?,?)').bind(club,user).run()
    })
    return json({id:club},201)
  }
  if(action==='clubs'&&subject){
    const club=await first('SELECT id,title,description FROM campus_clubs WHERE id=? AND institution=?',subject,id)
    if(!club)fail(404,'Club unavailable on this campus.')
    if(method==='PUT'){
      await run('INSERT INTO campus_club_members VALUES (?,?) ON CONFLICT DO NOTHING',subject,user);return success()
    }
    if(!await first('SELECT 1 FROM campus_club_members WHERE club=? AND student=?',subject,user))fail(403,'Join the club to access its feed.')
    if(method==='POST'){
      await run('INSERT INTO campus_club_posts(id,club,author,body) VALUES (?,?,?,?)',crypto.randomUUID(),subject,user,value(await read(),'body',2400,true))
      return success()
    }
    if(method==='GET')return json({club,
      posts:await rows(`SELECT p.body,p.created_at,a.name FROM campus_club_posts p JOIN profiles a ON a.id=p.author
        WHERE p.club=? ORDER BY p.created_at DESC,p.id LIMIT 60`,subject),
      members:await rows(`SELECT p.name,m.role FROM campus_club_members c JOIN campus_memberships m ON m.student=c.student AND m.institution=? AND m.state='verified'
        JOIN profiles p ON p.id=c.student WHERE c.club=? ORDER BY p.name LIMIT 100`,id,subject),
    })
  }
  fail(404,'Campus action unavailable.')
}
