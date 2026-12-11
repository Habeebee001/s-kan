// Read-only advisory status; consumeBudget remains the transactional authority.
export async function researchAssessmentBudget(workspaceId,{db,now=Date.now()}={}){
 const day=new Date(now).toISOString().slice(0,10),nextResetAt=new Date(Date.parse(day)+86400000).toISOString();
 const operations=[];
 for(const kind of ['extraction','ai-assessment']){
  const own=await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(`${kind}:${workspaceId}:${day}`);
  const shared=await db.prepare('SELECT count FROM integration_budget WHERE bucket_key=?').get(`${kind}:platform:${day}`);
  const used=Number(own?.count||0),platformLimited=Number(shared?.count||0)>=25;
  operations.push({kind,used,limit:5,remaining:Math.max(0,5-used),platformLimited});
 }
 return {operations,nextResetAt,blocked:operations.some(o=>o.remaining===0||o.platformLimited),notice:'Safety-budget reservations, not provider billing. Availability is advisory; each operation rechecks limits. No automatic resume.'};
}
