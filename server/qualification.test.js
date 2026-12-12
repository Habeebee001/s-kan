import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewQualification,requireQualifiedProspect} from './qualification.js';
const now=Date.parse('2026-12-05T12:00:00Z');
const lead={name:'Synthetic Cafe',email:'hello@cafe.com',city:'Town',country:'UK',category:'Cafe',status:'New',websiteStatus:'Unknown'};
const evidence=()=>({decision:'qualify',activity:{url:'https://cafe.com/post',quote:'We served lunch on 2026-12-04.',date:'2026-12-04'},website:{searchUrls:['https://directory.com/cafe','https://social.com/cafe'],notes:'Reviewed identity-matched listings and their outbound links; no official website found.',checkedAt:'2026-12-05'},contact:{url:'https://directory.com/cafe',quote:'Synthetic Cafe contact hello@cafe.com'},identityAndLocationConfirmed:true,noWebsiteFoundConfirmed:true,recipientEligibilityConfirmed:true});
test('qualification requires bounded human-reviewed evidence and rejects known websites',()=>{
 const q=reviewQualification(lead,evidence(),'reviewer',{now});const qualified={...lead,qualified:true,status:'Qualified',qualification:q};assert.equal(requireQualifiedProspect(qualified,{now}),true);
 for(const change of [{email:'other@cafe.com'},{city:'Other'},{status:'New'},{website:'https://cafe.com'},{qualified:false}])assert.throws(()=>requireQualifiedProspect({...qualified,...change},{now}));
 assert.throws(()=>requireQualifiedProspect(qualified,{now:now+8*86400000}));
 for(const change of [{recipientEligibilityConfirmed:false},{activity:{...evidence().activity,date:'2020-01-01'}},{activity:{...evidence().activity,date:'2026-12-06'}},{website:{...evidence().website,searchUrls:['https://directory.com/cafe']}},{contact:{...evidence().contact,quote:'No email'}},{contact:{...evidence().contact,url:'https://127.0.0.1'}}])assert.throws(()=>reviewQualification(lead,{...evidence(),...change},'reviewer',{now}));
 assert.throws(()=>reviewQualification({...lead,websiteStatus:'Has website'},evidence(),'reviewer',{now}));assert.throws(()=>reviewQualification({...lead,status:'Do not contact'},evidence(),'reviewer',{now}));
 assert.throws(()=>reviewQualification({...lead,status:'Contacted'},evidence(),'reviewer',{now}));
 const excluded=reviewQualification(lead,{decision:'exclude',websiteUrl:'https://cafe.com',notes:'Matching official address'},'reviewer',{now});assert.equal(excluded.decision,'Excluded');assert.throws(()=>requireQualifiedProspect({...lead,qualified:true,status:'Qualified',qualification:excluded},{now}));
});
