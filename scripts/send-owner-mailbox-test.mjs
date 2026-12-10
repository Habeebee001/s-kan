import {sendOwnerMailboxTest} from '../server/mailbox-test.js';
console.log('Owner mailbox test:',JSON.stringify(await sendOwnerMailboxTest()));
