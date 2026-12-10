import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownerProfileFor} from './owner-profile.js';
import {buildOutreachBody} from '../src/outreach-template.js';
const profile={businessName:'Synthetic Studio',signatureName:'Test Owner',postalAddress:'Synthetic business address',portfolioUrl:'https://example.com/',offer:'We design mobile-friendly restaurant websites.',defaultCta:'Would you like me to prepare a relevant demo?',preparedDemoCta:'I have prepared a demo for you.',pilotLocation:'Teignbridge, United Kingdom',pilotNiche:'Restaurant'};
const env={SOKAN_OWNER_EMAIL:'owner@example.com',SOKAN_OWNER_PROFILE:JSON.stringify(profile)};
test('sender configuration is owner-scoped, allowlisted and rejects unsafe URLs',()=>{
 assert.deepEqual(ownerProfileFor({email:'owner@example.com'},env),profile);
 assert.deepEqual(ownerProfileFor({email:'owner@example.com'},{...env,SOKAN_OWNER_PROFILE:'json:'+JSON.stringify(profile)}),profile);
 assert.equal(ownerProfileFor(null,env),null);assert.equal(ownerProfileFor({email:'other@example.com'},env),null);
 assert.equal(ownerProfileFor({email:'owner@example.com'},{...env,SOKAN_OWNER_PROFILE:'invalid'}),null);
 assert.equal(ownerProfileFor({email:'owner@example.com'},{...env,SOKAN_OWNER_PROFILE:JSON.stringify({...profile,portfolioUrl:'javascript:alert(1)'})}),null);
 assert.ok(!('secret' in ownerProfileFor({email:'owner@example.com'},{...env,SOKAN_OWNER_PROFILE:JSON.stringify({...profile,secret:'must not leak'})})));
});
test('draft uses sender details but does not invent activity or a prepared demo',()=>{
 const body=buildOutreachBody({name:'Synthetic Restaurant',rating:5},profile);
 for(const text of [profile.businessName,profile.signatureName,profile.postalAddress,profile.defaultCta,profile.offer])assert.ok(body.includes(text));
 assert.ok(!body.includes(profile.preparedDemoCta));assert.ok(!body.includes('5-star'));assert.ok(!body.includes("couldn't find"));
 assert.match(body,/Confirm current trading activity/);
});
