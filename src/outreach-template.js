// A template cannot establish prospect facts or claim that a demo exists.
export function buildOutreachBody(lead,profile={}){
 const offer=profile.offer||'We design fast, mobile-friendly websites that give customers a clear place to learn about a business and get in touch.';
 const signature=[profile.signatureName||'[Your name]',profile.businessName||'[Your business]',profile.portfolioUrl,profile.postalAddress||'[Business postal address]'].filter(Boolean).join('\n');
 return `Hi ${lead.name} team,\n\n[Add one specific observation supported by your research. Confirm current trading activity and website status before sending.]\n\n${offer}\n\n${profile.defaultCta||'Would you like me to prepare a relevant website demo?'}\n\nIf this isn’t relevant, reply “no thanks” and I won’t follow up.\n\n${signature}`;
}
