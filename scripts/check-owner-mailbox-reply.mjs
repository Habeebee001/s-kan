import {checkOwnerTestReply} from '../server/mailbox-reply-test.js';
console.log('Owner test reply:',JSON.stringify(await checkOwnerTestReply()));
