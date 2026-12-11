import {test} from 'node:test';
import assert from 'node:assert/strict';
import {researchAssessmentBudget} from './research-budget.js';
test('assessment budget is read-only, workspace scoped and expires at next UTC midnight',async()=>{
 const rows={'extraction:owner:2026-12-05':2,'ai-assessment:owner:2026-12-05':5,'extraction:other:2026-12-05':999};
 const queried=[];const db={prepare(sql){assert.match(sql,/^SELECT count FROM integration_budget/);return {get:async key=>{queried.push(key);return rows[key]===undefined?undefined:{count:rows[key]};}};}};
 const result=await researchAssessmentBudget('owner',{db,now:Date.parse('2026-12-05T23:59:59Z')});
 assert.equal(result.nextResetAt,'2026-12-06T00:00:00.000Z');assert.equal(result.blocked,true);assert.deepEqual(result.operations.map(o=>o.remaining),[3,0]);assert.equal(queried.some(k=>k.includes(':other:')),false);assert.equal(JSON.stringify(result).includes('owner'),false);
 const reset=await researchAssessmentBudget('owner',{db,now:Date.parse(result.nextResetAt)});assert.equal(reset.blocked,false);assert.deepEqual(reset.operations.map(o=>o.remaining),[5,5]);
 rows['extraction:platform:2026-12-06']=25;const platform=await researchAssessmentBudget('owner',{db,now:Date.parse(result.nextResetAt)});assert.equal(platform.blocked,true);assert.equal(platform.operations[0].platformLimited,true);assert.equal(JSON.stringify(platform).includes('25'),false);
});
