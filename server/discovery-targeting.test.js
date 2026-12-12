import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildLocalQuery,selectLocalSources} from './discovery-targeting.js';
test('local query retains geography, targets social sources and bounds hostile operators',()=>{
 const q=buildLocalQuery({niche:'Restaurant',location:'Teignbridge, United Kingdom'});
 assert.match(q,/"Teignbridge, United Kingdom"/);assert.match(q,/site:facebook.com OR site:instagram.com/);
 assert.ok(buildLocalQuery({niche:'x'.repeat(100),location:'y'.repeat(120)}).length<=300);
 assert.ok(!buildLocalQuery({niche:'Cafe site:evil.com',location:'" OR site:evil.com'}).includes('site:evil.com'));
});
test('filters sibling directories, tracking duplicates and broad social pages without claiming qualification',()=>{
 const urls=['https://carta.menu/list/1','https://spise.menu/list/1','https://menuweb.menu/list/1','https://www.opentable.com/region/a','https://facebook.com/search/top','https://instagram.com/p/123','https://m.facebook.com/old/?utm_source=x','https://facebook.com/fresh','https://facebook.com/fresh/posts/1','https://instagram.com/another','https://pub.example/','https://pub.example/menu','https://carta.menu.evil.example/business'];
 const r=selectLocalSources(urls.map(url=>({url})),{previousSources:['https://www.facebook.com/old/']});
 assert.equal(r.filtered.directory,4);assert.equal(r.filtered.duplicate,1);assert.equal(r.filtered.broadPage,2);assert.equal(r.filtered.domainLimit,2);assert.equal(r.selected.length,4);
 assert.equal(r.selected[0].sourceKind,'Social page — identity unverified');
});
